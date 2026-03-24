import React from 'react'

const TYPE_LABELS = {
  order:      'Sales / Purchase Order',
  order_item: 'Order Line Item',
  delivery:   'Delivery',
  invoice:    'Invoice / Billing Doc',
  billing:    'Billing Document',
  payment:    'Payment',
  journal:    'Journal Entry',
  customer:   'Customer',
  product:    'Product / Material',
  material:   'Material',
  plant:      'Plant / Warehouse',
  address:    'Address',
}

export default function NodeInspector({ node, onClose, onExpand }) {
  if (!node) return null
  const meta = node.data?.metadata || {}
  const entries = Object.entries(meta).filter(([, v]) => v !== '' && v !== null)

  return (
    <div style={{
      position: 'absolute',
      top: 0, right: 0,
      width: 300,
      height: '100%',
      background: '#13131a',
      borderLeft: '1px solid rgba(255,255,255,0.08)',
      zIndex: 10,
      display: 'flex',
      flexDirection: 'column',
      fontFamily: 'DM Sans, sans-serif',
    }}>
      {/* Header */}
      <div style={{
        padding: '16px 18px',
        borderBottom: '1px solid rgba(255,255,255,0.08)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
      }}>
        <div>
          <div style={{
            fontSize: 10,
            color: node.data?.color || '#7f77dd',
            fontFamily: 'DM Mono, monospace',
            fontWeight: 500,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            marginBottom: 4,
          }}>
            {TYPE_LABELS[node.data?.node_type] || node.data?.node_type}
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, fontFamily: 'Syne, sans-serif', color: '#e8e8f0' }}>
            {node.data?.label}
          </div>
          <div style={{ fontSize: 11, color: '#7a7a9a', marginTop: 2, fontFamily: 'DM Mono, monospace' }}>
            {node.data?.table}
          </div>
        </div>
        <button onClick={onClose} style={{
          background: 'none', border: 'none', color: '#7a7a9a',
          cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: 2,
        }}>×</button>
      </div>

      {/* Expand button */}
      <div style={{ padding: '10px 18px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        <button onClick={() => onExpand(node.id)} style={{
          background: 'rgba(127,119,221,0.12)',
          border: '1px solid rgba(127,119,221,0.3)',
          borderRadius: 6,
          color: '#a09be8',
          fontSize: 12,
          padding: '6px 14px',
          cursor: 'pointer',
          fontFamily: 'DM Mono, monospace',
          width: '100%',
        }}>
          ⊕ Expand neighbours
        </button>
      </div>

      {/* Metadata */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 18px' }}>
        <div style={{ fontSize: 10, color: '#7a7a9a', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10, fontFamily: 'DM Mono, monospace' }}>
          Metadata ({entries.length} fields)
        </div>
        {entries.map(([key, val]) => (
          <div key={key} style={{
            marginBottom: 10,
            borderBottom: '1px solid rgba(255,255,255,0.04)',
            paddingBottom: 8,
          }}>
            <div style={{ fontSize: 10, color: '#7a7a9a', fontFamily: 'DM Mono, monospace', marginBottom: 2 }}>
              {key}
            </div>
            <div style={{ fontSize: 12, color: '#c8c8e0', wordBreak: 'break-all', lineHeight: 1.5 }}>
              {String(val)}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
