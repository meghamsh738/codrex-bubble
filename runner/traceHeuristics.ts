import type { TraceEventType } from '../src/lib/traceTypes'

export type TraceInferenceProfile = 'generic' | 'codex'

export type InferredTraceHint = {
  type:
    | 'assistant_update'
    | 'agent_spawned'
    | 'agent_completed'
    | 'file_read'
    | 'file_written'
    | 'tool_started'
    | 'tool_finished'
  label: string
  data?: Record<string, unknown>
}

const PATH_REGEX =
  /(?:[a-zA-Z]:\\|\.{0,2}\/)?[\w .\\/-]+\.[a-zA-Z0-9]+/g
const APPLY_PATCH_FILE_REGEX =
  /^\*\*\* (?:Add|Update|Delete) File:\s+(.+?)\s*$/
const TOOL_NAME_REGEX =
  /\b(?:to=)?(functions\.[a-zA-Z0-9_]+|multi_tool_use\.parallel|web\.run|mcp__[\w]+__[\w]+|apply_patch)\b/

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function truncateLabel(text: string, max = 48): string {
  return text.length > max ? `${text.slice(0, max - 3)}...` : text
}

function firstPathFromText(line: string): string | undefined {
  const matches = line.match(PATH_REGEX)
  if (!matches) return undefined

  for (const candidate of matches) {
    const cleaned = candidate.trim().replace(/^['"`]|['"`]$/g, '')
    if (cleaned.length < 3) continue
    if (!/[/.\\]/.test(cleaned)) continue
    return cleaned
  }

  return undefined
}

function pushHint(
  hints: InferredTraceHint[],
  hint: InferredTraceHint,
) {
  hints.push(hint)
}

function extractToolName(text: string): string | undefined {
  const match = text.match(TOOL_NAME_REGEX)
  if (!match) return undefined

  const raw = match[1]
  if (raw.startsWith('functions.')) {
    return raw.slice('functions.'.length)
  }

  if (raw === 'multi_tool_use.parallel') return 'parallel'
  if (raw === 'web.run') return 'web.run'
  if (raw === 'apply_patch') return 'apply_patch'
  if (raw.startsWith('mcp__')) return raw

  return raw
}

function inferCodexSpecificHints(text: string, lower: string): InferredTraceHint[] {
  const hints: InferredTraceHint[] = []

  const patchFileMatch = text.match(APPLY_PATCH_FILE_REGEX)
  if (patchFileMatch) {
    const path = patchFileMatch[1].trim()
    pushHint(hints, {
      type: 'file_written',
      label: `Write ${path}`,
      data: { path, source: 'apply_patch_header' },
    })
    return hints
  }

  const toolName = extractToolName(text)
  if (toolName) {
    const isFinish =
      /\b(completed|finished|done|returned|result|exited|failed|error)\b/i.test(text) ||
      /\bexited with code\b/i.test(text)
    const isStart =
      /\b(call(?:ing)?|run(?:ning)?|invoke(?:d|ing)?|using|to=)\b/i.test(text) ||
      /^(?:assistant|user)\s+to=/i.test(text)

    if (isStart || isFinish) {
      pushHint(hints, {
        type: isFinish ? 'tool_finished' : 'tool_started',
        label: `${isFinish ? 'Tool done' : 'Tool'}: ${toolName}`,
        data: { tool: toolName, text },
      })
    }
  }

  if (/^\s*\[(?:trace|web)\]\s/.test(text)) {
    // Subprocess prefix lines from `concurrently` output are useful as assistant updates
    // but should not usually trigger file/tool heuristics.
    return hints
  }

  if (/\bspawning?\s+agent\b/i.test(text)) {
    pushHint(hints, {
      type: 'agent_spawned',
      label: truncateLabel(text),
      data: { text },
    })
  }

  if (/\bagent\b.*\b(succeeded|success|failed)\b/i.test(text)) {
    pushHint(hints, {
      type: 'agent_completed',
      label: truncateLabel(text),
      data: { text },
    })
  }

  if (
    /\b(reading|opening|opened|inspect(?:ing)?|load(?:ing)?|loaded)\b/i.test(text) &&
    /\b(file|path|src\/|server\/|\.tsx?\b|\.jsx?\b|\.json\b|\.md\b|\.css\b|\.ya?ml\b)/i.test(
      text,
    )
  ) {
    const path = firstPathFromText(text)
    if (path) {
      pushHint(hints, {
        type: 'file_read',
        label: `Read ${path}`,
        data: { path, source: 'codex_profile' },
      })
    }
  }

  if (
    /\b(writing|wrote|patch(?:ing|ed)?|edit(?:ing|ed)?|update(?:d|ing)?|create(?:d|ing)?)\b/i.test(
      text,
    )
  ) {
    const path = firstPathFromText(text)
    if (path) {
      pushHint(hints, {
        type: 'file_written',
        label: `Write ${path}`,
        data: { path, source: 'codex_profile' },
      })
    }
  }

  if (
    /\b(apply_patch|patch)\b/i.test(text) &&
    /\b(start|run|running|done|finished|completed|success)\b/i.test(text)
  ) {
    const isFinish = /\b(done|finished|completed|success)\b/i.test(text)
    pushHint(hints, {
      type: isFinish ? 'tool_finished' : 'tool_started',
      label: `${isFinish ? 'Tool done' : 'Tool'}: apply_patch`,
      data: { tool: 'apply_patch', text },
    })
  }

  if (
    /\bexec_command\b/i.test(text) &&
    /\b(start|run|running|done|finished|completed|exited|code)\b/i.test(text)
  ) {
    const isFinish = /\b(done|finished|completed|exited|code)\b/i.test(text)
    pushHint(hints, {
      type: isFinish ? 'tool_finished' : 'tool_started',
      label: `${isFinish ? 'Tool done' : 'Tool'}: exec_command`,
      data: { tool: 'exec_command', text },
    })
  }

  // Avoid unused variable false positive if future codex patterns need `lower`.
  void lower

  return hints
}

export function inferTraceHintsFromLine(
  line: string,
  options?: { mirrorAsAssistantUpdate?: boolean; profile?: TraceInferenceProfile },
): InferredTraceHint[] {
  const text = normalizeWhitespace(line)
  if (!text) return []

  const hints: InferredTraceHint[] = []
  const lower = text.toLowerCase()
  const path = firstPathFromText(text)
  const profile = options?.profile ?? 'generic'

  if (options?.mirrorAsAssistantUpdate) {
    pushHint(hints, {
      type: 'assistant_update',
      label: truncateLabel(text),
      data: { text },
    })
  }

  if (/\bspawn(?:ed|ing)?\b.*\bagent\b/i.test(text)) {
    pushHint(hints, {
      type: 'agent_spawned',
      label: truncateLabel(text),
      data: { text },
    })
  }

  if (/\bagent\b.*\b(completed|finished|done)\b/i.test(text)) {
    pushHint(hints, {
      type: 'agent_completed',
      label: truncateLabel(text),
      data: { text },
    })
  }

  if (
    /\b(run(?:ning)?|invoke(?:d)?|calling|using)\b/i.test(text) &&
    /\b(tool|command)\b/i.test(text)
  ) {
    const isDone = /\b(done|finished|completed|exit(?:ed)?|success)\b/i.test(text)
    pushHint(hints, {
      type: isDone ? 'tool_finished' : 'tool_started',
      label: truncateLabel(text),
      data: { text },
    })
  }

  if (path) {
    if (
      /\b(read|reading|open|opened|inspect|inspecting|scan|scanning|view|viewing)\b/.test(
        lower,
      )
    ) {
      pushHint(hints, {
        type: 'file_read',
        label: `Read ${path}`,
        data: { path },
      })
    }

    if (
      /\b(write|writing|wrote|edit|edited|update|updated|patch|patched|create|created)\b/.test(
        lower,
      )
    ) {
      pushHint(hints, {
        type: 'file_written',
        label: `Write ${path}`,
        data: { path },
      })
    }
  }

  if (profile === 'codex') {
    hints.push(...inferCodexSpecificHints(text, lower))
  }

  return dedupeHints(hints)
}

function dedupeHints(hints: InferredTraceHint[]): InferredTraceHint[] {
  const seen = new Set<string>()
  const result: InferredTraceHint[] = []

  for (const hint of hints) {
    const path = typeof hint.data?.path === 'string' ? hint.data.path : ''
    const key = `${hint.type}|${hint.label}|${path}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(hint)
  }

  return result
}

export function hintTypeToTraceType(type: InferredTraceHint['type']): TraceEventType {
  return type
}
