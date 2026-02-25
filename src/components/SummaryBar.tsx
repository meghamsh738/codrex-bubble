import type { TraceEvent } from '../lib/traceTypes'

type SummaryBarProps = {
  events: TraceEvent[]
  isLiveConnected: boolean
  isLoading: boolean
  sessionId: string
}

function formatDuration(events: TraceEvent[]): string {
  if (events.length < 2) return '0s'

  const first = new Date(events[0].timestamp).getTime()
  const last = new Date(events.at(-1)?.timestamp ?? events[0].timestamp).getTime()
  const totalSeconds = Math.max(0, Math.round((last - first) / 1000))

  if (totalSeconds < 60) return `${totalSeconds}s`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}m ${seconds}s`
}

function countByType(events: TraceEvent[], type: TraceEvent['type']): number {
  return events.filter((event) => event.type === type).length
}

export function SummaryBar({
  events,
  isLiveConnected,
  isLoading,
  sessionId,
}: SummaryBarProps) {
  const agentCount = countByType(events, 'agent_spawned')
  const toolCount =
    countByType(events, 'tool_started') + countByType(events, 'command_started')
  const fileCount =
    countByType(events, 'file_read') + countByType(events, 'file_written')

  return (
    <section className="summary-bar" aria-label="Session summary">
      <div className="summary-card" data-testid="summary-session">
        <span className="summary-label">Session</span>
        <strong>{sessionId || 'None selected'}</strong>
      </div>
      <div className="summary-card">
        <span className="summary-label">Events</span>
        <strong>{events.length}</strong>
      </div>
      <div className="summary-card">
        <span className="summary-label">Agents</span>
        <strong>{agentCount}</strong>
      </div>
      <div className="summary-card">
        <span className="summary-label">Tools/Commands</span>
        <strong>{toolCount}</strong>
      </div>
      <div className="summary-card">
        <span className="summary-label">Files touched</span>
        <strong>{fileCount}</strong>
      </div>
      <div className="summary-card">
        <span className="summary-label">Duration</span>
        <strong>{formatDuration(events)}</strong>
      </div>
      <div
        className={`summary-card status ${isLiveConnected ? 'online' : 'offline'}`}
        data-testid="summary-connection"
      >
        <span className="summary-label">Live feed</span>
        <strong>
          {isLoading ? 'Loading…' : isLiveConnected ? 'Connected' : 'Disconnected'}
        </strong>
      </div>
    </section>
  )
}
