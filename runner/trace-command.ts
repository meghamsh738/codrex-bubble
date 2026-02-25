import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import process from 'node:process'
import type { TraceEvent, TraceStatus } from '../src/lib/traceTypes'
import {
  hintTypeToTraceType,
  inferTraceHintsFromLine,
  type TraceInferenceProfile,
} from './traceHeuristics'

type Options = {
  serverUrl: string
  sessionId?: string
  cwd?: string
  label?: string
  profile?: TraceInferenceProfile
  codexMode: boolean
  command: string
  args: string[]
}

type EventDraft = Omit<TraceEvent, 'id' | 'timestamp' | 'sessionId'>

function printUsage() {
  const usage = [
    'Usage:',
    '  npm run trace:command -- <command> [args...]',
    '  npm run trace:command -- --codex "<prompt or args>"',
    '',
    'Options:',
    '  --server <url>       Trace server base URL (default: http://localhost:4317)',
    '  --session-id <id>    Reuse a specific session id',
    '  --cwd <path>         Working directory for the wrapped command',
    '  --label <text>       Custom command label in the graph',
    '  --profile <name>     Inference profile: generic | codex',
    '  --codex              Convenience mode: run `codex` with remaining args',
  ].join('\n')

  console.error(usage)
}

function parseArgs(argv: string[]): Options | undefined {
  const tokens = [...argv]
  let serverUrl = process.env.TRACE_SERVER_URL ?? 'http://localhost:4317'
  let sessionId: string | undefined
  let cwd: string | undefined
  let label: string | undefined
  let profile: TraceInferenceProfile | undefined
  let codexMode = false

  const commandTokens: string[] = []

  while (tokens.length > 0) {
    const token = tokens.shift()
    if (!token) break

    if (token === '--') {
      commandTokens.push(...tokens)
      break
    }

    if (token === '--server') {
      const value = tokens.shift()
      if (!value) return undefined
      serverUrl = value
      continue
    }

    if (token === '--session-id') {
      const value = tokens.shift()
      if (!value) return undefined
      sessionId = value
      continue
    }

    if (token === '--cwd') {
      const value = tokens.shift()
      if (!value) return undefined
      cwd = value
      continue
    }

    if (token === '--label') {
      const value = tokens.shift()
      if (!value) return undefined
      label = value
      continue
    }

    if (token === '--profile') {
      const value = tokens.shift()
      if (value !== 'generic' && value !== 'codex') return undefined
      profile = value
      continue
    }

    if (token === '--codex') {
      codexMode = true
      continue
    }

    commandTokens.push(token, ...tokens)
    break
  }

  const finalTokens = codexMode ? ['codex', ...commandTokens] : commandTokens
  const [command, ...args] = finalTokens

  if (!command) return undefined

  return {
    serverUrl: serverUrl.replace(/\/+$/, ''),
    sessionId,
    cwd,
    label,
    profile,
    codexMode: codexMode || command === 'codex',
    command,
    args,
  }
}

function createEventFactory(sessionId: string) {
  return function buildEvent(draft: EventDraft): TraceEvent {
    return {
      id: `evt-${randomUUID()}`,
      sessionId,
      timestamp: new Date().toISOString(),
      ...draft,
    }
  }
}

