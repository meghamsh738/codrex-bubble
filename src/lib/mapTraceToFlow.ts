import type { Edge, Node } from '@xyflow/react'
import type { TraceEvent, TraceEventType } from './traceTypes'

export type BubbleNodeData = {
  event: TraceEvent
  title: string
  subtitle?: string
  size: number
  density: 'regular' | 'compact' | 'tiny'
  showSubtitle: boolean
}

type FlowGraph = {
  nodes: Node<BubbleNodeData>[]
  edges: Edge[]
}

const COLORS: Record<TraceEventType, string> = {
  session_started: '#0b1220',
  prompt_received: '#2dd4ff',
  assistant_update: '#4f7cff',
  agent_spawned: '#14f1c6',
  agent_update: '#22d3ee',
  agent_completed: '#22c55e',
  tool_started: '#ff7a00',
  tool_finished: '#ff9a1f',
  file_read: '#7a8cab',
  file_written: '#a855f7',
  command_started: '#8b5cf6',
  command_stdout: '#64748b',
  command_finished: '#c084fc',
  error: '#ff4d6d',
  final_response: '#32ff87',
}

function bubbleSize(event: TraceEvent): number {
  switch (event.type) {
    case 'session_started':
      return 144
    case 'prompt_received':
      return 112
    case 'agent_spawned':
    case 'agent_completed':
    case 'final_response':
      return 104
    case 'tool_started':
    case 'tool_finished':
    case 'command_started':
    case 'command_finished':
      return 92
    case 'file_read':
    case 'file_written':
      return 72
    default:
      return 84
  }
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const sanitized = hex.replace('#', '')
  const normalized =
    sanitized.length === 3
      ? sanitized
          .split('')
          .map((part) => `${part}${part}`)
          .join('')
      : sanitized

  const value = Number.parseInt(normalized, 16)

  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  }
}

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function densityForSize(size: number): BubbleNodeData['density'] {
  if (size <= 76) return 'tiny'
  if (size <= 92) return 'compact'
  return 'regular'
}

function pathBaseName(value: string): string {
  const normalized = value.replace(/\\/g, '/')
  const parts = normalized.split('/').filter(Boolean)
  return parts.at(-1) ?? value
}

function titleFor(event: TraceEvent, size: number): string {
  const label = event.label.trim()
  const path = typeof event.data?.path === 'string' ? event.data.path : undefined
  const tool = typeof event.data?.tool === 'string' ? event.data.tool : undefined

  if ((event.type === 'file_read' || event.type === 'file_written') && path) {
    return truncate(pathBaseName(path), size <= 76 ? 12 : 18)
  }

  if ((event.type === 'tool_started' || event.type === 'tool_finished') && tool) {
    const compactTool = tool.replace(/^functions\./, '')
    return truncate(compactTool, size <= 92 ? 14 : 20)
  }

  if (event.type === 'command_stdout') {
    return 'stdout'
  }

  if (event.type === 'assistant_update') {
    return truncate(label, size <= 84 ? 14 : 22)
  }

  if (size <= 76) return truncate(label, 12)
  if (size <= 92) return truncate(label, 18)
  if (label.length <= 30) return label
  return truncate(label, 28)
}

function subtitleFor(event: TraceEvent, density: BubbleNodeData['density']): string | undefined {
  if (density !== 'regular') return undefined
  if (event.type === 'command_stdout') return undefined

  if (typeof event.data?.path === 'string') {
    const path = event.data.path
    if (event.type === 'file_read' || event.type === 'file_written') {
      return event.type === 'file_read' ? `Read • ${path}` : `Write • ${path}`
    }
    return path
  }

  if (typeof event.data?.cmd === 'string') return truncate(event.data.cmd, 52)
  if (typeof event.data?.text === 'string') {
    const text = event.data.text.replace(/\s+/g, ' ').trim()
    return truncate(text, 54)
  }
  if (event.actorId) return event.actorId
  return undefined
}

