import React, { useMemo, useState } from 'react'
import { ViewportPortal, type Node } from '@xyflow/react'
import { ArrowUp, ArrowRight, ArrowDown, ArrowLeft } from 'lucide-react'
import type { DiagramType } from '../../lib/diagramStorage'
import type { UmlRelationshipType } from '../../types/game'
import type { StudioElementKind } from './StudioBottomDock'
import { getNodeDimensions } from './canvasHelpers'
import { buildInitialNodeData, getDefaultNodeBox } from './nodeFactory'
import { UML_NODE_TYPES } from '../canvas/nodeRegistry'

type Direction = 'top' | 'right' | 'bottom' | 'left'
type ConnectableElementKind = Exclude<StudioElementKind, 'boundary'>

interface QuickCreateProps {
  sourceNode: Node
  allNodes: Node[]
  diagramType: DiagramType
  onCreate: (
    targetType: ConnectableElementKind,
    relationshipType: UmlRelationshipType,
    targetTopLeft: { x: number; y: number }
  ) => void
}

function getNaturalNextTarget(
  sourceType: string | undefined,
  diagramType: DiagramType
): { targetType: ConnectableElementKind; relationshipType: UmlRelationshipType } {
  switch (sourceType) {
    case 'actor':
      return { targetType: 'useCase', relationshipType: 'association' }
    case 'useCase':
      return { targetType: 'useCase', relationshipType: 'include' }
    case 'erEntity':
      return { targetType: 'erEntity', relationshipType: 'er' }
    case 'umlClass':
      return { targetType: 'umlClass', relationshipType: 'association' }
    case 'dfdExternalEntity':
    case 'dfdDataStore':
    case 'dfdProcess':
      return { targetType: 'dfdProcess', relationshipType: 'data_flow' }
    default:
      if (diagramType === 'er') {
        return { targetType: 'erEntity', relationshipType: 'association' }
      }
      if (diagramType === 'class') {
        return { targetType: 'umlClass', relationshipType: 'association' }
      }
      if (diagramType === 'dfd') {
        return { targetType: 'dfdProcess', relationshipType: 'data_flow' }
      }
      return { targetType: 'useCase', relationshipType: 'association' }
  }
}