async function postEvents(serverUrl: string, events: TraceEvent[]) {
  const response = await fetch(`${serverUrl}/api/events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(events),
  })

  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new Error(
      `Trace server rejected events (${response.status} ${response.statusText}) ${body}`.trim(),
    )
  }
}

function makeLineBuffer(onLine: (line: string) => void) {
  let buffer = ''

  return (chunk: string) => {
    buffer += chunk

    while (true) {
      const newlineIndex = buffer.search(/\r?\n/)
      if (newlineIndex < 0) break

      const line = buffer.slice(0, newlineIndex)
      const nextIndex = buffer[newlineIndex] === '\r' ? newlineIndex + 2 : newlineIndex + 1
      buffer = buffer.slice(nextIndex)
      onLine(line)
    }
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (!options) {
    printUsage()
    process.exitCode = 1
    return
  }

  const sessionId = options.sessionId ?? `session-${Date.now()}`
  const makeEvent = createEventFactory(sessionId)
  const runtimeCwd = options.cwd ?? process.cwd()
  const commandText = [options.command, ...options.args].join(' ')
  const rootLabel = options.label ?? `Trace: ${options.command}`
  const inferenceProfile: TraceInferenceProfile =
    options.profile ?? (options.codexMode ? 'codex' : 'generic')

  let queue = Promise.resolve()
  let queueFailed = false

  const enqueue = (events: TraceEvent | TraceEvent[]) => {
    if (queueFailed) return
    const batch = Array.isArray(events) ? events : [events]
    queue = queue
      .then(() => postEvents(options.serverUrl, batch))
      .catch((error) => {
        queueFailed = true
        console.error(
          `[trace-wrapper] Failed to send events to ${options.serverUrl}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        )
      })
  }

  const sessionRoot = makeEvent({
    type: 'session_started',
    label: rootLabel,
    status: 'running',
    data: {
      cwd: runtimeCwd,
      command: commandText,
      wrapper: 'trace-command',
    },
  })

  enqueue(sessionRoot)

  const promptEvent = options.codexMode && options.args.length > 0
    ? makeEvent({
        type: 'prompt_received',
        parentId: sessionRoot.id,
        actorId: 'main',
        label: 'Command prompt',
        data: {
          text: options.args.join(' '),
        },
      })
    : undefined

  if (promptEvent) enqueue(promptEvent)

  const commandParentId = promptEvent?.id ?? sessionRoot.id

  const commandStarted = makeEvent({
    type: 'command_started',
    parentId: commandParentId,
    actorId: 'main',
    label: options.label ?? `Run ${options.command}`,
    status: 'running',
    data: {
      cmd: commandText,
      cwd: runtimeCwd,
    },
  })
  enqueue(commandStarted)

  const child = spawn(options.command, options.args, {
    cwd: runtimeCwd,
    stdio: ['inherit', 'pipe', 'pipe'],
    env: process.env,
  })

  let stdoutBytes = 0
  let stderrBytes = 0
  const startedAt = Date.now()

  const emitOutputLine = (line: string, stream: 'stdout' | 'stderr') => {
    const text = line.trimEnd()
    if (!text.trim()) return

    const lineEvent = makeEvent({
      type: 'command_stdout',
      parentId: commandStarted.id,
      actorId: 'main',
      label: stream === 'stdout' ? 'stdout' : 'stderr',
      data: {
        text,
        stream,
      },
    })

    const inferred = inferTraceHintsFromLine(text, {
      mirrorAsAssistantUpdate: options.codexMode && stream === 'stdout',
      profile: inferenceProfile,
    }).map((hint) =>
      makeEvent({
        type: hintTypeToTraceType(hint.type),
        parentId: commandStarted.id,
        actorId: hint.type.startsWith('agent_') ? 'main' : 'main',
        label: hint.label,
        data: {
          ...hint.data,
          source: 'line_inference',
          stream,
        },
      }),
    )

    enqueue([lineEvent, ...inferred])
  }

  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')

  const handleStdoutChunk = makeLineBuffer((line) => emitOutputLine(line, 'stdout'))
  const handleStderrChunk = makeLineBuffer((line) => emitOutputLine(line, 'stderr'))

  child.stdout?.on('data', (chunk: string) => {
    stdoutBytes += Buffer.byteLength(chunk, 'utf8')
    process.stdout.write(chunk)
    handleStdoutChunk(chunk)
  })

  child.stderr?.on('data', (chunk: string) => {
    stderrBytes += Buffer.byteLength(chunk, 'utf8')
    process.stderr.write(chunk)
    handleStderrChunk(chunk)
  })

  child.on('error', (error) => {
    enqueue(
      makeEvent({
        type: 'error',
        parentId: commandStarted.id,
        actorId: 'main',
        label: `Spawn error: ${options.command}`,
        status: 'error',
        data: {
          message: error.message,
        },
      }),
    )
  })

  const exitCode = await new Promise<number | null>((resolve) => {
    child.on('close', (code) => resolve(code))
  })

  const status: TraceStatus = exitCode === 0 ? 'success' : 'error'
  const durationMs = Date.now() - startedAt

  const completionEvents: TraceEvent[] = [
    makeEvent({
      type: 'command_finished',
      parentId: commandStarted.id,
      actorId: 'main',
      label: `${options.command} exited`,
      status,
      data: {
        exitCode,
        durationMs,
        stdoutBytes,
        stderrBytes,
      },
    }),
  ]

  if (options.codexMode) {
    completionEvents.push(
      makeEvent({
        type: 'final_response',
        parentId: commandParentId,
        actorId: 'main',
        label: 'Command completed',
        status,
        data: {
          exitCode,
          command: commandText,
        },
      }),
    )
  }

  enqueue(completionEvents)

  await queue

  if (queueFailed) {
    process.exitCode = process.exitCode || 2
    return
  }

  process.exitCode = exitCode ?? 1
}

void main()
