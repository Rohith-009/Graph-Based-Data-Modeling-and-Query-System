import React, { useState, useEffect } from 'react'
import GraphView from './components/GraphView'
import ChatPanel from './components/ChatPanel'
import { fetchHealth } from './api'

export default function App() {
  const [health, setHealth] = useState(null)
  const [highlightIds, setHighlightIds] = useState([])
  const [splitPos, setSplitPos] = useState(62) // % of width for graph
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    fetchHealth().then(setHealth).catch(() => setHealth({ status: 'error' }))
  }, [])

  // Drag-to-resize split pane
  const onMouseDown = (e) => {
    e.preventDefault()
    setDragging(true)
  }
  useEffect(() => {
    if (!dragging) return
    const onMove = (e) => {
      const pct = (e.clientX / window.innerWidth) * 100
      setSplitPos(Math.max(30, Math.min(80, pct)))
    }
    const onUp = () => setDragging(false)
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [dragging])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', width: '100vw', overflow: 'hidden' }}>
      {/* Top Bar */}
      <div style={{
        height: 52,
        background: '#0d0d10',
        borderBottom: '1px solid rgba(255,255,255,0.08)',
        display: 'flex',
        alignItems: 'center',
        padding: '0 24px',
        gap: 24,
        flexShrink: 0,
        zIndex: 100,
      }}>
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 28, height: 28,
            background: 'rgba(127,119,221,0.2)',
            border: '1px solid rgba(127,119,221,0.4)',
            borderRadius: 7,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 14,
          }}>⬡</div>
          <span style={{ fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 15, letterSpacing: '-0.01em' }}>
            Graph<span style={{ color: '#7f77dd' }}>Q</span>
          </span>
        </div>

        {/* Stats badges */}
        {health && health.status === 'ok' && (
          <div style={{ display: 'flex', gap: 8 }}>
            {[
              { label: 'nodes', val: health.nodes, color: '#7f77dd' },
              { label: 'edges', val: health.edges, color: '#1d9e75' },
              { label: 'tables', val: health.tables?.length || 0, color: '#ba7517' },
            ].map(({ label, val, color }) => (
              <div key={label} style={{
                background: `${color}18`,
                border: `1px solid ${color}30`,
                borderRadius: 5,
                padding: '3px 10px',
                fontSize: 11,
                fontFamily: 'DM Mono, monospace',
                color: color,
              }}>
                {val.toLocaleString()} {label}
              </div>
            ))}
          </div>
        )}

        {health?.status === 'error' && (
          <span style={{ fontSize: 11, color: '#d85a30', fontFamily: 'DM Mono, monospace' }}>
            ⚠ Backend offline — start FastAPI server
          </span>
        )}

        {/* Table list */}
        {health?.tables && (
          <div style={{ display: 'flex', gap: 6, marginLeft: 8 }}>
            {health.tables.map(t => (
              <span key={t} style={{
                fontSize: 10, color: '#7a7a9a',
                fontFamily: 'DM Mono, monospace',
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.07)',
                borderRadius: 4,
                padding: '2px 7px',
              }}>{t}</span>
            ))}
          </div>
        )}
      </div>

      {/* Main split pane */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
        {/* Graph pane */}
        <div style={{ width: `${splitPos}%`, height: '100%', position: 'relative' }}>
          <GraphView highlightIds={highlightIds} />
        </div>

        {/* Drag handle */}
        <div
          onMouseDown={onMouseDown}
          style={{
            width: 4,
            height: '100%',
            background: dragging ? 'rgba(127,119,221,0.5)' : 'rgba(255,255,255,0.05)',
            cursor: 'col-resize',
            transition: 'background 0.15s',
            flexShrink: 0,
          }}
        />

        {/* Chat pane */}
        <div style={{ flex: 1, height: '100%', overflow: 'hidden' }}>
          <ChatPanel onHighlight={setHighlightIds} />
        </div>
      </div>
    </div>
  )
}
