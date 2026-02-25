import { describe, expect, it } from 'vitest'
import { createDemoSessionEvents } from './demoTrace'
import { mapTraceToFlow } from './mapTraceToFlow'
import { defaultTraceFilters, filterTraceEvents } from './traceFilters'

describe('mapTraceToFlow', () => {
  it('creates graph nodes and parent edges for demo events', () => {
    const events = createDemoSessionEvents('test-session', new Date('2026-02-25T12:00:00Z'))

    const { nodes, edges } = mapTraceToFlow(events)
    const nodeIds = new Set(nodes.map((node) => node.id))

    expect(nodes.length).toBe(events.length)
    expect(nodeIds.has('session-root')).toBe(true)
    expect(nodeIds.has('prompt-1')).toBe(true)
    expect(
      edges.some((edge) => edge.source === 'session-root' && edge.target === 'prompt-1'),
    ).toBe(true)

    expect(edges.every((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target))).toBe(
      true,
    )
  })

  it('can hide noisy event types while keeping a valid graph', () => {
    const events = createDemoSessionEvents('test-session', new Date('2026-02-25T12:00:00Z'))
    const filtered = filterTraceEvents(events, {
      ...defaultTraceFilters,
      showAssistantUpdates: false,
      showFileReads: false,
      showCommandStdout: false,
    })

    const { nodes, edges } = mapTraceToFlow(filtered)
    const nodeIds = new Set(nodes.map((node) => node.id))

    expect(nodes.some((node) => node.data.event.type === 'file_read')).toBe(false)
    expect(nodes.some((node) => node.data.event.type === 'assistant_update')).toBe(false)
    expect(nodes.some((node) => node.data.event.type === 'command_stdout')).toBe(false)
    expect(edges.every((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target))).toBe(
      true,
    )
  })
})
