import React, { useState } from 'react'
import { ViewportPortal, type Node } from '@xyflow/react'
import { ArrowUp, ArrowRight, ArrowDown, ArrowLeft } from 'lucide-react'
import type { DiagramType } from '../../lib/diagramStorage'
import type { UmlRelationshipType } from '../../types/game'
import type { StudioElementKind } from './StudioBottomDock'
import { getNodeDimensions } from './canvasHelpers'
import { getDefaultNodeBox } from './nodeFactory'

type Direction = 'top' | 'right' | 'bottom' | 'left'
type ConnectableElementKind = Exclude<StudioElementKind, 'boundary'>

interface QuickCreateProps {
  sourceNode: Node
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

  const getGhostRect = (dir: Direction) => {
    switch (dir) {
      case 'right':
        return { x: sx + sw + gap, y: scy - th / 2, w: tw, h: th }
      case 'left':
        return { x: sx - gap - tw, y: scy - th / 2, w: tw, h: th }
      case 'bottom':
        return { x: scx - tw / 2, y: sy + sh + gap, w: tw, h: th }
      case 'top':
        return { x: scx - tw / 2, y: sy - gap - th, w: tw, h: th }
    }
  }

  const getLinePoints = (
    dir: Direction,
    ghost: { x: number; y: number; w: number; h: number }
  ) => {
    switch (dir) {
      case 'right':
        return { x1: sx + sw, y1: scy, x2: ghost.x, y2: ghost.y + ghost.h / 2 }
      case 'left':
        return { x1: sx, y1: scy, x2: ghost.x + ghost.w, y2: ghost.y + ghost.h / 2 }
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

  const renderGhostNode = (
    rect: { x: number; y: number; w: number; h: number }
  ) => {
    const baseStyle: React.CSSProperties = {
      position: 'absolute',
      left: rect.x,
      top: rect.y,
      width: rect.w,
      height: rect.h,
      pointerEvents: 'none',
      zIndex: 4,
    }

    if (targetType === 'useCase') {
      return (
        <div
          style={baseStyle}
          className="rounded-full border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-primary)]/60 flex items-center justify-center px-3 opacity-75"
        >
          <span className="text-[11px] font-medium text-[var(--text-tertiary)] truncate">
            New Use Case
          </span>
        </div>
      )
    }

    if (targetType === 'erEntity') {
      return (
        <div
          style={baseStyle}
          className="rounded-[6px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-primary)]/65 overflow-hidden flex flex-col opacity-75"
        >
          <div className="px-2.5 py-1.5 border-b border-dashed border-[var(--border-subtle)] bg-[var(--bg-secondary)]/70 text-[11px] font-semibold text-[var(--text-tertiary)]">
            NewEntity
          </div>
          <div className="p-2 space-y-1.5 flex-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-tertiary)]">
              <span>PK id</span>
              <span>uuid</span>
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-tertiary)]">
              <span>name</span>
              <span>varchar</span>
            </div>
          </div>
        </div>
      )
    }

    if (targetType === 'umlClass') {
      return (
        <div
          style={baseStyle}
          className="rounded-[6px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-primary)]/65 overflow-hidden flex flex-col opacity-75"
        >
          <div className="px-2.5 py-1.5 border-b border-dashed border-[var(--border-subtle)] bg-[var(--bg-secondary)]/70 text-center text-[11px] font-semibold text-[var(--text-tertiary)]">
            NewClass
          </div>
          <div className="px-2.5 py-1.5 border-b border-dashed border-[var(--border-subtle)] text-[10px] font-mono text-[var(--text-tertiary)]">
            - id: string
          </div>
          <div className="px-2.5 py-1.5 text-[10px] font-mono text-[var(--text-tertiary)]">
            + getName(): string
          </div>
        </div>
      )
    }

    if (targetType === 'dfdProcess') {
      return (
        <div
          style={baseStyle}
          className="rounded-xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-primary)]/65 overflow-hidden flex flex-col opacity-75"
        >
          <div className="px-2 py-1 border-b border-dashed border-[var(--border-subtle)] bg-[var(--bg-secondary)]/70 text-[9px] font-mono font-semibold text-[var(--text-tertiary)] text-center">
            Process
          </div>
          <div className="flex-1 flex items-center justify-center text-[11px] font-medium text-[var(--text-tertiary)]">
            New Process
          </div>
        </div>
      )
    }

    if (targetType === 'dfdDataStore') {
      return (
        <div
          style={baseStyle}
          className="border-y-2 border-l-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-primary)]/65 flex items-stretch opacity-75"
        >
          <div className="w-8 border-r border-dashed border-[var(--border-subtle)] bg-[var(--bg-secondary)]/70 flex items-center justify-center text-[10px] font-mono text-[var(--text-tertiary)]">
            D
          </div>
          <div className="flex-1 flex items-center px-2.5 text-[11px] font-medium text-[var(--text-tertiary)]">
            Data Store
          </div>
        </div>
      )
    }

    return (
      <div
        style={baseStyle}
        className="rounded-lg border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-primary)]/60 flex items-center justify-center px-2 opacity-75"
      >
        <span className="text-[11px] font-medium text-[var(--text-tertiary)] truncate">
          {targetType === 'actor' ? 'Actor' : 'Element'}
        </span>
      </div>
    )
  }

  return (
    <ViewportPortal>
      {/* Ghost preview + connector line on hover */}
      {ghost && line && (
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
              markerEnd="url(#quick-create-ghost-arrow)"
            />
          </svg>
          {renderGhostNode(ghost)}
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

