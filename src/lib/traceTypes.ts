export type TraceEventType =
  | 'session_started'
  | 'prompt_received'
  | 'assistant_update'
  | 'agent_spawned'
  | 'agent_update'
  | 'agent_completed'
  | 'tool_started'
  | 'tool_finished'
  | 'file_read'
  | 'file_written'
  | 'command_started'
  | 'command_stdout'
  | 'command_finished'
  | 'error'
  | 'final_response'

export type TraceStatus = 'running' | 'success' | 'error' | 'cancelled'

export interface TraceEvent {
  id: string
  sessionId: string
  timestamp: string
  type: TraceEventType
  parentId?: string
  actorId?: string
  label: string
  status?: TraceStatus
  data?: Record<string, unknown>
}

export interface TraceSessionSummary {
  sessionId: string
  startedAt: string
  lastEventAt: string
  eventCount: number
  latestStatus?: TraceStatus
}

export type TraceWsMessage =
  | {
      kind: 'hello'
      serverTime: string
    }
  | {
      kind: 'trace_event'
      event: TraceEvent
    }
  | {
      kind: 'session_created'
      session: TraceSessionSummary
    }
  | {
      kind: 'session_list_changed'
    }
