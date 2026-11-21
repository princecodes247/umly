import React from 'react'
import { Plus, X } from 'lucide-react'
import type {
  ClassAttribute,
  ClassKind,
  ClassMethod,
  ClassVisibility,
  UmlNodeData,
} from '../../../types/game'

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

  const updateAttrs = (next: ClassAttribute[]) => {
    onUpdateNodeData(nodeId, { classAttributes: next })
  }
  const updateMethods = (next: ClassMethod[]) => {
    onUpdateNodeData(nodeId, { classMethods: next })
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
                  type: 'string',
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
          {attrs.map((attr) => (
            <div
              key={attr.id}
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
                  returnType: 'void',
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
          {methods.map((meth) => (
            <div
              key={meth.id}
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
                placeholder="void"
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
    </div>
  )
}

