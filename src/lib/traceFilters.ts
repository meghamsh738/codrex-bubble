import type { TraceEvent } from './traceTypes'

export type TraceFilters = {
  showAssistantUpdates: boolean
  showCommandStdout: boolean
  showFileReads: boolean
  showFileWrites: boolean
}

export const defaultTraceFilters: TraceFilters = {
  showAssistantUpdates: true,
  showCommandStdout: false,
  showFileReads: true,
  showFileWrites: true,
}

export function filterTraceEvents(
  events: TraceEvent[],
  filters: TraceFilters,
): TraceEvent[] {
  return events.filter((event) => {
    if (!filters.showAssistantUpdates && event.type === 'assistant_update') {
      return false
    }

    if (!filters.showCommandStdout && event.type === 'command_stdout') {
      return false
    }

    if (!filters.showFileReads && event.type === 'file_read') {
      return false
    }

    if (!filters.showFileWrites && event.type === 'file_written') {
      return false
    }

    return true
  })
}
