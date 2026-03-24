import React, { useCallback, useEffect, useState } from 'react'
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  addEdge,
  MarkerType,
} from 'reactflow'
import 'reactflow/dist/style.css'
import GraphNode from './GraphNode'
import NodeInspector from './NodeInspector'
import { fetchGraph, fetchNeighbours } from '../api'

const nodeTypes = { graphNode: GraphNode }

// Simple force-layout positioning using layered approach
function layoutNodes(rawNodes, rawEdges) {
  const typeOrder = ['customer', 'order', 'order_item', 'delivery', 'invoice', 'billing', 'payment', 'journal', 'product', 'material', 'plant', 'address']
  const groups = {}
  rawNodes.forEach(n => {
    const t = n.node_type
    if (!groups[t]) groups[t] = []
    groups[t].push(n)
  })

  const positioned = []
  const typesSorted = Object.keys(groups).sort(
    (a, b) => (typeOrder.indexOf(a) ?? 99) - (typeOrder.indexOf(b) ?? 99)
  )

  let col = 0
  for (const t of typesSorted) {
    const nodes = groups[t]
    nodes.forEach((n, i) => {
      positioned.push({
        id: n.id,
        type: 'graphNode',
        position: { x: col * 240 + (i % 3) * 10, y: Math.floor(i / 3) * 110 + 40 },
        data: {
          label: n.label,
          node_type: n.node_type,
          color: n.color,
          table: n.table,
          metadata: n.metadata || {},
        },
      })
    })
    col++
  }
  return positioned
}

export default function GraphView({ highlightIds }) {
  const [nodes, setNodes, onNodesChange] = useNodesState([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState({ nodes: 0, edges: 0 })
  const [filter, setFilter] = useState('all')
  const [allData, setAllData] = useState({ nodes: [], edges: [] })

  useEffect(() => {
    setLoading(true)
    fetchGraph(400).then(data => {
      setAllData(data)
      applyFilter(data, 'all')
      setStats({ nodes: data.nodes.length, edges: data.edges.length })
      setLoading(false)
    }).catch(e => {
      console.error(e)
      setLoading(false)
    })
  }, [])

  // Highlight nodes referenced in chat answers
  useEffect(() => {
    if (!highlightIds || highlightIds.length === 0) return
    setNodes(prev => prev.map(n => ({
      ...n,
      style: highlightIds.includes(n.id)
        ? { filter: 'brightness(1.4)', outline: '2px solid #7f77dd' }
        : {},
    })))
  }, [highlightIds])

  function applyFilter(data, type) {
    const filtered = type === 'all'
      ? data.nodes
      : data.nodes.filter(n => n.node_type === type)

    const positioned = layoutNodes(filtered, data.edges)
    setNodes(positioned)

    const nodeIds = new Set(filtered.map(n => n.id))
    const filteredEdges = data.edges
      .filter(e => nodeIds.has(e.source) && nodeIds.has(e.target))
      .map((e, i) => ({
        id: `e-${i}`,
        source: e.source,
        target: e.target,
        label: e.via || '',
        style: { stroke: 'rgba(255,255,255,0.12)', strokeWidth: 1 },
        markerEnd: { type: MarkerType.ArrowClosed, color: 'rgba(255,255,255,0.2)', width: 12, height: 12 },
        labelStyle: { fill: '#7a7a9a', fontSize: 9, fontFamily: 'DM Mono, monospace' },
        labelBgStyle: { fill: '#1a1a24', fillOpacity: 0.8 },
      }))
    setEdges(filteredEdges)
    setFilter(type)
  }

  const onNodeClick = useCallback((_, node) => setSelected(node), [])

  const onExpand = useCallback((nodeId) => {
    fetchNeighbours(nodeId).then(data => {
      setNodes(prev => {
        const existing = new Set(prev.map(n => n.id))
        const newOnes = data.nodes.filter(n => !existing.has(n.id))
        const positioned = layoutNodes(newOnes, data.edges)
        // Offset so they don't stack on top
        const offset = 300 + prev.length * 20
        return [...prev, ...positioned.map(n => ({
          ...n,
          position: { x: n.position.x + offset, y: n.position.y + offset }
        }))]
      })
      setEdges(prev => {
        const existing = new Set(prev.map(e => e.id))
        const newEdges = data.edges.filter(e => !existing.has(`e-${e.source}-${e.target}`)).map(e => ({
          id: `e-${e.source}-${e.target}`,
          source: e.source,
          target: e.target,
          style: { stroke: 'rgba(127,119,221,0.4)', strokeWidth: 1.5 },
          markerEnd: { type: MarkerType.ArrowClosed, color: '#7f77dd', width: 12, height: 12 },
        }))
        return [...prev, ...newEdges]
      })
    })
    setSelected(null)
  }, [])

  // All unique node types for filter bar
  const nodeTypes2 = [...new Set(allData.nodes.map(n => n.node_type))].sort()

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      {/* Filter bar */}
      <div style={{
        position: 'absolute', top: 16, left: 16, zIndex: 5,
        display: 'flex', gap: 6, flexWrap: 'wrap',
      }}>
        {['all', ...nodeTypes2].map(t => (
          <button key={t} onClick={() => applyFilter(allData, t)} style={{
            background: filter === t ? 'rgba(127,119,221,0.25)' : 'rgba(19,19,26,0.9)',
            border: `1px solid ${filter === t ? 'rgba(127,119,221,0.6)' : 'rgba(255,255,255,0.1)'}`,
            borderRadius: 5,
            color: filter === t ? '#a09be8' : '#7a7a9a',
            fontSize: 10,
            padding: '4px 10px',
            cursor: 'pointer',
            fontFamily: 'DM Mono, monospace',
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            transition: 'all 0.15s',
          }}>
            {t}
          </button>
        ))}
      </div>

      {/* Stats */}
      <div style={{
        position: 'absolute', bottom: 16, left: 16, zIndex: 5,
        background: 'rgba(19,19,26,0.9)',
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: 6,
        padding: '6px 12px',
        fontSize: 10,
        color: '#7a7a9a',
        fontFamily: 'DM Mono, monospace',
      }}>
        {nodes.length} nodes · {edges.length} edges
      </div>

      {loading && (
        <div style={{
          position: 'absolute', inset: 0, zIndex: 20,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'rgba(13,13,16,0.7)',
          fontSize: 13, color: '#7a7a9a', fontFamily: 'DM Mono, monospace',
        }}>
          Loading graph…
        </div>
      )}

      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick}
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.05}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <Background color="rgba(255,255,255,0.03)" gap={28} size={1} />
        <Controls showInteractive={false} />
        <MiniMap
          nodeColor={n => n.data?.color || '#888780'}
          maskColor="rgba(13,13,16,0.7)"
          style={{ width: 120, height: 80 }}
        />
      </ReactFlow>

      <NodeInspector
        node={selected}
        onClose={() => setSelected(null)}
        onExpand={onExpand}
      />
    </div>
  )
}
