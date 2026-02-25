import type { TraceEvent, TraceEventType } from './traceTypes'

export type StepCursorState = {
  index: number
  followLatest: boolean
}

const overviewTerminalStepTypes = new Set<TraceEventType>([
  'final_response',
  'command_finished',
  'error',
])

export function maxStepIndexFor(events: TraceEvent[]): number {
  return Math.max(0, events.length - 1)
}

export function clampStepIndex(index: number, events: TraceEvent[]): number {
  if (events.length === 0) return 0
  return Math.min(Math.max(index, 0), maxStepIndexFor(events))
}

export function syncStepCursor(
  current: StepCursorState,
  events: TraceEvent[],
): StepCursorState {
  if (events.length === 0) {
    if (current.index === 0 && current.followLatest) return current
    return { index: 0, followLatest: true }
  }

  const maxIndex = maxStepIndexFor(events)

  if (current.followLatest) {
    if (current.index === maxIndex) return current
    return { index: maxIndex, followLatest: true }
  }

  const clampedIndex = clampStepIndex(current.index, events)
  if (current.index === clampedIndex) return current

  return {
    index: clampedIndex,
    followLatest: false,
  }
}

export function visibleEventsForStep(
  events: TraceEvent[],
  stepIndex: number,
): TraceEvent[] {
  if (events.length === 0) return []
  const clamped = clampStepIndex(stepIndex, events)
  return events.slice(0, clamped + 1)
}

export function shouldFitOverviewForStep(
  events: TraceEvent[],
  stepIndex: number,
): boolean {
  if (events.length === 0) return true

  const clamped = clampStepIndex(stepIndex, events)
  const activeEvent = events[clamped]

  if (!activeEvent) return true
  if (clamped !== events.length - 1) return false

  return overviewTerminalStepTypes.has(activeEvent.type)
}

export function focusZoomForNodeSize(nodeSize: number): number {
  if (!Number.isFinite(nodeSize) || nodeSize <= 0) return 0.95
  if (nodeSize <= 56) return 1.2
  if (nodeSize <= 66) return 1.08
  if (nodeSize <= 82) return 0.98
  if (nodeSize <= 100) return 0.9
  return 0.82
}

export function stepHeadingFor(event: TraceEvent | undefined): {
  title: string
  subtitle: string
} {
  if (!event) {
    return {
      title: 'No step selected',
      subtitle: 'Load a session or replay a demo to scrub the execution graph.',
    }
  }

  const actor = event.actorId ?? 'main'
  const typeLabel = event.type.replace(/_/g, ' ')
  const timeLabel = new Date(event.timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })

  return {
    title: event.label,
    subtitle: `${typeLabel} • ${actor} • ${timeLabel}`,
  }
}
