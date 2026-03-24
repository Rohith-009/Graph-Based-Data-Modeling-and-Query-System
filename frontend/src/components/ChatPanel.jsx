import React, { useState, useRef, useEffect } from 'react'
import { postQuery } from '../api'

const SUGGESTED = [
  "Which products are associated with the most billing documents?",
  "Trace the full flow of a billing document",
  "Find sales orders delivered but not billed",
  "Show the top 10 customers by number of orders",
  "Which invoices have no corresponding payment?",
  "List all deliveries for a specific customer",
]

function SqlBlock({ sql }) {
  const [open, setOpen] = useState(false)
  if (!sql) return null
  return (
    <div style={{ marginTop: 10 }}>
      <button onClick={() => setOpen(o => !o)} style={{
        background: 'none', border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: 4, color: '#7a7a9a', fontSize: 10,
        padding: '3px 10px', cursor: 'pointer',
        fontFamily: 'DM Mono, monospace',
      }}>
        {open ? '▲ Hide SQL' : '▼ Show SQL'}
      </button>
      {open && (
        <pre style={{
          marginTop: 6,
          background: '#0d0d10',
          border: '1px solid rgba(255,255,255,0.07)',
          borderRadius: 6,
          padding: '10px 14px',
          fontSize: 11,
          color: '#a09be8',
          fontFamily: 'DM Mono, monospace',
          overflowX: 'auto',
          whiteSpace: 'pre-wrap',
          lineHeight: 1.6,
        }}>
          {sql}
        </pre>
      )}
    </div>
  )
}

