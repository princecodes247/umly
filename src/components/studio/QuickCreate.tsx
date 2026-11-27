import React, { useEffect, useMemo, useState } from 'react'
import { ViewportPortal, type Node } from '@xyflow/react'
import { ArrowUp, ArrowRight, ArrowDown, ArrowLeft } from 'lucide-react'
import type { DiagramType } from '../../lib/diagramStorage'
import type { UmlRelationshipType } from '../../types/game'
import { inferRelationshipType, validateUmlConnection } from '../../lib/umlValidation'
import type { StudioElementKind } from './StudioBottomDock'
import { getNodeDimensions } from './canvasHelpers'
import { buildInitialNodeData, getDefaultNodeBox } from './nodeFactory'
import { UML_NODE_TYPES } from '../canvas/nodeRegistry'

type Direction = 'top' | 'right' | 'bottom' | 'left'
type ConnectableElementKind = Exclude<StudioElementKind, 'boundary'>

interface QuickTargetOption {
  targetType: ConnectableElementKind
  relationshipType: UmlRelationshipType
  label: string
}

interface BoundaryResizePatch {
  id: string
  width: number
  height: number
}

interface QuickCreateProps {
  sourceNode: Node
  allNodes: Node[]
  diagramType: DiagramType
  onCreate: (
    targetType: ConnectableElementKind,
    relationshipType: UmlRelationshipType,
    targetTopLeft: { x: number; y: number },
    boundaryResize?: BoundaryResizePatch
  ) => void
  onConnectExisting: (
    targetNodeId: string,
    relationshipType: UmlRelationshipType
  ) => void
}

const REL_LABELS: Record<UmlRelationshipType, string> = {
  association: 'Association',
  include: '«include»',
  extend: '«extend»',
  generalization: 'Generalization',
  realization: 'Realization',
  composition: 'Composition',
  aggregation: 'Aggregation',
  dependency: 'Dependency',
  er: 'ER Link',
  data_flow: 'Data Flow',
}

function getTargetOptionsForDirection(
  sourceType: string | undefined,
  diagramType: DiagramType,
  dir: Direction
): QuickTargetOption[] {
  if (sourceType === 'actor') {
    return [
      { targetType: 'useCase', relationshipType: 'association', label: 'Use Case' },
      { targetType: 'actor', relationshipType: 'generalization', label: 'Actor · Generalization' },
    ]
  }
  if (sourceType === 'useCase') {
    const defaultRel: UmlRelationshipType =
      dir === 'top' ? 'extend' : dir === 'left' ? 'generalization' : 'include'
    const ordered: UmlRelationshipType[] = [
      defaultRel,
      ...(['include', 'extend', 'generalization'] as UmlRelationshipType[]).filter(
        (r) => r !== defaultRel
      ),
    ]
    return ordered.map((rel) => ({
      targetType: 'useCase',
      relationshipType: rel,
      label: `Use Case · ${REL_LABELS[rel]}`,
    }))
  }
  if (sourceType === 'erEntity') {
    return [{ targetType: 'erEntity', relationshipType: 'er', label: 'Entity' }]
  }
  if (sourceType === 'umlClass') {
    const defaultRel: UmlRelationshipType =
      dir === 'top'
        ? 'generalization'
        : dir === 'bottom'
          ? 'composition'
          : 'association'
    const allRels: UmlRelationshipType[] = [
      'association',
      'composition',
      'aggregation',
      'generalization',
      'realization',
      'dependency',
    ]
    const ordered = [defaultRel, ...allRels.filter((r) => r !== defaultRel)]
    return ordered.map((rel) => ({
      targetType: 'umlClass',
      relationshipType: rel,
      label: `Class · ${REL_LABELS[rel]}`,
    }))
  }
  if (sourceType === 'dfdProcess') {
    const defaultKind: ConnectableElementKind =
      dir === 'bottom'
        ? 'dfdDataStore'
        : dir === 'left'
          ? 'dfdExternalEntity'
          : 'dfdProcess'
    const allKinds: Array<{ kind: ConnectableElementKind; label: string }> = [
      { kind: 'dfdProcess', label: 'Process' },
      { kind: 'dfdDataStore', label: 'Data Store' },
      { kind: 'dfdExternalEntity', label: 'External Entity' },
    ]
    const ordered = [
      ...allKinds.filter((k) => k.kind === defaultKind),
      ...allKinds.filter((k) => k.kind !== defaultKind),
    ]
    return ordered.map((k) => ({
      targetType: k.kind,
      relationshipType: 'data_flow',
      label: k.label,
    }))
  }
  if (sourceType === 'dfdExternalEntity' || sourceType === 'dfdDataStore') {
    return [{ targetType: 'dfdProcess', relationshipType: 'data_flow', label: 'Process' }]
  }

  if (diagramType === 'er') {
    return [{ targetType: 'erEntity', relationshipType: 'association', label: 'Entity' }]
  }
  if (diagramType === 'class') {
    return [{ targetType: 'umlClass', relationshipType: 'association', label: 'Class' }]
  }
  if (diagramType === 'dfd') {
    return [{ targetType: 'dfdProcess', relationshipType: 'data_flow', label: 'Process' }]
  }
  return [{ targetType: 'useCase', relationshipType: 'association', label: 'Use Case' }]
}

