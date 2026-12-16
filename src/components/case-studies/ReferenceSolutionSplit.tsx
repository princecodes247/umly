import { useEffect, useRef } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  BackgroundVariant,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type ReactFlowInstance,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Copy, Sparkles, X } from 'lucide-react'
import type { CaseStudy } from '../../types/caseStudy'
import { UmlMarkers } from '../canvas/UmlMarkers'
import { UML_NODE_TYPES, UML_EDGE_TYPES } from '../canvas/nodeRegistry'

interface ReferenceSolutionSplitProps {
  caseStudy: CaseStudy
  onClose: () => void
  onLoadIntoCanvas: () => void
}

export function ReferenceSolutionSplit({
  caseStudy,
  onClose,
  onLoadIntoCanvas,
}: ReferenceSolutionSplitProps) {
  const [refNodes, setRefNodes, onNodesChange] = useNodesState<Node>([])
  const [refEdges, setRefEdges, onEdgesChange] = useEdgesState<Edge>([])
  const rfInstanceRef = useRef<ReactFlowInstance | null>(null)

  useEffect(() => {
    setRefNodes(
      caseStudy.referenceSolution.nodes.map((n) => ({
        id: n.id,
        type: n.type,
        position: n.position,
        zIndex: n.type === 'boundary' ? -1 : undefined,
        data: n.data as unknown as Record<string, unknown>,
      }))
    )
    setRefEdges(
      caseStudy.referenceSolution.edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: 'umlEdge',
        data: e.data,
      }))
    )
  }, [caseStudy, setRefNodes, setRefEdges])

  useEffect(() => {
    if (refNodes.length === 0) return
    const timer = window.setTimeout(() => {
      rfInstanceRef.current?.fitView({ padding: 0.2, duration: 180 })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [refNodes])

  return (
    <section className="w-full lg:w-1/2 shrink-0 min-h-[380px] lg:min-h-0 lg:h-full border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)] bg-[var(--bg-primary)] flex flex-col overflow-hidden">
      {/* Pane Header */}
      <div className="h-10 px-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 bg-[var(--bg-secondary)]/50 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
            Reference Solution
          </span>
          <span className="px-1.5 py-0.5 rounded bg-[var(--notion-green-bg)] text-[var(--notion-green-text)] text-[10px] font-medium leading-none shrink-0">
            Read-only
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onLoadIntoCanvas}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
            title="Copy this reference diagram onto your editable canvas"
          >
            <Copy className="w-3 h-3 text-[var(--text-secondary)]" />
            <span>Load into Canvas</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
            aria-label="Close reference solution"
            title="Close reference solution"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Explanation */}
      {caseStudy.referenceSolution.explanation && (
        <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/30 flex items-start gap-2 text-[11.5px] text-[var(--text-secondary)] leading-relaxed shrink-0">
          <Sparkles className="w-3.5 h-3.5 text-[var(--notion-green-text)] shrink-0 mt-0.5" />
          <span>{caseStudy.referenceSolution.explanation}</span>
        </div>
      )}

      {/* Read-only ReactFlow Preview */}
      <div className="flex-1 min-h-0 p-1.5 sm:p-2 flex flex-col">
        <div className="flex-1 relative min-h-0 w-full rounded-[5px] border border-[var(--border-subtle)] overflow-hidden bg-[var(--bg-secondary)]">
          <div className="absolute inset-0">
            <ReactFlowProvider>
              <UmlMarkers />
              <ReactFlow
                nodes={refNodes}
                edges={refEdges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                nodeTypes={UML_NODE_TYPES}
                edgeTypes={UML_EDGE_TYPES}
                fitView
                fitViewOptions={{ padding: 0.2 }}
                onInit={(instance) => {
                  rfInstanceRef.current = instance
                  window.setTimeout(() => instance.fitView({ padding: 0.2 }), 80)
                }}
                nodesDraggable={false}
                nodesConnectable={false}
                elementsSelectable={false}
                proOptions={{ hideAttribution: true }}
              >
                <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
                <Controls showInteractive={false} />
              </ReactFlow>
            </ReactFlowProvider>
          </div>
        </div>
      </div>
    </section>
  )
}
