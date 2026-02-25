import type { TraceEvent } from '../lib/traceTypes'

type TimelinePanelProps = {
  events: TraceEvent[]
  selectedEventId?: string
  isLoading: boolean
  onSelectEvent: (eventId: string) => void
}

function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function eventSummary(event: TraceEvent): string {
  if (typeof event.data?.path === 'string') return event.data.path
  if (typeof event.data?.cmd === 'string') return event.data.cmd
  if (typeof event.data?.text === 'string') {
    return event.data.text.replace(/\s+/g, ' ').slice(0, 84)
  }
  return event.actorId ?? 'main'
}

export function TimelinePanel({
  events,
  selectedEventId,
  isLoading,
  onSelectEvent,
}: TimelinePanelProps) {
  return (
    <aside className="timeline-panel" data-testid="timeline-panel">
      <div className="panel-header">
        <h2>Timeline</h2>
        <span className="event-pill">{events.length} shown</span>
      </div>

      {isLoading ? (
        <div className="panel-empty">
          <p>Loading session events…</p>
        </div>
      ) : events.length === 0 ? (
        <div className="panel-empty">
          <p>No events for this session yet.</p>
        </div>
      ) : (
        <ul className="timeline-list" data-testid="timeline-list">
          {events.map((event) => (
            <li key={event.id}>
              <button
                type="button"
                className={`timeline-row ${selectedEventId === event.id ? 'active' : ''}`}
                data-testid={`timeline-row-${event.id}`}
                onClick={() => onSelectEvent(event.id)}
              >
                <span className={`timeline-dot ${event.type}`} aria-hidden />
                <span className="timeline-row__main">
                  <span className="timeline-row__title">{event.label}</span>
                  <span className="timeline-row__meta">{eventSummary(event)}</span>
                </span>
                <span className="timeline-row__time">{formatClock(event.timestamp)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
