import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, KeyRound, Plus, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import type { ErAttribute, UmlNodeData } from '../../../types/game'
import {
  CanvasContextMenu,
  ContextMenuItem,
  ContextMenuDivider,
} from '../CanvasContextMenu'

interface ErInspectorSectionProps {
  nodeId: string
  nodeData: UmlNodeData
  onUpdateNodeData: (nodeId: string, dataPatch: Partial<UmlNodeData>) => void
}

export const ErInspectorSection: React.FC<ErInspectorSectionProps> = ({
  nodeId,
  nodeData,
  onUpdateNodeData,
}) => {
  const attrs: ErAttribute[] = Array.isArray(nodeData.attributes)
    ? nodeData.attributes
    : []

  const [attrMenu, setAttrMenu] = useState<{
    id: string
    x: number
    y: number
  } | null>(null)

  const updateAttrs = (next: ErAttribute[]) => {
    onUpdateNodeData(nodeId, { attributes: next })
  }

  const duplicateAttrAt = (idx: number) => {
    const attr = attrs[idx]
    if (!attr) return
    const existingNames = new Set(attrs.map((a) => a.name))
    let copyName = `${attr.name}_copy`
    let suffix = 2
    while (existingNames.has(copyName)) {
      copyName = `${attr.name}_copy_${suffix++}`
    }
    const next = [...attrs]
    next.splice(idx + 1, 0, {
      ...attr,
      id: `attr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: copyName,
    })
    updateAttrs(next)
  }

  const moveAttr = (idx: number, delta: -1 | 1) => {
    const targetIdx = idx + delta
    if (targetIdx < 0 || targetIdx >= attrs.length) return
    const next = [...attrs]
    const [moved] = next.splice(idx, 1)
    next.splice(targetIdx, 0, moved)
    updateAttrs(next)
  }

  return (
    <div className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
          Weak Entity
        </span>
        <button
          type="button"
          onClick={() =>
            onUpdateNodeData(nodeId, {
              isWeakEntity: !nodeData.isWeakEntity,
            })
          }
          className={`px-2 py-0.5 rounded-[4px] text-[10px] font-mono transition-colors cursor-pointer ${
            nodeData.isWeakEntity
              ? 'bg-[var(--selection-bg)] text-[var(--primary-btn)] font-semibold border border-[var(--primary-btn)]'
              : 'border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--hover-bg)]'
          }`}
        >
          {nodeData.isWeakEntity ? 'Weak' : 'Strong'}
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-medium text-[var(--text-secondary)]">
            Attributes / Columns ({attrs.length})
          </label>
          <button
            type="button"
            onClick={() =>
              updateAttrs([
                ...attrs,
                {
                  id: `attr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  name: `col_${attrs.length + 1}`,
                  dataType: 'varchar',
                },
              ])
            }
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] text-[10px] font-medium text-[var(--primary-btn)] hover:bg-[var(--selection-bg)] transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Add</span>
          </button>
        </div>

        <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-0.5">
          {attrs.map((attr, idx) => (
            <div
              key={attr.id}
              onContextMenu={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setAttrMenu({ id: attr.id, x: e.clientX, y: e.clientY })
              }}
              className="p-1.5 rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 space-y-1.5"
            >
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={attr.name}
                  onChange={(e) => {
                    const next = [...attrs]
                    next[idx] = { ...attr, name: e.target.value }
                    updateAttrs(next)
                  }}
                  placeholder="column_name"
                  className="flex-1 min-w-0 px-1.5 py-1 rounded-[4px] border border-[var(--border-default)] bg-[var(--bg-primary)] text-[11px] font-mono text-[var(--text-primary)] outline-none focus:border-[var(--primary-btn)]"
                />
                <input
                  type="text"
                  value={attr.dataType}
                  onChange={(e) => {
                    const next = [...attrs]
                    next[idx] = { ...attr, dataType: e.target.value }
                    updateAttrs(next)
                  }}
                  placeholder="type"
                  className="w-20 shrink-0 px-1.5 py-1 rounded-[4px] border border-[var(--border-default)] bg-[var(--bg-primary)] text-[11px] font-mono text-[var(--text-secondary)] outline-none focus:border-[var(--primary-btn)]"
                />
                <button
                  type="button"
                  onClick={() => duplicateAttrAt(idx)}
                  title="Duplicate attribute"
                  className="p-1 rounded-[4px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateAttrs(attrs.filter((a) => a.id !== attr.id))
                  }
                  title="Remove attribute"
                  className="p-1 rounded-[4px] text-[var(--text-tertiary)] hover:text-[var(--notion-red-text)] hover:bg-[var(--notion-red-bg)] transition-colors cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const next = [...attrs]
                    next[idx] = {
                      ...attr,
                      isPrimaryKey: !attr.isPrimaryKey,
                    }
                    updateAttrs(next)
                  }}
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[3px] text-[9px] font-mono font-semibold transition-colors cursor-pointer ${
                    attr.isPrimaryKey
                      ? 'bg-[var(--notion-yellow-bg)] text-[var(--notion-yellow-text)]'
                      : 'bg-[var(--bg-primary)] text-[var(--text-tertiary)] border border-[var(--border-subtle)]'
                  }`}
                >
                  <KeyRound className="w-2.5 h-2.5" />
                  PK
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = [...attrs]
                    next[idx] = {
                      ...attr,
                      isForeignKey: !attr.isForeignKey,
                    }
                    updateAttrs(next)
                  }}
                  className={`px-1.5 py-0.5 rounded-[3px] text-[9px] font-mono font-semibold transition-colors cursor-pointer ${
                    attr.isForeignKey
                      ? 'bg-[var(--notion-blue-bg)] text-[var(--notion-blue-text)]'
                      : 'bg-[var(--bg-primary)] text-[var(--text-tertiary)] border border-[var(--border-subtle)]'
                  }`}
                >
                  FK
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = [...attrs]
                    next[idx] = {
                      ...attr,
                      isUnique: !attr.isUnique,
                    }
                    updateAttrs(next)
                  }}
                  className={`px-1.5 py-0.5 rounded-[3px] text-[9px] font-mono font-semibold transition-colors cursor-pointer ${
                    attr.isUnique
                      ? 'bg-[var(--notion-purple-bg)] text-[var(--notion-purple-text)]'
                      : 'bg-[var(--bg-primary)] text-[var(--text-tertiary)] border border-[var(--border-subtle)]'
                  }`}
                >
                  UQ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = [...attrs]
                    next[idx] = {
                      ...attr,
                      isNullable: !attr.isNullable,
                    }
                    updateAttrs(next)
                  }}
                  className={`px-1.5 py-0.5 rounded-[3px] text-[9px] font-mono font-semibold transition-colors cursor-pointer ${
                    attr.isNullable
                      ? 'bg-[var(--hover-bg-strong)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-primary)] text-[var(--text-tertiary)] border border-[var(--border-subtle)]'
                  }`}
                >
                  NULL
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {attrMenu &&
              (() => {
                const idx = attrs.findIndex((a) => a.id === attrMenu.id)
                if (idx === -1) return null
                const attr = attrs[idx]

                return (
                  <CanvasContextMenu
                    x={attrMenu.x}
                    y={attrMenu.y}
                    estimatedHeight={290}
                    onClose={() => setAttrMenu(null)}
                  >
                    <ContextMenuItem
                      label="Duplicate attribute"
                      onClick={() => {
                        duplicateAttrAt(idx)
                        setAttrMenu(null)
                      }}
                    />
                    <ContextMenuDivider />
                    <ContextMenuItem
                      label="Move up"
                      disabled={idx === 0}
                      onClick={() => {
                        moveAttr(idx, -1)
                        setAttrMenu(null)
                      }}
                    />
                    <ContextMenuItem
                      label="Move down"
                      disabled={idx >= attrs.length - 1}
                      onClick={() => {
                        moveAttr(idx, 1)
                        setAttrMenu(null)
                      }}
                    />
                    <ContextMenuDivider />
                    <ContextMenuItem
                      label="Primary key"
                      checked={Boolean(attr.isPrimaryKey)}
                      onClick={() => {
                        const next = [...attrs]
                        next[idx] = { ...attr, isPrimaryKey: !attr.isPrimaryKey }
                        updateAttrs(next)
                        setAttrMenu(null)
                      }}
                    />
                    <ContextMenuItem
                      label="Foreign key"
                      checked={Boolean(attr.isForeignKey)}
                      onClick={() => {
                        const next = [...attrs]
                        next[idx] = { ...attr, isForeignKey: !attr.isForeignKey }
                        updateAttrs(next)
                        setAttrMenu(null)
                      }}
                    />
                    <ContextMenuItem
                      label="Nullable"
                      checked={Boolean(attr.isNullable)}
                      onClick={() => {
                        const next = [...attrs]
                        next[idx] = { ...attr, isNullable: !attr.isNullable }
                        updateAttrs(next)
                        setAttrMenu(null)
                      }}
                    />
                    <ContextMenuDivider />
                    <ContextMenuItem
                      label="Delete attribute"
                      danger
                      onClick={() => {
                        updateAttrs(attrs.filter((a) => a.id !== attrMenu.id))
                        setAttrMenu(null)
                      }}
                    />
                  </CanvasContextMenu>
                )
              })()}
          </AnimatePresence>,
          document.body
        )}
    </div>
  )
}