function resolveVisibleParent(
  event: TraceEvent,
  visibleEventsById: Map<string, TraceEvent>,
  allEventsById: Map<string, TraceEvent>,
): string | undefined {
  let currentParentId = event.parentId

  while (currentParentId) {
    if (visibleEventsById.has(currentParentId)) return currentParentId
    currentParentId = allEventsById.get(currentParentId)?.parentId
  }

  return undefined
}

function layoutEvents(events: TraceEvent[], parentLookup: Map<string, string | undefined>) {
  const childrenByParent = new Map<string, TraceEvent[]>()
  const roots: TraceEvent[] = []

  for (const event of events) {
    const resolvedParent = parentLookup.get(event.id)

    if (!resolvedParent) {
      roots.push(event)
      continue
    }

    const bucket = childrenByParent.get(resolvedParent) ?? []
    bucket.push(event)
    childrenByParent.set(resolvedParent, bucket)
  }

  const positions = new Map<string, { x: number; y: number }>()
  let nextRootY = 42

  function place(event: TraceEvent, depth: number, yStart: number): number {
    const children = childrenByParent.get(event.id) ?? []
    const x = 44 + depth * 236

    if (children.length === 0) {
      positions.set(event.id, { x, y: yStart })
      return yStart + 136
    }

    const branchTop = yStart
    let cursor = yStart
    for (const child of children) {
      cursor = place(child, depth + 1, cursor)
    }

    const branchBottom = cursor - 136
    positions.set(event.id, { x, y: Math.round((branchTop + branchBottom) / 2) })
    return cursor
  }

  for (const root of roots) {
    nextRootY = place(root, 0, nextRootY) + 48
  }

  return positions
}

export function mapTraceToFlow(events: TraceEvent[]): FlowGraph {
  const sorted = [...events].sort((a, b) => a.timestamp.localeCompare(b.timestamp))
  const allEventsById = new Map(sorted.map((event) => [event.id, event]))
  const visibleEventsById = new Map(sorted.map((event) => [event.id, event]))

  const resolvedParents = new Map<string, string | undefined>()
  for (const event of sorted) {
    resolvedParents.set(
      event.id,
      resolveVisibleParent(event, visibleEventsById, allEventsById),
    )
  }

  const positions = layoutEvents(sorted, resolvedParents)

  const nodes: Node<BubbleNodeData>[] = sorted.map((event) => {
    const size = bubbleSize(event)
    const density = densityForSize(size)
    const position = positions.get(event.id) ?? { x: 40, y: 40 }
    const subtitle = subtitleFor(event, density)
    const color = COLORS[event.type]

    return {
      id: event.id,
      type: 'bubble',
      position,
      data: {
        event,
        title: titleFor(event, size),
        subtitle,
        size,
        density,
        showSubtitle: density === 'regular' && typeof subtitle === 'string',
      },
      draggable: false,
      selectable: true,
      style: {
        width: size,
        height: size,
        background: `radial-gradient(circle at 28% 22%, ${rgba(color, 0.95)}, ${rgba(
          color,
          0.72,
        )} 58%, ${rgba(color, 0.48)})`,
        borderRadius: 999,
        color: '#f8fafc',
        border:
          event.status === 'running'
            ? `2px dashed ${rgba(color, 0.9)}`
            : `1.5px solid ${rgba(color, 0.55)}`,
        boxShadow: `0 0 0 1px ${rgba(color, 0.15)}, 0 0 18px ${rgba(
          color,
          0.28,
        )}, 0 10px 28px rgba(2, 6, 23, 0.55)`,
      },
    }
  })

  const edges: Edge[] = []

  for (const event of sorted) {
    const parentId = resolvedParents.get(event.id)
    if (!parentId) continue

    edges.push({
      id: `edge-${parentId}-${event.id}`,
      source: parentId,
      target: event.id,
      type: 'bezier',
      animated: event.status === 'running' || event.type === 'final_response',
      selectable: false,
      style: {
        stroke: rgba(COLORS[event.type], 0.42),
        strokeWidth: 2.25,
      },
    })
  }

  return { nodes, edges }
}
