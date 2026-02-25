import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { appendFile } from 'node:fs/promises'
import * as path from 'node:path'
import type { TraceEvent, TraceSessionSummary } from '../src/lib/traceTypes'

const SESSION_FILE_EXTENSION = '.jsonl'
const STORAGE_ROOT = path.resolve(process.cwd(), 'trace-storage')
const SESSIONS_DIR = path.join(STORAGE_ROOT, 'sessions')

function safeSessionId(sessionId: string): string {
  return sessionId.replace(/[^a-zA-Z0-9._-]/g, '_')
}

function getSessionFilePath(sessionId: string): string {
  return path.join(SESSIONS_DIR, `${safeSessionId(sessionId)}${SESSION_FILE_EXTENSION}`)
}

function parseEvents(lines: string): TraceEvent[] {
  return lines
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as TraceEvent)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
}

export function ensureTraceStorage() {
  mkdirSync(SESSIONS_DIR, { recursive: true })
}

export function readSessionEvents(sessionId: string): TraceEvent[] {
  ensureTraceStorage()
  const filePath = getSessionFilePath(sessionId)

  try {
    const contents = readFileSync(filePath, 'utf8')
    return parseEvents(contents)
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'ENOENT'
    ) {
      return []
    }

    throw error
  }
}

export function writeSessionEvents(sessionId: string, events: TraceEvent[]) {
  ensureTraceStorage()
  const filePath = getSessionFilePath(sessionId)
  const data = [...events]
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    .map((event) => JSON.stringify(event))
    .join('\n')

  writeFileSync(filePath, data.length > 0 ? `${data}\n` : '', 'utf8')
}

export async function appendSessionEvent(event: TraceEvent) {
  ensureTraceStorage()
  const filePath = getSessionFilePath(event.sessionId)
  await appendFile(filePath, `${JSON.stringify(event)}\n`, 'utf8')
}

export function listSessionSummaries(): TraceSessionSummary[] {
  ensureTraceStorage()

  const fileNames = readdirSync(SESSIONS_DIR)
    .filter((name) => name.endsWith(SESSION_FILE_EXTENSION))
    .sort()

  const sessions: TraceSessionSummary[] = []

  for (const fileName of fileNames) {
    const filePath = path.join(SESSIONS_DIR, fileName)
    const stats = statSync(filePath)

    if (stats.size === 0) continue

    const events = parseEvents(readFileSync(filePath, 'utf8'))
    if (events.length === 0) continue

    const first = events[0]
    const last = events.at(-1) ?? first

    sessions.push({
      sessionId: first.sessionId,
      startedAt: first.timestamp,
      lastEventAt: last.timestamp,
      eventCount: events.length,
      latestStatus: last.status,
    })
  }

  sessions.sort((a, b) => b.lastEventAt.localeCompare(a.lastEventAt))
  return sessions
}
