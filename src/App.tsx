import {
  useEffect,
  useMemo,
  useState,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  type ReactFlowInstance,
  type NodeMouseHandler,
  type NodeTypes,
} from '@xyflow/react'
import './App.css'
import { BubbleNode } from './components/BubbleNode'
import { DetailsPanel } from './components/DetailsPanel'
import { SummaryBar } from './components/SummaryBar'
import { TimelinePanel } from './components/TimelinePanel'
import {
  focusZoomForNodeSize,
  stepHeadingFor,
  shouldFitOverviewForStep,
  syncStepCursor,
  visibleEventsForStep,
  type StepCursorState,
} from './lib/stepPlayback'
import { defaultTraceFilters, filterTraceEvents } from './lib/traceFilters'
import { mapTraceToFlow } from './lib/mapTraceToFlow'
import { getWorkspaceLayoutMode } from './lib/workspaceLayout'
import type {
  TraceEvent,
  TraceSessionSummary,
  TraceWsMessage,
} from './lib/traceTypes'

const nodeTypes = {
  bubble: BubbleNode,
} satisfies NodeTypes

const MIN_FLOW_ZOOM = 0.15
const MAX_FLOW_ZOOM = 1.5
const WHEEL_ZOOM_BOOST = 0.00125

function numericNodeDimension(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function App() {
  const [sessions, setSessions] = useState<TraceSessionSummary[]>([])
  const [selectedSessionId, setSelectedSessionId] = useState<string>('')
  const [events, setEvents] = useState<TraceEvent[]>([])
  const [selectedEventId, setSelectedEventId] = useState<string>()
  const [filters, setFilters] = useState(defaultTraceFilters)
  const [isLiveConnected, setIsLiveConnected] = useState(false)
  const [isLoadingSessions, setIsLoadingSessions] = useState(true)
  const [isLoadingEvents, setIsLoadingEvents] = useState(false)
  const [isReplayingDemo, setIsReplayingDemo] = useState(false)
  const [loadError, setLoadError] = useState<string>()
  const [flowInstance, setFlowInstance] = useState<ReactFlowInstance | null>(null)
  const [stepCursor, setStepCursor] = useState<StepCursorState>({
    index: 0,
    followLatest: true,
  })
  const [showTimelinePanel, setShowTimelinePanel] = useState(true)
  const [showDetailsPanel, setShowDetailsPanel] = useState(true)

  async function fetchJson<T>(path: string): Promise<T> {
    const response = await fetch(path)

    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`)
    }

    return (await response.json()) as T
  }

  async function loadSessions() {
    setIsLoadingSessions(true)
    setLoadError(undefined)

    try {
      const nextSessions = await fetchJson<TraceSessionSummary[]>('/api/sessions')
      setSessions(nextSessions)

      if (!selectedSessionId && nextSessions.length > 0) {
        setSelectedSessionId(nextSessions[0].sessionId)
      }
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? `Could not reach trace server (${error.message}). Start the trace server and refresh.`
          : 'Could not reach trace server.',
      )
    } finally {
      setIsLoadingSessions(false)
    }
  }

  async function loadSessionEvents(sessionId: string) {
    setIsLoadingEvents(true)
    setLoadError(undefined)

    try {
      const nextEvents = await fetchJson<TraceEvent[]>(
        `/api/sessions/${encodeURIComponent(sessionId)}/events`,
      )
      setEvents(nextEvents)
      setSelectedEventId((current) =>
        current && nextEvents.some((event) => event.id === current)
          ? current
          : nextEvents.at(-1)?.id,
      )
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? `Could not load session events (${error.message}).`
          : 'Could not load session events.',
      )
      setEvents([])
      setSelectedEventId(undefined)
    } finally {
      setIsLoadingEvents(false)
    }
  }

  useEffect(() => {
    void loadSessions()
    // Initial load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!selectedSessionId) return
    setStepCursor({ index: 0, followLatest: true })
    void loadSessionEvents(selectedSessionId)
    // Session changes should refresh events.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSessionId])

  useEffect(() => {
    let active = true
    const socket = new WebSocket(
      `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws`,
    )

    socket.addEventListener('open', () => {
      if (!active) return
      setIsLiveConnected(true)
    })

    socket.addEventListener('close', () => {
      if (!active) return
      setIsLiveConnected(false)
    })

    socket.addEventListener('error', () => {
      if (!active) return
      setIsLiveConnected(false)
    })

    socket.addEventListener('message', (message) => {
      if (!active) return

      let payload: TraceWsMessage
      try {
        payload = JSON.parse(message.data) as TraceWsMessage
      } catch {
        return
      }

      if (payload.kind === 'trace_event') {
        setSessions((currentSessions) => {
          const existing = currentSessions.find(
            (session) => session.sessionId === payload.event.sessionId,
          )

          if (!existing) {
            return [
              {
                sessionId: payload.event.sessionId,
                eventCount: 1,
                startedAt: payload.event.timestamp,
                lastEventAt: payload.event.timestamp,
                latestStatus: payload.event.status,
              },
              ...currentSessions,
            ]
          }

          const updated = currentSessions.map((session) =>
            session.sessionId === payload.event.sessionId
              ? {
                  ...session,
                  eventCount: session.eventCount + 1,
                  lastEventAt: payload.event.timestamp,
                  latestStatus: payload.event.status ?? session.latestStatus,
                }
              : session,
          )

          updated.sort((a, b) => b.lastEventAt.localeCompare(a.lastEventAt))
          return updated
        })

        if (payload.event.sessionId === selectedSessionId) {
          setEvents((currentEvents) => {
            if (currentEvents.some((event) => event.id === payload.event.id)) {
              return currentEvents
            }

            return [...currentEvents, payload.event].sort((a, b) =>
              a.timestamp.localeCompare(b.timestamp),
            )
          })
          setSelectedEventId(payload.event.id)
        }
      }

      if (payload.kind === 'session_list_changed') {
        void loadSessions()
      }

      if (payload.kind === 'session_created') {
        setSessions((currentSessions) => {
          const withoutDuplicate = currentSessions.filter(
            (session) => session.sessionId !== payload.session.sessionId,
          )

          return [payload.session, ...withoutDuplicate].sort((a, b) =>
            b.lastEventAt.localeCompare(a.lastEventAt),
          )
        })
      }
    })

    return () => {
      active = false
      socket.close()
    }
    // Connect once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSessionId])

  async function replayDemoSession() {
    setIsReplayingDemo(true)
    setLoadError(undefined)

    try {
      const response = await fetch('/api/demo/replay', { method: 'POST' })
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`)
      }

      const result = (await response.json()) as { sessionId: string }
      setSelectedSessionId(result.sessionId)
      setEvents([])
      setSelectedEventId(undefined)
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? `Could not start demo replay (${error.message}).`
          : 'Could not start demo replay.',
      )
    } finally {
      setIsReplayingDemo(false)
    }
  }

  const filteredEvents = useMemo(
    () => filterTraceEvents(events, filters),
    [events, filters],
  )
  useEffect(() => {
    setStepCursor((current) => syncStepCursor(current, filteredEvents))
  }, [filteredEvents])

  const activeStepIndex =
    filteredEvents.length === 0
      ? -1
      : Math.min(stepCursor.index, filteredEvents.length - 1)
  const visibleEvents = useMemo(
    () =>
      activeStepIndex >= 0 ? visibleEventsForStep(filteredEvents, activeStepIndex) : [],
    [filteredEvents, activeStepIndex],
  )
  const flow = useMemo(() => mapTraceToFlow(visibleEvents), [visibleEvents])
  const activeStepEvent = activeStepIndex >= 0 ? filteredEvents[activeStepIndex] : undefined
  const stepHeading = stepHeadingFor(activeStepEvent)
  const shouldFitOverview = shouldFitOverviewForStep(filteredEvents, activeStepIndex)
  const selectedEvent =
    visibleEvents.find((event) => event.id === selectedEventId) ?? activeStepEvent
  const selectedVisibleEventId = selectedEvent?.id
  const canStepBackward = filteredEvents.length > 0 && activeStepIndex > 0
  const canStepForward =
    filteredEvents.length > 0 && activeStepIndex < filteredEvents.length - 1
  const workspaceLayoutMode = getWorkspaceLayoutMode(showTimelinePanel, showDetailsPanel)

  useEffect(() => {
    if (!flowInstance) return
    if (visibleEvents.length === 0) return

    const rafId = window.requestAnimationFrame(() => {
      if (!shouldFitOverview && activeStepEvent) {
        const activeNode = flow.nodes.find((node) => node.id === activeStepEvent.id)

        if (activeNode) {
          const nodeWidth =
            numericNodeDimension(activeNode.width) ??
            numericNodeDimension(activeNode.measured?.width) ??
            numericNodeDimension(activeNode.style?.width) ??
            72
          const nodeHeight =
            numericNodeDimension(activeNode.height) ??
            numericNodeDimension(activeNode.measured?.height) ??
            numericNodeDimension(activeNode.style?.height) ??
            72
          const focusZoom = Math.min(
            MAX_FLOW_ZOOM,
            Math.max(MIN_FLOW_ZOOM, focusZoomForNodeSize(Math.max(nodeWidth, nodeHeight))),
          )

          void flowInstance.setCenter(
            activeNode.position.x + nodeWidth / 2,
            activeNode.position.y + nodeHeight / 2,
            {
              zoom: focusZoom,
              duration: 220,
            },
          )

          return
        }
      }

      void flowInstance.fitView({
        padding: 0.14,
        minZoom: MIN_FLOW_ZOOM,
        maxZoom: MAX_FLOW_ZOOM,
        duration: 220,
      })
    })

    return () => {
      window.cancelAnimationFrame(rafId)
    }
  }, [
    flowInstance,
    flow.nodes,
    visibleEvents.length,
    selectedSessionId,
    activeStepIndex,
    activeStepEvent,
    shouldFitOverview,
  ])

  const handleNodeClick: NodeMouseHandler = (_event, node) => {
    setSelectedEventId(node.id)
  }

  const handleStepSliderChange = (nextValue: number) => {
    if (filteredEvents.length === 0) return

    const clamped = Math.min(Math.max(nextValue, 0), filteredEvents.length - 1)
    setStepCursor({
      index: clamped,
      followLatest: clamped === filteredEvents.length - 1,
    })
    setSelectedEventId(filteredEvents[clamped]?.id)
  }

  const stepBy = (delta: number) => {
    if (filteredEvents.length === 0) return
    const fallbackIndex = Math.max(activeStepIndex, 0)
    handleStepSliderChange(fallbackIndex + delta)
  }

  const jumpToLatestStep = () => {
    if (filteredEvents.length === 0) return
    handleStepSliderChange(filteredEvents.length - 1)
  }

  const handlePaneScroll = (event?: ReactWheelEvent<Element>) => {
    if (!event || !flowInstance) return
    if (event.ctrlKey) return
    if (!Number.isFinite(event.deltaY) || event.deltaY === 0) return

    const currentZoom = flowInstance.getZoom()
    const boostMagnitude = Math.min(Math.abs(event.deltaY), 90) * WHEEL_ZOOM_BOOST
    const factor = event.deltaY < 0 ? 1 + boostMagnitude : 1 / (1 + boostMagnitude)
    const nextZoom = Math.min(MAX_FLOW_ZOOM, Math.max(MIN_FLOW_ZOOM, currentZoom * factor))

    if (Math.abs(nextZoom - currentZoom) < 0.0001) return
    void flowInstance.zoomTo(nextZoom)
  }

  return (
    <div className="app-shell" data-testid="app-shell">
      <header className="app-topbar">
        <div>
          <p className="eyebrow">Codex Activity Graph</p>
          <h1>Bubble Trace Visualizer</h1>
          <p className="subtle">
            Visualize session prompts, tool calls, spawned agents, file access,
            and final responses as a live execution graph.
          </p>
        </div>
        <div className="toolbar-actions">
          <label className="field" htmlFor="session-select">
            <span>Session</span>
            <select
              id="session-select"
              data-testid="session-select"
              value={selectedSessionId}
              disabled={sessions.length === 0}
              onChange={(event) => setSelectedSessionId(event.target.value)}
            >
              {sessions.length === 0 ? (
                <option value="">No sessions</option>
              ) : null}
              {sessions.map((session) => (
                <option key={session.sessionId} value={session.sessionId}>
                  {session.sessionId}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="primary-button"
            data-testid="replay-demo-button"
            onClick={replayDemoSession}
            disabled={isReplayingDemo}
          >
            {isReplayingDemo ? 'Replaying…' : 'Replay Demo Session'}
          </button>
        </div>
      </header>

      <SummaryBar
        events={events}
        isLiveConnected={isLiveConnected}
        isLoading={isLoadingSessions || isLoadingEvents}
        sessionId={selectedSessionId}
      />

      <section className="controls-strip" aria-label="Filters">
        <div className="filter-group" data-testid="filter-group">
          <label>
            <input
              type="checkbox"
              checked={filters.showAssistantUpdates}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  showAssistantUpdates: event.target.checked,
                }))
              }
            />
            Assistant updates
          </label>
          <label>
            <input
              type="checkbox"
              checked={filters.showCommandStdout}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  showCommandStdout: event.target.checked,
                }))
              }
            />
            Command stdout
          </label>
          <label>
            <input
              type="checkbox"
              checked={filters.showFileReads}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  showFileReads: event.target.checked,
                }))
              }
            />
            File reads
          </label>
          <label>
            <input
              type="checkbox"
              checked={filters.showFileWrites}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  showFileWrites: event.target.checked,
                }))
              }
            />
            File writes
          </label>
        </div>
        <div className="controls-strip__actions">
          <div className="panel-toggle-group" aria-label="Panel visibility toggles">
            <button
              type="button"
              className={`ghost-button panel-toggle ${showTimelinePanel ? 'is-on' : ''}`}
              aria-pressed={showTimelinePanel}
              data-testid="toggle-timeline-panel"
              onClick={() => setShowTimelinePanel((current) => !current)}
            >
              {showTimelinePanel ? 'Hide Timeline' : 'Show Timeline'}
            </button>
            <button
              type="button"
              className={`ghost-button panel-toggle ${showDetailsPanel ? 'is-on' : ''}`}
              aria-pressed={showDetailsPanel}
              data-testid="toggle-details-panel"
              onClick={() => setShowDetailsPanel((current) => !current)}
            >
              {showDetailsPanel ? 'Hide Details' : 'Show Details'}
            </button>
          </div>

          <button
            type="button"
            className="ghost-button"
            onClick={() => void loadSessions()}
          >
            Refresh Sessions
          </button>
        </div>
      </section>

      <section
        className="step-strip step-strip--heading"
        aria-label="Playback steps"
        data-testid="step-strip"
      >
        <div className="step-strip__heading">
          <p className="step-strip__eyebrow">
            Step {activeStepIndex >= 0 ? activeStepIndex + 1 : 0} of {filteredEvents.length}
            {stepCursor.followLatest && filteredEvents.length > 0 ? ' • Following live' : ''}
          </p>
          <h2 data-testid="step-heading-title">{stepHeading.title}</h2>
          <p className="step-strip__subtle" data-testid="step-heading-subtitle">
            {stepHeading.subtitle}
          </p>
        </div>

      </section>

      {loadError ? (
        <div className="status-banner error" role="alert" data-testid="error-banner">
          {loadError}
        </div>
      ) : null}

      <main className={`workspace-grid layout-${workspaceLayoutMode}`}>
        {showTimelinePanel ? (
          <TimelinePanel
            events={visibleEvents}
            selectedEventId={selectedVisibleEventId}
            isLoading={isLoadingEvents}
            onSelectEvent={setSelectedEventId}
          />
        ) : null}

        <section
          className="graph-panel"
          aria-label="Execution graph"
          data-testid="graph-panel"
        >
          {visibleEvents.length === 0 ? (
            <div className="empty-state" data-testid="empty-state">
              <h2>No events yet</h2>
              <p>
                Start a demo replay or connect the trace server to a Codex
                wrapper that emits structured events.
              </p>
            </div>
          ) : (
            <ReactFlow
              nodes={flow.nodes}
              edges={flow.edges}
              nodeTypes={nodeTypes}
              onInit={setFlowInstance}
              fitView
              fitViewOptions={{ padding: 0.14, minZoom: 0.2 }}
              minZoom={MIN_FLOW_ZOOM}
              maxZoom={MAX_FLOW_ZOOM}
              onNodeClick={handleNodeClick}
              onPaneScroll={handlePaneScroll}
              proOptions={{ hideAttribution: true }}
            >
              <Background
                variant={BackgroundVariant.Dots}
                gap={22}
                size={1.2}
                color="rgba(45, 212, 255, 0.14)"
              />
              <MiniMap
                className="graph-minimap"
                position="bottom-right"
                pannable={false}
                zoomable={false}
                bgColor="rgba(6, 10, 18, 0.92)"
                maskColor="rgba(226, 232, 240, 0.05)"
                maskStrokeColor="rgba(45, 212, 255, 0.32)"
                maskStrokeWidth={1}
                nodeBorderRadius={8}
                style={{
                  width: 104,
                  height: 68,
                }}
                nodeColor={(node) =>
                  typeof node.style?.background === 'string'
                    ? node.style.background
                    : '#64748b'
                }
              />
              <Controls position="bottom-right" />
            </ReactFlow>
          )}

          {filteredEvents.length > 0 ? (
            <div
              className="graph-step-dock"
              aria-label="Step playback controls"
              data-testid="graph-step-dock"
            >
              <div className="graph-step-dock__meta">
                <span>
                  Step {activeStepIndex >= 0 ? activeStepIndex + 1 : 0}/{filteredEvents.length}
                </span>
                <strong>{activeStepEvent?.label ?? 'No step selected'}</strong>
              </div>

              <div className="step-strip__controls">
                <div className="step-strip__buttons">
                  <button
                    type="button"
                    className="ghost-button step-button"
                    onClick={() => stepBy(-1)}
                    disabled={!canStepBackward}
                    data-testid="step-prev-button"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    className="ghost-button step-button"
                    onClick={() => stepBy(1)}
                    disabled={!canStepForward}
                    data-testid="step-next-button"
                  >
                    Next
                  </button>
                  <button
                    type="button"
                    className="ghost-button step-button"
                    onClick={jumpToLatestStep}
                    disabled={filteredEvents.length === 0 || stepCursor.followLatest}
                    data-testid="step-latest-button"
                  >
                    Latest
                  </button>
                </div>

                <label className="step-slider-label" htmlFor="step-slider">
                  <span>Step scrub</span>
                  <input
                    id="step-slider"
                    data-testid="step-slider"
                    type="range"
                    min={0}
                    max={Math.max(filteredEvents.length - 1, 0)}
                    step={1}
                    value={Math.max(activeStepIndex, 0)}
                    disabled={filteredEvents.length === 0}
                    onChange={(event) => handleStepSliderChange(Number(event.target.value))}
                  />
                </label>
              </div>
            </div>
          ) : null}
        </section>

        {showDetailsPanel ? <DetailsPanel event={selectedEvent} /> : null}
      </main>
    </div>
  )
}

export default App
