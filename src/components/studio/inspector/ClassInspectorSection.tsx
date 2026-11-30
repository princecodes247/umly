import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import type {
  ClassAttribute,
  ClassKind,
  ClassMethod,
  ClassVisibility,
  UmlNodeData,
} from '../../../types/game'
import {
  CanvasContextMenu,
  ContextMenuItem,
  ContextMenuDivider,
} from '../CanvasContextMenu'
import {
  parseClassAttributesText,
  parseClassMethodsText,
  shouldInterceptClassMemberPaste,
  mergePastedClassMembers,
  isFullInputSelection,
  isDefaultAttrPlaceholder,
  isDefaultMethodPlaceholder,
} from '../../../lib/classMemberParser'

type ClassRowContextMenu =
  | { kind: 'attr'; id: string; x: number; y: number }
  | { kind: 'method'; id: string; x: number; y: number }

function makeUniqueCopyName(baseName: string, existingNames: Set<string>): string {
  let copyName = `${baseName}Copy`
  let suffix = 2
  while (existingNames.has(copyName)) {
    copyName = `${baseName}Copy${suffix++}`
  }
  return copyName
}

interface ClassInspectorSectionProps {
  nodeId: string
  nodeData: UmlNodeData
  onUpdateNodeData: (nodeId: string, dataPatch: Partial<UmlNodeData>) => void
}

const VIS_OPTIONS: ClassVisibility[] = ['+', '-', '#', '~']