function ResultsTable({ rows }) {
  const [open, setOpen] = useState(false)
  if (!rows || rows.length === 0) return null
  const cols = Object.keys(rows[0])
  return (
    <div style={{ marginTop: 10 }}>
      <button onClick={() => setOpen(o => !o)} style={{
        background: 'none', border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: 4, color: '#7a7a9a', fontSize: 10,
        padding: '3px 10px', cursor: 'pointer',
        fontFamily: 'DM Mono, monospace',
      }}>
        {open ? '▲ Hide data' : `▼ View ${rows.length} rows`}
      </button>
      {open && (
        <div style={{ marginTop: 8, overflowX: 'auto', borderRadius: 6, border: '1px solid rgba(255,255,255,0.07)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, fontFamily: 'DM Mono, monospace' }}>
            <thead>
              <tr style={{ background: 'rgba(255,255,255,0.04)' }}>
                {cols.map(c => (
                  <th key={c} style={{ padding: '6px 10px', color: '#7a7a9a', textAlign: 'left', fontWeight: 500, borderBottom: '1px solid rgba(255,255,255,0.08)', whiteSpace: 'nowrap' }}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 20).map((row, i) => (
                <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                  {cols.map(c => (
                    <td key={c} style={{ padding: '5px 10px', color: '#c8c8e0', whiteSpace: 'nowrap', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {row[c] !== null ? String(row[c]) : '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default function ChatPanel({ onHighlight }) {
  const [messages, setMessages] = useState([{
    role: 'system',
    text: 'Ask anything about the dataset — orders, deliveries, invoices, payments, customers, or products.',
  }])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function send(question) {
    const q = question || input.trim()
    if (!q || loading) return
    setInput('')
    setMessages(prev => [...prev, { role: 'user', text: q }])
    setLoading(true)

    try {
      const res = await postQuery(q)
      setMessages(prev => [...prev, {
        role: 'assistant',
        text: res.answer,
        sql: res.sql,
        rows: res.rows,
        rejected: res.rejected,
      }])
      // Highlight graph nodes if present in results
      if (res.rows?.length > 0 && onHighlight) {
        // Try to extract IDs from rows
        const ids = res.rows.flatMap(r => Object.values(r)).filter(v => v).map(String)
        onHighlight(ids)
      }
    } catch (e) {
      setMessages(prev => [...prev, { role: 'error', text: `Error: ${e.message}` }])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100%',
      background: '#13131a',
      fontFamily: 'DM Sans, sans-serif',
    }}>
      {/* Header */}
      <div style={{
        padding: '16px 20px',
        borderBottom: '1px solid rgba(255,255,255,0.08)',
        display: 'flex', alignItems: 'center', gap: 10,
      }}>
        <div style={{
          width: 8, height: 8, borderRadius: '50%',
          background: '#1d9e75', boxShadow: '0 0 8px #1d9e7580',
        }} />
        <div style={{ fontFamily: 'Syne, sans-serif', fontWeight: 600, fontSize: 14 }}>
          Query Assistant
        </div>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 16px 8px' }}>
        {messages.map((m, i) => (
          <div key={i} style={{ marginBottom: 14 }}>
            {m.role === 'system' && (
              <div style={{
                background: 'rgba(29,158,117,0.08)',
                border: '1px solid rgba(29,158,117,0.2)',
                borderRadius: 8,
                padding: '10px 14px',
                fontSize: 12, color: '#5ecba1', lineHeight: 1.6,
                fontStyle: 'italic',
              }}>
                {m.text}
              </div>
            )}
            {m.role === 'user' && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 4 }}>
                <div style={{
                  background: 'rgba(127,119,221,0.18)',
                  border: '1px solid rgba(127,119,221,0.25)',
                  borderRadius: '12px 12px 2px 12px',
                  padding: '9px 14px',
                  maxWidth: '85%',
                  fontSize: 13, color: '#d4d2f7', lineHeight: 1.55,
                }}>
                  {m.text}
                </div>
              </div>
            )}
            {m.role === 'assistant' && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <div style={{
                  width: 24, height: 24, borderRadius: 6, flexShrink: 0,
                  background: 'rgba(29,158,117,0.2)',
                  border: '1px solid rgba(29,158,117,0.3)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 12,
                }}>⬡</div>
                <div style={{ flex: 1 }}>
                  <div style={{
                    background: '#1a1a24',
                    border: '1px solid rgba(255,255,255,0.07)',
                    borderRadius: '2px 12px 12px 12px',
                    padding: '10px 14px',
                    fontSize: 13, color: '#c8c8e0', lineHeight: 1.65,
                  }}>
                    {m.rejected && (
                      <span style={{ color: '#d85a30', fontStyle: 'italic' }}>⚠ </span>
                    )}
                    {m.text}
                  </div>
                  <SqlBlock sql={m.sql} />
                  <ResultsTable rows={m.rows} />
                </div>
              </div>
            )}
            {m.role === 'error' && (
              <div style={{ color: '#d85a30', fontSize: 12, padding: '6px 0', fontFamily: 'DM Mono, monospace' }}>
                {m.text}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 14 }}>
            <div style={{
              width: 24, height: 24, borderRadius: 6,
              background: 'rgba(29,158,117,0.2)', border: '1px solid rgba(29,158,117,0.3)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12,
            }}>⬡</div>
            <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
              {[0,1,2].map(i => (
                <div key={i} style={{
                  width: 6, height: 6, borderRadius: '50%',
                  background: '#1d9e75',
                  animation: `pulse 1.2s ease-in-out ${i * 0.2}s infinite`,
                  opacity: 0.7,
                }} />
              ))}
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Suggestions */}
      {messages.length <= 1 && (
        <div style={{ padding: '0 16px 10px' }}>
          <div style={{ fontSize: 10, color: '#7a7a9a', fontFamily: 'DM Mono, monospace', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
            Suggested queries
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {SUGGESTED.map((s, i) => (
              <button key={i} onClick={() => send(s)} style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.07)',
                borderRadius: 6,
                color: '#9898b8',
                fontSize: 11,
                padding: '7px 12px',
                cursor: 'pointer',
                textAlign: 'left',
                fontFamily: 'DM Sans, sans-serif',
                transition: 'all 0.12s',
              }}
                onMouseEnter={e => e.target.style.borderColor = 'rgba(127,119,221,0.3)'}
                onMouseLeave={e => e.target.style.borderColor = 'rgba(255,255,255,0.07)'}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input */}
      <div style={{
        padding: '12px 16px 16px',
        borderTop: '1px solid rgba(255,255,255,0.08)',
        display: 'flex', gap: 8,
      }}>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && send()}
          placeholder="Ask about the dataset…"
          disabled={loading}
          style={{
            flex: 1,
            background: '#0d0d10',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 8,
            padding: '10px 14px',
            color: '#e8e8f0',
            fontSize: 13,
            fontFamily: 'DM Sans, sans-serif',
            outline: 'none',
          }}
        />
        <button
          onClick={() => send()}
          disabled={loading || !input.trim()}
          style={{
            background: loading || !input.trim() ? 'rgba(127,119,221,0.1)' : 'rgba(127,119,221,0.9)',
            border: 'none',
            borderRadius: 8,
            color: loading || !input.trim() ? '#7a7a9a' : '#fff',
            width: 40, height: 40,
            cursor: loading || !input.trim() ? 'not-allowed' : 'pointer',
            fontSize: 16,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0,
            transition: 'all 0.15s',
          }}
        >↑</button>
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 0.3; transform: scale(0.85); }
          50% { opacity: 1; transform: scale(1.1); }
        }
      `}</style>
    </div>
  )
}