export const QuickCreate: React.FC<QuickCreateProps> = ({
  sourceNode,
  allNodes,
  diagramType,
  onCreate,
}) => {
  const [hoverDir, setHoverDir] = useState<Direction | null>(null)

  const { w: sw, h: sh } = getNodeDimensions(sourceNode)
  const sx = sourceNode.position.x
  const sy = sourceNode.position.y
  const scx = sx + sw / 2
  const scy = sy + sh / 2

  const { targetType, relationshipType } = getNaturalNextTarget(
    sourceNode.type,
    diagramType
  )
  const { w: tw, h: th } = getDefaultNodeBox(targetType)
  const gap = 100

  const ghostData = useMemo(
    () =>
      buildInitialNodeData(targetType, diagramType, allNodes, {
        autoFocusEdit: false,
      }),
    [targetType, diagramType, allNodes]
  )

  const getGhostRect = (dir: Direction) => {
    let base: { x: number; y: number; w: number; h: number }
    switch (dir) {
      case 'right':
        base = { x: sx + sw + gap, y: scy - th / 2, w: tw, h: th }
        break
      case 'left':
        base = { x: sx - gap - tw, y: scy - th / 2, w: tw, h: th }
        break
      case 'bottom':
        base = { x: scx - tw / 2, y: sy + sh + gap, w: tw, h: th }
        break
      case 'top':
        base = { x: scx - tw / 2, y: sy - gap - th, w: tw, h: th }
        break
    }

    if (targetType !== 'useCase') return base

    const boundaries = allNodes.filter((n) => n.type === 'boundary')
    if (boundaries.length === 0) return base

    // 1. Prefer the boundary that already contains sourceNode; otherwise pick the closest boundary
    const containing = boundaries.find((b) => {
      const { w: bw, h: bh } = getNodeDimensions(b)
      return (
        scx >= b.position.x &&
        scx <= b.position.x + bw &&
        scy >= b.position.y &&
        scy <= b.position.y + bh
      )
    })

    const targetBoundary =
      containing ||
      boundaries.reduce((best, b) => {
        const { w: bw, h: bh } = getNodeDimensions(b)
        const clampX = Math.max(b.position.x, Math.min(scx, b.position.x + bw))
        const clampY = Math.max(b.position.y, Math.min(scy, b.position.y + bh))
        const dist = Math.hypot(scx - clampX, scy - clampY)

        const { w: bestW, h: bestH } = getNodeDimensions(best)
        const bClampX = Math.max(best.position.x, Math.min(scx, best.position.x + bestW))
        const bClampY = Math.max(best.position.y, Math.min(scy, best.position.y + bestH))
        const bestDist = Math.hypot(scx - bClampX, scy - bClampY)

        return dist < bestDist ? b : best
      }, boundaries[0])

    const { w: bw, h: bh } = getNodeDimensions(targetBoundary)
    const minX = targetBoundary.position.x + 24
    const maxX = Math.max(minX, targetBoundary.position.x + bw - tw - 24)
    const minY = targetBoundary.position.y + 44
    const maxY = Math.max(minY, targetBoundary.position.y + bh - th - 20)

    let candX = Math.max(minX, Math.min(base.x, maxX))
    let candY = Math.max(minY, Math.min(base.y, maxY))

    // Nudge vertically if overlapping an existing node inside the boundary
    const insideNodes = allNodes.filter((n) => n.type !== 'boundary')
    for (let attempt = 0; attempt < 8; attempt++) {
      const overlaps = insideNodes.some((n) => {
        const { w: nw, h: nh } = getNodeDimensions(n)
        return (
          Math.abs(n.position.x - candX) < Math.min(nw, tw) * 0.75 &&
          Math.abs(n.position.y - candY) < Math.min(nh, th) * 0.75
        )
      })
      if (!overlaps) break
      const nextY = candY + th + 20
      if (nextY <= maxY) {
        candY = nextY
      } else {
        candY = minY
        candX = Math.min(maxX, candX + tw + 24)
      }
    }

    return { x: Math.round(candX), y: Math.round(candY), w: tw, h: th }
  }

  const getLinePoints = (
    dir: Direction,
    ghost: { x: number; y: number; w: number; h: number }
  ) => {
    switch (dir) {
      case 'right':
        return { x1: sx + sw, y1: scy, x2: ghost.x, y2: ghost.y + ghost.h / 2 }
      case 'left':
        return {
          x1: sx,
          y1: scy,
          x2: ghost.x + ghost.w,
          y2: ghost.y + ghost.h / 2,
        }
      case 'bottom':
        return { x1: scx, y1: sy + sh, x2: ghost.x + ghost.w / 2, y2: ghost.y }
      case 'top':
        return { x1: scx, y1: sy, x2: ghost.x + ghost.w / 2, y2: ghost.y + ghost.h }
    }
  }

  const buttonOffset = 22
  const buttons: Array<{
    dir: Direction
    x: number
    y: number
    icon: React.ReactNode
  }> = [
    { dir: 'top', x: scx, y: sy - buttonOffset, icon: <ArrowUp className="w-3 h-3" /> },
    { dir: 'right', x: sx + sw + buttonOffset, y: scy, icon: <ArrowRight className="w-3 h-3" /> },
    { dir: 'bottom', x: scx, y: sy + sh + buttonOffset, icon: <ArrowDown className="w-3 h-3" /> },
    { dir: 'left', x: sx - buttonOffset, y: scy, icon: <ArrowLeft className="w-3 h-3" /> },
  ]

  const ghost = hoverDir ? getGhostRect(hoverDir) : null
  const line = hoverDir && ghost ? getLinePoints(hoverDir, ghost) : null
  const GhostNodeComponent = UML_NODE_TYPES[targetType] as
    | React.ComponentType<Record<string, unknown>>
    | undefined

  return (
    <ViewportPortal>
      {/* Ghost preview + connector line on hover */}
      {ghost && line && GhostNodeComponent && (
        <>
          <svg
            style={{
              overflow: 'visible',
              position: 'absolute',
              top: 0,
              left: 0,
              width: 1,
              height: 1,
              pointerEvents: 'none',
              zIndex: 5,
            }}
          >
            <defs>
              <marker
                id="quick-create-ghost-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 1 1 L 9 5 L 1 9 z" fill="#9ca3af" />
              </marker>
            </defs>
            <line
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke="#9ca3af"
              strokeWidth={1.5}
              strokeDasharray="4 3"
              markerEnd="url(#quick-create-ghost-arrow)"
            />
          </svg>
          <div
            style={{
              position: 'absolute',
              left: ghost.x,
              top: ghost.y,
              width: ghost.w,
              height: ghost.h,
              pointerEvents: 'none',
              zIndex: 4,
              opacity: 0.52,
              filter: 'saturate(0.75)',
            }}
          >
            <GhostNodeComponent
              id="__quick-create-ghost__"
              type={targetType}
              data={ghostData as unknown as Record<string, unknown>}
              selected={false}
              isConnectable={false}
              zIndex={4}
              positionAbsoluteX={ghost.x}
              positionAbsoluteY={ghost.y}
              dragging={false}
              draggable={false}
              selectable={false}
              deletable={false}
            />
          </div>
        </>
      )}

      {/* 4 directional quick-create handles */}
      {buttons.map((b) => {
        const isHovered = hoverDir === b.dir
        return (
          <button
            key={b.dir}
            type="button"
            onMouseEnter={() => setHoverDir(b.dir)}
            onMouseLeave={() => setHoverDir((prev) => (prev === b.dir ? null : prev))}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              const targetRect = getGhostRect(b.dir)
              setHoverDir(null)
              onCreate(targetType, relationshipType, {
                x: targetRect.x,
                y: targetRect.y,
              })
            }}
            title="Click to create & connect next element"
            style={{
              position: 'absolute',
              left: b.x,
              top: b.y,
              transform: 'translate(-50%, -50%)',
              zIndex: 100,
              pointerEvents: 'all',
            }}
            className={`pointer-events-auto flex items-center justify-center rounded-full transition-all duration-150 cursor-pointer ${
              isHovered
                ? 'w-5 h-5 bg-blue-600 text-white shadow-md scale-110'
                : 'w-3 h-3 bg-blue-500/90 text-transparent border border-white dark:border-neutral-900 shadow-xs hover:scale-125'
            }`}
          >
            {isHovered && b.icon}
          </button>
        )
      })}
    </ViewportPortal>
  )
}
