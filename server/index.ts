import { createServer } from 'node:http'
import { URL } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'
import { createDemoSessionEvents } from '../src/lib/demoTrace'
import type { TraceEvent, TraceSessionSummary, TraceWsMessage } from '../src/lib/traceTypes'
import {
  appendSessionEvent,
  ensureTraceStorage,
  listSessionSummaries,
  readSessionEvents,
  writeSessionEvents,
} from './storage'

const PORT = Number(process.env.TRACE_PORT ?? 4317)
const REPLAY_STEP_MS = 320
const SEEDED_SESSION_ID = 'demo-seeded-session'
const JSON_BODY_LIMIT_BYTES = 512_000

function sendJson(
  response: import('node:http').ServerResponse,
  statusCode: number,
  body: unknown,
) {
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type',
  })

  response.end(JSON.stringify(body))
}

function notFound(response: import('node:http').ServerResponse) {
  sendJson(response, 404, { error: 'Not found' })
}

async function readJsonBody(request: import('node:http').IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let total = 0

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buffer.length

    if (total > JSON_BODY_LIMIT_BYTES) {
      throw new Error('Request body too large')
    }

    chunks.push(buffer)
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  return JSON.parse(raw) as unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isTraceEvent(value: unknown): value is TraceEvent {
  if (!isRecord(value)) return false

  return (
    typeof value.id === 'string' &&
    typeof value.sessionId === 'string' &&
    typeof value.timestamp === 'string' &&
    typeof value.type === 'string' &&
    typeof value.label === 'string'
  )
}

async function ingestTraceEvent(event: TraceEvent) {
  await appendSessionEvent(event)

  const sessionSummary = summarizeSession(event.sessionId)
  if (sessionSummary?.eventCount === 1) {
    broadcast({ kind: 'session_created', session: sessionSummary })
  }

  broadcast({ kind: 'trace_event', event })
}

function seedDemoSession() {
  const existing = readSessionEvents(SEEDED_SESSION_ID)
  if (existing.length > 0) return

  const seededEvents = createDemoSessionEvents(
    SEEDED_SESSION_ID,
    new Date(Date.now() - 1000 * 60 * 15),
  ).map((event) =>
    event.id === 'session-root'
      ? { ...event, status: 'success' as const }
      : event,
  )

  writeSessionEvents(SEEDED_SESSION_ID, seededEvents)
}

function summarizeSession(sessionId: string): TraceSessionSummary | undefined {
  return listSessionSummaries().find((session) => session.sessionId === sessionId)
}

const server = createServer(async (request, response) => {
  if (!request.url) {
    sendJson(response, 400, { error: 'Missing URL' })
    return
  }

  if (request.method === 'OPTIONS') {
    sendJson(response, 204, {})
    return
  }

  const url = new URL(request.url, `http://${request.headers.host ?? 'localhost'}`)

  if (request.method === 'GET' && url.pathname === '/api/health') {
    sendJson(response, 200, {
      ok: true,
      serverTime: new Date().toISOString(),
    })
    return
  }

  if (request.method === 'GET' && url.pathname === '/api/sessions') {
    sendJson(response, 200, listSessionSummaries())
    return
  }

  if (request.method === 'GET' && url.pathname.startsWith('/api/sessions/')) {
    const match = url.pathname.match(/^\/api\/sessions\/([^/]+)\/events$/)
    if (!match) {
      notFound(response)
      return
    }

    const sessionId = decodeURIComponent(match[1])
    sendJson(response, 200, readSessionEvents(sessionId))
    return
  }

  if (request.method === 'POST' && url.pathname === '/api/demo/replay') {
    const sessionId = `demo-live-${Date.now()}`
    const demoEvents = createDemoSessionEvents(sessionId, new Date())

    void replayEvents(demoEvents)

    sendJson(response, 202, { sessionId })
    return
  }

  if (request.method === 'POST' && url.pathname === '/api/events') {
    let body: unknown
    try {
      body = await readJsonBody(request)
    } catch (error) {
      sendJson(response, 400, {
        error: error instanceof Error ? error.message : 'Invalid JSON body',
      })
      return
    }

    const incoming = Array.isArray(body) ? body : [body]

    if (incoming.length === 0) {
      sendJson(response, 400, { error: 'At least one event is required' })
      return
    }

    if (!incoming.every(isTraceEvent)) {
      sendJson(response, 400, { error: 'Invalid trace event payload' })
      return
    }

    for (const event of incoming) {
      await ingestTraceEvent(event)
    }

    sendJson(response, 202, {
      ok: true,
      count: incoming.length,
      sessionId: incoming[0].sessionId,
    })
    return
  }

  notFound(response)
})

const wss = new WebSocketServer({ noServer: true })
const clients = new Set<WebSocket>()

function broadcast(message: TraceWsMessage) {
  const encoded = JSON.stringify(message)

  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(encoded)
    }
  }
}

async function replayEvents(events: TraceEvent[]) {
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index]
    await new Promise((resolve) => setTimeout(resolve, REPLAY_STEP_MS))
    await appendSessionEvent(event)

    if (index === 0) {
      const sessionSummary = summarizeSession(event.sessionId)
      if (sessionSummary) {
        broadcast({ kind: 'session_created', session: sessionSummary })
      }
    }

    broadcast({ kind: 'trace_event', event })
  }

  broadcast({ kind: 'session_list_changed' })
}

wss.on('connection', (socket: WebSocket) => {
  clients.add(socket)
  socket.send(
    JSON.stringify({
      kind: 'hello',
      serverTime: new Date().toISOString(),
    } satisfies TraceWsMessage),
  )

  socket.on('close', () => {
    clients.delete(socket)
  })
})

server.on('upgrade', (request, socket, head) => {
  if (!request.url) {
    socket.destroy()
    return
  }

  const url = new URL(request.url, `http://${request.headers.host ?? 'localhost'}`)
  if (url.pathname !== '/ws') {
    socket.destroy()
    return
  }

  wss.handleUpgrade(request, socket, head, (client: WebSocket) => {
    wss.emit('connection', client, request)
  })
})

ensureTraceStorage()
seedDemoSession()

server.listen(PORT, () => {
  console.log(`Trace server listening on http://localhost:${PORT}`)
})