export const QuickCreate: React.FC<QuickCreateProps> = ({
  sourceNode,
  allNodes,
  diagramType,
  onCreate,
  onConnectExisting,
}) => {
  const [hoverDir, setHoverDir] = useState<Direction | null>(null)
  const [cycleIndex, setCycleIndex] = useState(0)

  const { w: sw, h: sh } = getNodeDimensions(sourceNode)
  const sx = sourceNode.position.x
  const sy = sourceNode.position.y
  const scx = sx + sw / 2
  const scy = sy + sh / 2
  const gap = 100

  const options = useMemo(
    () =>
      hoverDir
        ? getTargetOptionsForDirection(sourceNode.type, diagramType, hoverDir)
        : [],
    [hoverDir, sourceNode.type, diagramType]
  )

  const activeOption =
    options.length > 0 ? options[cycleIndex % options.length] : null

  // Reset cycle index when switching direction
  useEffect(() => {
    setCycleIndex(0)
  }, [hoverDir])

  // Press Tab while hovering a handle to cycle target/relationship type
  useEffect(() => {
    if (!hoverDir || options.length <= 1) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        e.preventDefault()
        e.stopPropagation()
        setCycleIndex((i) => (i + 1) % options.length)
      }
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [hoverDir, options.length])

  const computePlacement = (
    dir: Direction,
    opt: QuickTargetOption
  ): {
    rect: { x: number; y: number; w: number; h: number }
    snapTarget: Node | null
    snapRelType: UmlRelationshipType
    boundaryResize?: BoundaryResizePatch
  } => {
    const { w: tw, h: th } = getDefaultNodeBox(opt.targetType)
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

    const bcx = base.x + tw / 2
    const bcy = base.y + th / 2

    // 1. Snap-to-existing: check if a connectable node already occupies this directional slot
    const connectableNodes = allNodes.filter(
      (n) => n.id !== sourceNode.id && n.type !== 'boundary'
    )
    const snapCandidate = connectableNodes.find((n) => {
      const { w: nw, h: nh } = getNodeDimensions(n)
      const ncx = n.position.x + nw / 2
      const ncy = n.position.y + nh / 2
      const hitX = Math.abs(ncx - bcx) < (nw + tw) * 0.45
      const hitY = Math.abs(ncy - bcy) < (nh + th) * 0.45
      if (!hitX || !hitY) return false
      const rel =
        inferRelationshipType(sourceNode.type, n.type) || opt.relationshipType
      return validateUmlConnection(sourceNode, n, rel).valid
    })

    if (snapCandidate) {
      const { w: nw, h: nh } = getNodeDimensions(snapCandidate)
      const rel =
        inferRelationshipType(sourceNode.type, snapCandidate.type) ||
        opt.relationshipType
      return {
        rect: {
          x: snapCandidate.position.x,
          y: snapCandidate.position.y,
          w: nw,
          h: nh,
        },
        snapTarget: snapCandidate,
        snapRelType: rel,
      }
    }

    // 2. Smart Boundary placement & auto-expand for Use Cases
    if (opt.targetType === 'useCase') {
      const boundaries = allNodes.filter((n) => n.type === 'boundary')
      if (boundaries.length > 0) {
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
            const cx = Math.max(b.position.x, Math.min(scx, b.position.x + bw))
            const cy = Math.max(b.position.y, Math.min(scy, b.position.y + bh))
            const dist = Math.hypot(scx - cx, scy - cy)

            const { w: bestW, h: bestH } = getNodeDimensions(best)
            const bx = Math.max(
              best.position.x,
              Math.min(scx, best.position.x + bestW)
            )
            const by = Math.max(
              best.position.y,
              Math.min(scy, best.position.y + bestH)
            )
            return dist < Math.hypot(scx - bx, scy - by) ? b : best
          }, boundaries[0])

        const { w: bw, h: bh } = getNodeDimensions(targetBoundary)
        const minX = targetBoundary.position.x + 24
        const maxX = Math.max(minX, targetBoundary.position.x + bw - tw - 24)
        const minY = targetBoundary.position.y + 44
        const maxY = Math.max(minY, targetBoundary.position.y + bh - th - 20)

        let candX = Math.max(minX, Math.min(base.x, maxX))
        let candY = Math.max(minY, Math.min(base.y, maxY))
        let foundFree = false

        for (let attempt = 0; attempt < 8; attempt++) {
          const overlaps = connectableNodes.some((n) => {
            const { w: nw, h: nh } = getNodeDimensions(n)
            return (
              Math.abs(n.position.x - candX) < Math.min(nw, tw) * 0.8 &&
              Math.abs(n.position.y - candY) < Math.min(nh, th) * 0.8
            )
          })
          if (!overlaps) {
            foundFree = true
            break
          }
          const nextY = candY + th + 20
          if (nextY <= maxY) {
            candY = nextY
          } else {
            candY = minY
            const nextX = candX + tw + 24
            if (nextX <= maxX) {
              candX = nextX
            } else {
              break
            }
          }
        }

        // Auto-grow boundary height if full
        let boundaryResize: BoundaryResizePatch | undefined
        if (!foundFree) {
          candX = Math.max(minX, Math.min(base.x, maxX))
          candY = targetBoundary.position.y + bh + 12
          boundaryResize = {
            id: targetBoundary.id,
            width: bw,
            height: bh + th + 36,
          }
        }

        return {
          rect: { x: Math.round(candX), y: Math.round(candY), w: tw, h: th },
          snapTarget: null,
          snapRelType: opt.relationshipType,
          boundaryResize,
        }
      }
    }

    // 3. Global overlap avoidance for ER / Class / DFD / unbounded Use Cases
    let candX = base.x
    let candY = base.y
    const stepX = dir === 'left' ? -(tw + 28) : tw + 28
    const stepY = dir === 'top' ? -(th + 24) : th + 24
    for (let attempt = 0; attempt < 6; attempt++) {
      const overlaps = connectableNodes.some((n) => {
        const { w: nw, h: nh } = getNodeDimensions(n)
        return (
          Math.abs(n.position.x - candX) < Math.min(nw, tw) * 0.75 &&
          Math.abs(n.position.y - candY) < Math.min(nh, th) * 0.75
        )
      })
      if (!overlaps) break
      if (dir === 'left' || dir === 'right') {
        candY += th + 24
      } else {
        candX += stepX * 0.5
        candY += stepY * 0.5
      }
    }

    return {
      rect: { x: Math.round(candX), y: Math.round(candY), w: tw, h: th },
      snapTarget: null,
      snapRelType: opt.relationshipType,
    }
  }

  const getLinePoints = (
    dir: Direction,
    rect: { x: number; y: number; w: number; h: number }
  ) => {
    switch (dir) {
      case 'right':
        return { x1: sx + sw, y1: scy, x2: rect.x, y2: rect.y + rect.h / 2 }
      case 'left':
        return {
          x1: sx,
          y1: scy,
          x2: rect.x + rect.w,
          y2: rect.y + rect.h / 2,
        }
      case 'bottom':
        return { x1: scx, y1: sy + sh, x2: rect.x + rect.w / 2, y2: rect.y }
      case 'top':
        return { x1: scx, y1: sy, x2: rect.x + rect.w / 2, y2: rect.y + rect.h }
    }
  }

  const placement =
    hoverDir && activeOption ? computePlacement(hoverDir, activeOption) : null
  const line =
    hoverDir && placement ? getLinePoints(hoverDir, placement.rect) : null

  const ghostData = useMemo(
    () =>
      activeOption
        ? buildInitialNodeData(activeOption.targetType, diagramType, allNodes, {
            autoFocusEdit: false,
          })
        : null,
    [activeOption, diagramType, allNodes]
  )

  const GhostNodeComponent = activeOption
    ? (UML_NODE_TYPES[activeOption.targetType] as
        | React.ComponentType<Record<string, unknown>>
        | undefined)
    : undefined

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

  const ghost = hoverDir && placement ? placement : null
  const effectiveRelType = ghost
    ? ghost.snapTarget
      ? ghost.snapRelType
      : activeOption?.relationshipType
    : undefined

  const getArrowStyle = (relType?: UmlRelationshipType) => {
    const stroke = ghost?.snapTarget ? '#2563eb' : '#64748b'
    const isDashed =
      relType === 'realization' ||
      relType === 'dependency' ||
      relType === 'include' ||
      relType === 'extend'
    let markerStart: string | undefined
    let markerEnd: string | undefined

    switch (relType) {
      case 'generalization':
      case 'realization':
        markerEnd = 'url(#qc-hollow-triangle)'
        break
      case 'composition':
        markerStart = 'url(#qc-filled-diamond)'
        break
      case 'aggregation':
        markerStart = 'url(#qc-hollow-diamond)'
        break
      case 'dependency':
      case 'include':
      case 'extend':
        markerEnd = 'url(#qc-open-arrow)'
        break
      case 'data_flow':
        markerEnd = 'url(#qc-filled-arrow)'
        break
      case 'er':
        markerEnd = 'url(#qc-crows-foot)'
        break
      case 'association':
      default:
        break
    }

    return {
      stroke,
      strokeDasharray: isDashed ? '5 4' : undefined,
      markerStart,
      markerEnd,
    }
  }

  const arrowStyle = getArrowStyle(effectiveRelType)

  return (
    <ViewportPortal>
      {/* Ghost preview OR snap-to-existing highlight */}
      {placement && line && activeOption && (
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
                id="qc-filled-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 1 1 L 9 5 L 1 9 z" fill={arrowStyle.stroke} />
              </marker>
              <marker
                id="qc-open-arrow"
                viewBox="0 0 12 12"
                refX="10"
                refY="6"
                markerWidth="8"
                markerHeight="8"
                orient="auto-start-reverse"
              >
                <path
                  d="M 2 2 L 10 6 L 2 10"
                  fill="none"
                  stroke={arrowStyle.stroke}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="qc-hollow-triangle"
                viewBox="0 0 14 14"
                refX="12"
                refY="7"
                markerWidth="10"
                markerHeight="10"
                orient="auto-start-reverse"
              >
                <polygon
                  points="2,2 12,7 2,12"
                  fill="var(--bg-primary, #ffffff)"
                  stroke={arrowStyle.stroke}
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="qc-filled-diamond"
                viewBox="0 0 16 12"
                refX="2"
                refY="6"
                markerWidth="12"
                markerHeight="9"
                orient="auto-start-reverse"
              >
                <polygon
                  points="2,6 8,2 14,6 8,10"
                  fill={arrowStyle.stroke}
                  stroke={arrowStyle.stroke}
                  strokeWidth="1.2"
                />
              </marker>
              <marker
                id="qc-hollow-diamond"
                viewBox="0 0 16 12"
                refX="2"
                refY="6"
                markerWidth="12"
                markerHeight="9"
                orient="auto-start-reverse"
              >
                <polygon
                  points="2,6 8,2 14,6 8,10"
                  fill="var(--bg-primary, #ffffff)"
                  stroke={arrowStyle.stroke}
                  strokeWidth="1.4"
                />
              </marker>
              <marker
                id="qc-crows-foot"
                viewBox="0 0 14 14"
                refX="12"
                refY="7"
                markerWidth="10"
                markerHeight="10"
                orient="auto-start-reverse"
              >
                <path
                  d="M 2 7 L 12 2 M 2 7 L 12 7 M 2 7 L 12 12"
                  fill="none"
                  stroke={arrowStyle.stroke}
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </marker>
            </defs>
            <line
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke={arrowStyle.stroke}
              strokeWidth={1.75}
              strokeDasharray={arrowStyle.strokeDasharray}
              markerStart={arrowStyle.markerStart}
              markerEnd={arrowStyle.markerEnd}
            />
          </svg>

          {placement.snapTarget ? (
            <div
              style={{
                position: 'absolute',
                left: placement.rect.x - 4,
                top: placement.rect.y - 4,
                width: placement.rect.w + 8,
                height: placement.rect.h + 8,
                pointerEvents: 'none',
                zIndex: 45,
              }}
              className="rounded-xl border-2 border-dashed border-blue-500 bg-blue-500/10"
            />
          ) : (
            GhostNodeComponent &&
            ghostData && (
              <div
                style={{
                  position: 'absolute',
                  left: placement.rect.x,
                  top: placement.rect.y,
                  width: placement.rect.w,
                  height: placement.rect.h,
                  pointerEvents: 'none',
                  zIndex: 4,
                  opacity: 0.52,
                  filter: 'saturate(0.75)',
                }}
              >
                <GhostNodeComponent
                  id="__quick-create-ghost__"
                  type={activeOption.targetType}
                  data={ghostData as unknown as Record<string, unknown>}
                  selected={false}
                  isConnectable={false}
                  zIndex={4}
                  positionAbsoluteX={placement.rect.x}
                  positionAbsoluteY={placement.rect.y}
                  dragging={false}
                  draggable={false}
                  selectable={false}
                  deletable={false}
                />
              </div>
            )
          )}

          {/* Micro label + Tab hint */}
          <div
            style={{
              position: 'absolute',
              left: placement.rect.x + placement.rect.w / 2,
              top: placement.rect.y + placement.rect.h + 8,
              transform: 'translateX(-50%)',
              pointerEvents: 'none',
              zIndex: 50,
            }}
            className="px-2 py-0.5 rounded-full bg-[var(--bg-primary)]/95 border border-[var(--border-subtle)] shadow-xs text-[10px] font-medium text-[var(--text-secondary)] whitespace-nowrap"
          >
            {placement.snapTarget
              ? `Connect · ${REL_LABELS[placement.snapRelType]}`
              : activeOption.label}
            {!placement.snapTarget && options.length > 1 && (
              <span className="ml-1.5 text-[var(--text-tertiary)]">
                [Tab]
              </span>
            )}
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
              const opt = getTargetOptionsForDirection(
                sourceNode.type,
                diagramType,
                b.dir
              )[cycleIndex % Math.max(1, options.length)]
              const res = computePlacement(b.dir, opt)
              setHoverDir(null)
              if (res.snapTarget) {
                onConnectExisting(res.snapTarget.id, res.snapRelType)
              } else {
                onCreate(
                  opt.targetType,
                  opt.relationshipType,
                  { x: res.rect.x, y: res.rect.y },
                  res.boundaryResize
                )
              }
            }}
            title="Click to create or connect (Tab to cycle type)"
            style={{
              position: 'absolute',
              left: b.x,
              top: b.y,
              transform: 'translate(-50%, -50%)',
              zIndex: 100,
              pointerEvents: 'all',
            }}
            className={`pointer-events-auto flex items-center justify-center rounded-full transition-[width,height,background-color,transform] duration-150 cursor-pointer ${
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
