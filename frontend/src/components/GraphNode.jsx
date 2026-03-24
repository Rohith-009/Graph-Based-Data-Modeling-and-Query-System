import React, { memo } from 'react'
import { Handle, Position } from 'reactflow'

const TYPE_ICONS = {
  order:      '📦',
  order_item: '🔖',
  delivery:   '🚚',
  invoice:    '🧾',
  billing:    '🧾',
  payment:    '💳',
  journal:    '📒',
  customer:   '👤',
  product:    '🏷️',
  material:   '🏷️',
  plant:      '🏭',
  address:    '📍',
}

const GraphNode = memo(({ data, selected }) => {
  const icon = TYPE_ICONS[data.node_type] || '⬡'
  return (
    <div style={{
      background: selected ? data.color + '33' : '#1f1f2e',
      border: `1.5px solid ${selected ? data.color : 'rgba(255,255,255,0.1)'}`,
      borderRadius: 10,
      padding: '8px 14px',
      minWidth: 120,
      maxWidth: 180,
      cursor: 'pointer',
      boxShadow: selected ? `0 0 16px ${data.color}55` : 'none',
      transition: 'all 0.15s ease',
    }}>
      <Handle type="target" position={Position.Top} style={{ background: data.color, width: 6, height: 6 }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: 13 }}>{icon}</span>
        <div>
          <div style={{
            fontSize: 10,
            color: data.color,
            fontFamily: 'DM Mono, monospace',
            fontWeight: 500,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            marginBottom: 2,
          }}>
            {data.node_type}
          </div>
          <div style={{
            fontSize: 12,
            color: '#e8e8f0',
            fontFamily: 'DM Sans, sans-serif',
            fontWeight: 400,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            maxWidth: 130,
          }}>
            {data.label}
          </div>
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} style={{ background: data.color, width: 6, height: 6 }} />
    </div>
  )
})

GraphNode.displayName = 'GraphNode'
export default GraphNode
