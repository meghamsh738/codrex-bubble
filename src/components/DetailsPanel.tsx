import type { TraceEvent } from '../lib/traceTypes'

type DetailsPanelProps = {
  event?: TraceEvent
}

function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2)
}

export function DetailsPanel({ event }: DetailsPanelProps) {
  return (
    <aside className="details-panel" data-testid="details-panel">
      <div className="panel-header">
        <h2>Details</h2>
        {event ? <span className="event-pill">{event.type}</span> : null}
      </div>

      {!event ? (
        <div className="panel-empty">
          <p>Select a bubble or timeline row to inspect the event payload.</p>
        </div>
      ) : (
        <div className="details-content">
          <dl className="details-grid">
            <div>
              <dt>ID</dt>
              <dd>{event.id}</dd>
            </div>
            <div>
              <dt>Actor</dt>
              <dd>{event.actorId ?? 'main'}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{event.status ?? 'n/a'}</dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{new Date(event.timestamp).toLocaleString()}</dd>
            </div>
            <div>
              <dt>Parent</dt>
              <dd>{event.parentId ?? 'root'}</dd>
            </div>
            <div>
              <dt>Label</dt>
              <dd>{event.label}</dd>
            </div>
          </dl>

          <section className="details-block">
            <h3>Payload</h3>
            <pre>{formatJson(event.data ?? {})}</pre>
          </section>
        </div>
      )}
    </aside>
  )
}