export const ClassInspectorSection: React.FC<ClassInspectorSectionProps> = ({
  nodeId,
  nodeData,
  onUpdateNodeData,
}) => {
  const classKind: ClassKind = nodeData.classKind || 'class'
  const attrs: ClassAttribute[] = Array.isArray(nodeData.classAttributes)
    ? nodeData.classAttributes
    : []
  const methods: ClassMethod[] = Array.isArray(nodeData.classMethods)
    ? nodeData.classMethods
    : []

  const [rowMenu, setRowMenu] = useState<ClassRowContextMenu | null>(null)

  const updateAttrs = (next: ClassAttribute[]) => {
    onUpdateNodeData(nodeId, { classAttributes: next })
  }
  const updateMethods = (next: ClassMethod[]) => {
    onUpdateNodeData(nodeId, { classMethods: next })
  }

  const duplicateAttr = (id: string) => {
    const idx = attrs.findIndex((a) => a.id === id)
    if (idx === -1) return
    const target = attrs[idx]
    const copyName = makeUniqueCopyName(
      target.name,
      new Set(attrs.map((a) => a.name))
    )
    const next = [...attrs]
    next.splice(idx + 1, 0, {
      ...target,
      id: `attr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: copyName,
    })
    updateAttrs(next)
  }

  const duplicateMethod = (id: string) => {
    const idx = methods.findIndex((m) => m.id === id)
    if (idx === -1) return
    const target = methods[idx]
    const copyName = makeUniqueCopyName(
      target.name,
      new Set(methods.map((m) => m.name))
    )
    const next = [...methods]
    next.splice(idx + 1, 0, {
      ...target,
      id: `meth-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: copyName,
    })
    updateMethods(next)
  }

  const moveItem = <T,>(
    list: T[],
    index: number,
    delta: -1 | 1,
    apply: (next: T[]) => void
  ) => {
    const targetIdx = index + delta
    if (targetIdx < 0 || targetIdx >= list.length) return
    const next = [...list]
    const [moved] = next.splice(index, 1)
    next.splice(targetIdx, 0, moved)
    apply(next)
  }

  return (
    <div className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
      {/* Class Kind */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
          Class Stereotype
        </span>
        <div className="grid grid-cols-2 gap-1">
          {(
            [
              { id: 'class', label: 'Class' },
              { id: 'abstract', label: '«abstract»' },
              { id: 'interface', label: '«interface»' },
              { id: 'enum', label: '«enum»' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onUpdateNodeData(nodeId, { classKind: opt.id })}
              className={`px-2 py-1 rounded-[4px] text-[10px] font-mono transition-colors cursor-pointer ${
                classKind === opt.id
                  ? 'bg-[var(--selection-bg)] text-[var(--primary-btn)] font-semibold border border-[var(--primary-btn)]'
                  : 'border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--hover-bg)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Attributes */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-medium text-[var(--text-secondary)]">
            Attributes ({attrs.length})
          </label>
          <button
            type="button"
            onClick={() =>
              updateAttrs([
                ...attrs,
                {
                  id: `attr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  visibility: '-',
                  name: 'field',
                  type: 'String',
                },
              ])
            }
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] text-[10px] font-medium text-[var(--primary-btn)] hover:bg-[var(--selection-bg)] transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Add</span>
          </button>
        </div>
        <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
          {attrs.map((attr, idx) => (
            <div
              key={attr.id}
              onContextMenu={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setRowMenu({
                  kind: 'attr',
                  id: attr.id,
                  x: e.clientX,
                  y: e.clientY,
                })
              }}
              className="flex items-center gap-1 bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-[5px] px-1.5 py-1"
            >
              <button
                type="button"
                title="Cycle visibility (+, -, #, ~)"
                onClick={() => {
                  const nextVis =
                    VIS_OPTIONS[
                      (VIS_OPTIONS.indexOf(attr.visibility) + 1) %
                        VIS_OPTIONS.length
                    ]
                  updateAttrs(
                    attrs.map((a) =>
                      a.id === attr.id ? { ...a, visibility: nextVis } : a
                    )
                  )
                }}
                className="w-5 h-5 shrink-0 rounded-[3px] bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[11px] font-mono font-semibold text-[var(--text-primary)] hover:bg-[var(--hover-bg)] cursor-pointer"
              >
                {attr.visibility}
              </button>
              <input
                type="text"
                value={attr.name}
                onChange={(e) =>
                  updateAttrs(
                    attrs.map((a) =>
                      a.id === attr.id ? { ...a, name: e.target.value } : a
                    )
                  )
                }
                onPaste={(e) => {
                  const text = e.clipboardData.getData('text')
                  if (!shouldInterceptClassMemberPaste(text)) return
                  const parsed = parseClassAttributesText(text)
                  if (parsed.length === 0) return
                  e.preventDefault()
                  const replaceSelected = isFullInputSelection(e.currentTarget)
                  updateAttrs(
                    mergePastedClassMembers(
                      attrs,
                      idx,
                      parsed,
                      (a) =>
                        replaceSelected ||
                        isDefaultAttrPlaceholder(a.name, attrs.length)
                    )
                  )
                }}
                placeholder="name"
                className="min-w-0 flex-1 bg-transparent text-[11px] font-mono text-[var(--text-primary)] outline-none"
              />
              <input
                type="text"
                value={attr.type}
                onChange={(e) =>
                  updateAttrs(
                    attrs.map((a) =>
                      a.id === attr.id ? { ...a, type: e.target.value } : a
                    )
                  )
                }
                placeholder="type"
                className="w-16 shrink-0 bg-transparent text-[10px] font-mono text-[var(--text-secondary)] text-right outline-none"
              />
              <button
                type="button"
                onClick={() => updateAttrs(attrs.filter((a) => a.id !== attr.id))}
                className="p-0.5 text-[var(--text-tertiary)] hover:text-[var(--notion-red-text)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Methods */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-medium text-[var(--text-secondary)]">
            Methods ({methods.length})
          </label>
          <button
            type="button"
            onClick={() =>
              updateMethods([
                ...methods,
                {
                  id: `meth-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  visibility: '+',
                  name: 'method',
                  params: '',
                  returnType: 'Void',
                },
              ])
            }
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] text-[10px] font-medium text-[var(--primary-btn)] hover:bg-[var(--selection-bg)] transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Add</span>
          </button>
        </div>
        <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
          {methods.map((meth, idx) => (
            <div
              key={meth.id}
              onContextMenu={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setRowMenu({
                  kind: 'method',
                  id: meth.id,
                  x: e.clientX,
                  y: e.clientY,
                })
              }}
              className="flex items-center gap-1 bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-[5px] px-1.5 py-1"
            >
              <button
                type="button"
                title="Cycle visibility (+, -, #, ~)"
                onClick={() => {
                  const nextVis =
                    VIS_OPTIONS[
                      (VIS_OPTIONS.indexOf(meth.visibility) + 1) %
                        VIS_OPTIONS.length
                    ]
                  updateMethods(
                    methods.map((m) =>
                      m.id === meth.id ? { ...m, visibility: nextVis } : m
                    )
                  )
                }}
                className="w-5 h-5 shrink-0 rounded-[3px] bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[11px] font-mono font-semibold text-[var(--text-primary)] hover:bg-[var(--hover-bg)] cursor-pointer"
              >
                {meth.visibility}
              </button>
              <input
                type="text"
                value={meth.name}
                onChange={(e) =>
                  updateMethods(
                    methods.map((m) =>
                      m.id === meth.id ? { ...m, name: e.target.value } : m
                    )
                  )
                }
                onPaste={(e) => {
                  const text = e.clipboardData.getData('text')
                  if (!shouldInterceptClassMemberPaste(text)) return
                  const parsed = parseClassMethodsText(text)
                  if (parsed.length === 0) return
                  e.preventDefault()
                  const replaceSelected = isFullInputSelection(e.currentTarget)
                  updateMethods(
                    mergePastedClassMembers(
                      methods,
                      idx,
                      parsed,
                      (m) =>
                        replaceSelected ||
                        isDefaultMethodPlaceholder(m.name, methods.length)
                    )
                  )
                }}
                placeholder="method"
                className="min-w-0 flex-1 bg-transparent text-[11px] font-mono text-[var(--text-primary)] outline-none"
              />
              <input
                type="text"
                value={meth.returnType}
                onChange={(e) =>
                  updateMethods(
                    methods.map((m) =>
                      m.id === meth.id
                        ? { ...m, returnType: e.target.value }
                        : m
                    )
                  )
                }
                placeholder="Void"
                className="w-14 shrink-0 bg-transparent text-[10px] font-mono text-[var(--text-secondary)] text-right outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  updateMethods(methods.filter((m) => m.id !== meth.id))
                }
                className="p-0.5 text-[var(--text-tertiary)] hover:text-[var(--notion-red-text)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {rowMenu &&
              (() => {
                const isAttr = rowMenu.kind === 'attr'
                const idx = isAttr
                  ? attrs.findIndex((a) => a.id === rowMenu.id)
                  : methods.findIndex((m) => m.id === rowMenu.id)
                if (idx === -1) return null
                const total = isAttr ? attrs.length : methods.length

                return (
                  <CanvasContextMenu
                    x={rowMenu.x}
                    y={rowMenu.y}
                    estimatedHeight={190}
                    onClose={() => setRowMenu(null)}
                  >
                    <ContextMenuItem
                      label={isAttr ? 'Duplicate attribute' : 'Duplicate method'}
                      onClick={() => {
                        if (isAttr) {
                          duplicateAttr(rowMenu.id)
                        } else {
                          duplicateMethod(rowMenu.id)
                        }
                        setRowMenu(null)
                      }}
                    />
                    <ContextMenuDivider />
                    <ContextMenuItem
                      label="Move up"
                      disabled={idx === 0}
                      onClick={() => {
                        if (isAttr) {
                          moveItem(attrs, idx, -1, updateAttrs)
                        } else {
                          moveItem(methods, idx, -1, updateMethods)
                        }
                        setRowMenu(null)
                      }}
                    />
                    <ContextMenuItem
                      label="Move down"
                      disabled={idx >= total - 1}
                      onClick={() => {
                        if (isAttr) {
                          moveItem(attrs, idx, 1, updateAttrs)
                        } else {
                          moveItem(methods, idx, 1, updateMethods)
                        }
                        setRowMenu(null)
                      }}
                    />
                    <ContextMenuDivider />
                    <ContextMenuItem
                      label={isAttr ? 'Delete attribute' : 'Delete method'}
                      danger
                      onClick={() => {
                        if (isAttr) {
                          updateAttrs(attrs.filter((a) => a.id !== rowMenu.id))
                        } else {
                          updateMethods(
                            methods.filter((m) => m.id !== rowMenu.id)
                          )
                        }
                        setRowMenu(null)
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

