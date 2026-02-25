import { Handle, Position, type NodeProps } from '@xyflow/react'
import type { BubbleNodeData } from '../lib/mapTraceToFlow'

function isLongSubtitle(value: string | undefined): value is string {
  return typeof value === 'string' && value.length > 0
}

export function BubbleNode({ data, selected }: NodeProps) {
  const bubbleData = data as BubbleNodeData
  const { event, subtitle } = bubbleData

  return (
    <div
      className={`bubble-node ${bubbleData.density} ${event.status ?? ''} ${
        selected ? 'selected' : ''
      }`}
      data-testid={`bubble-${event.id}`}
      title={`${event.type} • ${new Date(event.timestamp).toLocaleTimeString()}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={false}
        style={{ opacity: 0 }}
      />
      <div className="bubble-node__content">
        <p className="bubble-node__title">{bubbleData.title}</p>
        {bubbleData.showSubtitle && isLongSubtitle(subtitle) ? (
          <p className="bubble-node__subtitle">{subtitle}</p>
        ) : null}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={false}
        style={{ opacity: 0 }}
      />
    </div>
  )
}
