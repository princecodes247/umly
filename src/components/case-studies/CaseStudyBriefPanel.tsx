import { useState, useMemo } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Check,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Star,
  X,
  GripVertical,
} from 'lucide-react'
import type { CaseStudy, CaseStudyEvaluation } from '../../types/caseStudy'
import type { HighlightedTerm } from '../../lib/caseStudyStorage'
import type { StudioElementKind } from '../studio/StudioBottomDock'
import {
  DIAGRAM_LABELS,
  DIFFICULTY_STYLES,
  KIND_LABELS,
  KIND_HIGHLIGHT_STYLES,
  DEFAULT_HIGHLIGHT_STYLE,
} from './constants'

interface CaseStudyBriefPanelProps {
  caseStudy: CaseStudy
  isCustom?: boolean
  canSubmit: boolean
  checkedDeliverables: number[]
  onToggleDeliverable: (index: number) => void
  highlightedTerms: HighlightedTerm[]
  onAddHighlightedTerm: (term: HighlightedTerm) => void
  onRemoveHighlightedTerm: (text: string) => void
  onCycleHighlightedTermKind: (text: string) => void
  hintsUsed: number
  attempts: number
  onRevealHint: () => void
  evaluation: CaseStudyEvaluation | null
  hasPassed: boolean
  revealedReference: boolean
  hasNextCase: boolean
  showReference: boolean
  onSubmitModel: () => void
  onRetry: () => void
  onNextCase: () => void
  onToggleReference: () => void
  onRequestRevealReference: () => void
}

export function getDefaultKindForDiagram(
  diagramType: CaseStudy['diagramType']
): StudioElementKind {
  if (diagramType === 'er') return 'erEntity'
  if (diagramType === 'class') return 'umlClass'
  if (diagramType === 'dfd') return 'dfdProcess'
  return 'useCase'
}

export function getNextKindForDiagram(
  diagramType: CaseStudy['diagramType'],
  current: string
): StudioElementKind {
  if (diagramType === 'use_case') {
    return current === 'actor' ? 'useCase' : 'actor'
  }
  if (diagramType === 'dfd') {
    if (current === 'dfdProcess') return 'dfdDataStore'
    if (current === 'dfdDataStore') return 'dfdExternalEntity'
    return 'dfdProcess'
  }
  return getDefaultKindForDiagram(diagramType)
}

export function CaseStudyBriefPanel({
  caseStudy,
  isCustom = false,
  canSubmit,
  checkedDeliverables,
  onToggleDeliverable,
  highlightedTerms,
  onAddHighlightedTerm,
  onRemoveHighlightedTerm,
  onCycleHighlightedTermKind,
  hintsUsed,
  attempts,
  onRevealHint,
  evaluation,
  hasPassed,
  revealedReference,
  hasNextCase,
  showReference,
  onSubmitModel,
  onRetry,
  onNextCase,
  onToggleReference,
  onRequestRevealReference,
}: CaseStudyBriefPanelProps) {
  const [hintsOpen, setHintsOpen] = useState(false)

  const statementParagraphs = useMemo(() => {
    const rawParagraphs = caseStudy.statement
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean)

    if (highlightedTerms.length === 0) {
      return rawParagraphs.map((text) => [
        { text, kind: null as string | null },
      ])
    }

    const sorted = [...highlightedTerms]
      .map((t) => ({ text: t.text.trim(), kind: t.kind }))
      .filter((t) => t.text.length >= 2)
      .sort((a, b) => b.text.length - a.text.length)

    if (sorted.length === 0) {
      return rawParagraphs.map((text) => [
        { text, kind: null as string | null },
      ])
    }

    const escaped = sorted.map((t) =>
      t.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    )
    const regex = new RegExp(`(${escaped.join('|')})`, 'gi')
    const termKindMap = new Map(
      sorted.map((t) => [t.text.toLowerCase(), t.kind])
    )

    return rawParagraphs.map((para) =>
      para
        .split(regex)
        .filter((p) => p.length > 0)
        .map((part) => ({
          text: part,
          kind: termKindMap.get(part.toLowerCase()) ?? null,
        }))
    )
  }, [caseStudy.statement, highlightedTerms])

  const handleStatementMouseUp = (e: React.MouseEvent<HTMLParagraphElement>) => {
    const sel = window.getSelection()
    const selectedText = sel?.toString().trim() || ''

    if (selectedText.length >= 2 && selectedText.length <= 48) {
      const cleaned = selectedText.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '')
      if (cleaned.length >= 2) {
        onAddHighlightedTerm({
          text: cleaned,
          kind: getDefaultKindForDiagram(caseStudy.diagramType),
        })
      }
      sel?.removeAllRanges()
      return
    }

    // Simple click with no drag selection: if clicking inside a <mark>, mark's onClick handles removal
    if ((e.target as HTMLElement).tagName === 'MARK') return

    // Otherwise extract clicked word from caret anchorNode
    const anchorNode = sel?.anchorNode
    const offset = sel?.anchorOffset ?? -1
    if (anchorNode && anchorNode.nodeType === Node.TEXT_NODE && offset >= 0) {
      const content = anchorNode.textContent || ''
      let start = offset
      let end = offset
      while (start > 0 && /[a-zA-Z0-9-]/.test(content[start - 1])) start--
      while (end < content.length && /[a-zA-Z0-9-]/.test(content[end])) end++
      const word = content.slice(start, end).replace(/^-+|-+$/g, '')
      if (word.length >= 2) {
        onAddHighlightedTerm({
          text: word,
          kind: getDefaultKindForDiagram(caseStudy.diagramType),
        })
      }
    }
  }

  const maxEarnableStars = revealedReference
    ? 0
    : hintsUsed === 0
      ? 3
      : hintsUsed === 1
        ? 2
        : 1
  const foundConcepts = evaluation?.conceptResults.filter((c) => c.matched) || []
  const missingConcepts = evaluation?.conceptResults.filter((c) => !c.matched) || []
  const missingRels = evaluation?.relationshipResults.filter((r) => !r.matched) || []
  const foundRels = evaluation?.relationshipResults.filter((r) => r.matched) || []
  const memberWarnings = foundConcepts.filter((c) => Boolean(c.memberWarning))

  const canCompareReference = !isCustom && (hasPassed || revealedReference)
  const revealConceptDetails = Boolean(
    evaluation &&
      (evaluation.score >= 80 || revealedReference || attempts >= 2)
  )
  const revealRelationshipDetails = Boolean(
    evaluation &&
      (evaluation.score >= 80 || revealedReference || attempts >= 3)
  )

  const matchedLabelByConceptId = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of foundConcepts) {
      if (c.matchedNodeLabels[0]) {
        map.set(c.requirement.id, c.matchedNodeLabels[0])
      }
    }
    return map
  }, [foundConcepts])

  const missingCategoryBreakdown = useMemo(() => {
    if (missingConcepts.length === 0) return ''
    const counts = new Map<string, number>()
    for (const c of missingConcepts) {
      const primaryType = c.requirement.acceptedNodeTypes?.[0]
      const label =
        primaryType === 'actor'
          ? 'actor'
          : primaryType === 'useCase'
            ? 'use case'
            : primaryType === 'erEntity'
              ? 'entity'
              : primaryType === 'umlClass'
                ? 'type/class'
                : primaryType === 'dfdExternalEntity'
                  ? 'external entity'
                  : primaryType === 'dfdProcess'
                    ? 'process'
                    : primaryType === 'dfdDataStore'
                      ? 'data store'
                      : 'element'
      counts.set(label, (counts.get(label) || 0) + 1)
    }
    return Array.from(counts.entries())
      .map(([name, count]) => {
        if (count === 1) return `1 ${name}`
        if (name === 'entity') return `${count} entities`
        if (name === 'external entity') return `${count} external entities`
        if (name === 'process') return `${count} processes`
        if (name === 'type/class') return `${count} types/classes`
        return `${count} ${name}s`
      })
      .join(', ')
  }, [missingConcepts])

  const actionableMissingRelPairs = useMemo(() => {
    const pairs: { id: string; from: string; to: string }[] = []
    for (const r of missingRels) {
      const from = matchedLabelByConceptId.get(r.requirement.fromConceptId)
      const to = matchedLabelByConceptId.get(r.requirement.toConceptId)
      if (from && to) {
        pairs.push({ id: r.requirement.id, from, to })
      }
    }
    return pairs
  }, [missingRels, matchedLabelByConceptId])

  return (
    <aside className="w-full lg:w-[340px] xl:w-[370px] shrink-0 h-full border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] bg-[var(--bg-primary)] flex flex-col min-h-0">
      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0">
        {/* Badges — Difficulty colored, others neutral */}
        <div className="flex flex-wrap items-center gap-1.5">
          {!isCustom && (
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${DIFFICULTY_STYLES[caseStudy.difficulty]}`}
            >
              {caseStudy.difficulty}
            </span>
          )}
          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-secondary)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
            {DIAGRAM_LABELS[caseStudy.diagramType]}
          </span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-secondary)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
            {caseStudy.domain}
          </span>
        </div>

        {/* Interactive System Statement */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/55 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
              System Statement
            </span>
            <span className="text-[10px] text-[var(--text-tertiary)]">
              Click or select words to tag
            </span>
          </div>

          <div className="space-y-2.5">
            {statementParagraphs.map((segments, pIdx) => (
              <p
                key={pIdx}
                onMouseUp={handleStatementMouseUp}
                className="text-[13px] leading-relaxed text-[var(--text-primary)] select-text cursor-text"
              >
                {segments.map((seg, idx) => {
                  if (!seg.kind) return <span key={idx}>{seg.text}</span>
                  const style =
                    KIND_HIGHLIGHT_STYLES[seg.kind] || DEFAULT_HIGHLIGHT_STYLE
                  return (
                    <mark
                      key={idx}
                      onClick={() => onRemoveHighlightedTerm(seg.text)}
                      title="Click to remove highlight"
                      className={`${style.mark} text-[var(--text-primary)] underline underline-offset-2 rounded px-0.5 cursor-pointer`}
                    >
                      {seg.text}
                    </mark>
                  )
                })}
              </p>
            ))}
          </div>

          {caseStudy.scopeNote && (
            <div className="pt-2 border-t border-[var(--border-subtle)] text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--text-primary)]">
                Modeling focus:{' '}
              </span>
              {caseStudy.scopeNote}
            </div>
          )}

          {/* Draggable Tagged Chips */}
          {highlightedTerms.length > 0 && (
            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                Drag onto canvas
              </div>
              <div className="flex flex-wrap gap-1.5">
                {highlightedTerms.map((term) => {
                  const style =
                    KIND_HIGHLIGHT_STYLES[term.kind] || DEFAULT_HIGHLIGHT_STYLE
                  return (
                    <div
                      key={term.text}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/umly-node-type', term.kind)
                        e.dataTransfer.setData('application/umly-node-label', term.text)
                        e.dataTransfer.effectAllowed = 'copyMove'
                      }}
                      className={`inline-flex items-center gap-1 pl-1.5 pr-1 py-0.5 rounded-lg border ${style.chipBorder} bg-[var(--bg-primary)] text-[11px] shadow-2xs cursor-grab active:cursor-grabbing`}
                    >
                      <GripVertical className="w-3 h-3 text-[var(--text-tertiary)]" />
                      <span className="font-medium text-[var(--text-primary)]">
                        {term.text}
                      </span>
                      <button
                        type="button"
                        onClick={() => onCycleHighlightedTermKind(term.text)}
                        className={`px-1.5 py-0.2 rounded text-[10px] font-semibold ${style.badge} hover:opacity-85`}
                        title="Click to switch element type"
                      >
                        {KIND_LABELS[term.kind] || term.kind}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveHighlightedTerm(term.text)}
                        className="p-0.5 text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                        aria-label={`Remove ${term.text}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* Self-Checkable Deliverables */}
        {caseStudy.deliverables.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
              Self-Check Deliverables
            </h3>
            <ul className="space-y-1.5">
              {caseStudy.deliverables.map((item, idx) => {
                const checked = checkedDeliverables.includes(idx)
                return (
                  <li key={idx}>
                    <button
                      type="button"
                      onClick={() => onToggleDeliverable(idx)}
                      className="w-full flex items-start gap-2 text-left text-xs leading-snug group"
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                          checked
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-[var(--border-default)] bg-[var(--bg-primary)] group-hover:border-[var(--text-tertiary)]'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5" />}
                      </span>
                      <span
                        className={
                          checked
                            ? 'line-through text-[var(--text-tertiary)]'
                            : 'text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'
                        }
                      >
                        {item}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {/* Hints (Cost Stars) */}
        {caseStudy.hints.length > 0 && (
          <div className="rounded-xl border border-[var(--border-subtle)] overflow-hidden">
            <button
              type="button"
              onClick={() => setHintsOpen((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors"
            >
              <span>
                Hints ({hintsUsed}/{caseStudy.hints.length})
                <span className="ml-1.5 text-[10px] font-normal text-[var(--text-tertiary)]">
                  max {maxEarnableStars}★
                </span>
              </span>
              {hintsOpen ? (
                <ChevronUp className="w-3.5 h-3.5 text-[var(--text-tertiary)]" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-[var(--text-tertiary)]" />
              )}
            </button>
            {hintsOpen && (
              <div className="px-3 pb-3 pt-1.5 space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)]/40">
                {hintsUsed === 0 ? (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Each hint reveals a modeling clue and reduces your maximum
                    earned stars by 1★.
                  </p>
                ) : (
                  caseStudy.hints.slice(0, hintsUsed).map((hint, i) => (
                    <p
                      key={i}
                      className="text-xs text-[var(--text-secondary)] leading-relaxed"
                    >
                      <span className="font-semibold text-[var(--text-primary)]">
                        {i + 1}.
                      </span>{' '}
                      {hint}
                    </p>
                  ))
                )}
                {hintsUsed < caseStudy.hints.length && (
                  <button
                    type="button"
                    onClick={onRevealHint}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    + Reveal hint (-1★)
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Inline Result View (Found / Missing / Wrong + Stars) */}
        {evaluation && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/50 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-1">
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      className={`w-4 h-4 ${
                        n <= evaluation.stars
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-[var(--text-tertiary)]/40'
                      }`}
                    />
                  ))}
                </div>
                {evaluation.assisted && (
                  <span className="px-1.5 py-0.5 rounded bg-[var(--bg-tertiary)] text-[10px] font-medium text-[var(--text-tertiary)]">
                    Guided
                  </span>
                )}
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                  evaluation.score >= 80
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                    : evaluation.score >= 50
                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                      : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                }`}
              >
                {evaluation.score}%
              </span>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {evaluation.summary}
            </p>

            {/* Wrong / Syntax Warnings */}
            {(evaluation.syntaxWarnings.length > 0 || memberWarnings.length > 0) && (
              <div className="space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Wrong / Issues ({evaluation.syntaxWarnings.length + memberWarnings.length})
                </div>
                {evaluation.syntaxWarnings.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-start gap-1.5 text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 rounded-lg p-2"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w.message}</span>
                  </div>
                ))}
                {memberWarnings.map((c) => (
                  <div
                    key={`mem-${c.requirement.id}`}
                    className="flex items-start gap-1.5 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 rounded-lg p-2"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      <strong>{c.matchedNodeLabels[0] || c.requirement.label}:</strong>{' '}
                      {c.memberWarning}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Missing (Progressive — avoids leaking the exact answer key on attempt 1) */}
            {(missingConcepts.length > 0 || missingRels.length > 0) && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  Missing ({missingConcepts.length + missingRels.length})
                </div>

                {!revealConceptDetails ? (
                  <div className="rounded-lg border border-amber-500/20 bg-amber-50/50 dark:bg-amber-950/20 p-2.5 space-y-1.5 text-[11.5px] text-[var(--text-secondary)]">
                    {missingConcepts.length > 0 && (
                      <div className="flex items-start gap-1.5">
                        <XCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <span>
                          Missing elements: <strong className="text-[var(--text-primary)]">{missingCategoryBreakdown}</strong>
                        </span>
                      </div>
                    )}
                    {missingRels.length > 0 && (
                      <div className="flex items-start gap-1.5">
                        <XCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <span>
                          Missing or mismatched connections:{' '}
                          <strong className="text-[var(--text-primary)]">
                            {missingRels.length}
                          </strong>
                        </span>
                      </div>
                    )}
                    {actionableMissingRelPairs.slice(0, 3).map((pair) => (
                      <div
                        key={pair.id}
                        className="pl-5 text-[11px] text-[var(--text-secondary)]"
                      >
                        • Check the link or direction between{' '}
                        <strong className="text-[var(--text-primary)]">{pair.from}</strong> and{' '}
                        <strong className="text-[var(--text-primary)]">{pair.to}</strong>.
                      </div>
                    ))}
                    <p className="text-[10.5px] text-[var(--text-tertiary)] pt-0.5">
                      Refine your diagram and resubmit for more specific clues, or unlock a hint above.
                    </p>
                  </div>
                ) : !revealRelationshipDetails ? (
                  <div className="space-y-1.5">
                    {missingConcepts.map((c) => (
                      <div
                        key={c.requirement.id}
                        className="flex items-start gap-1.5 text-xs text-[var(--text-secondary)]"
                      >
                        <XCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <span>{c.requirement.label}</span>
                      </div>
                    ))}
                    {actionableMissingRelPairs.map((pair) => (
                      <div
                        key={pair.id}
                        className="flex items-start gap-1.5 text-xs text-[var(--text-secondary)]"
                      >
                        <XCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <span>
                          Check the relationship between{' '}
                          <strong className="text-[var(--text-primary)]">{pair.from}</strong> and{' '}
                          <strong className="text-[var(--text-primary)]">{pair.to}</strong>
                        </span>
                      </div>
                    ))}
                    {missingRels.length > actionableMissingRelPairs.length && (
                      <div className="flex items-start gap-1.5 text-xs text-[var(--text-secondary)]">
                        <XCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <span>
                          {missingRels.length - actionableMissingRelPairs.length} more connection
                          {missingRels.length - actionableMissingRelPairs.length === 1 ? '' : 's'} to
                          wire once missing elements are added
                        </span>
                      </div>
                    )}
                    <p className="text-[10.5px] text-[var(--text-tertiary)] pt-0.5">
                      Submit once more to see exact relationship expectations.
                    </p>
                  </div>
                ) : (
                  <>
                    {missingConcepts.map((c) => (
                      <div
                        key={c.requirement.id}
                        className="flex items-start gap-1.5 text-xs text-[var(--text-secondary)]"
                      >
                        <XCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <span>{c.requirement.label}</span>
                      </div>
                    ))}
                    {missingRels.map((r) => (
                      <div
                        key={r.requirement.id}
                        className="flex items-start gap-1.5 text-xs text-[var(--text-secondary)]"
                      >
                        <XCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <span>{r.requirement.label}</span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {/* Found */}
            {(foundConcepts.length > 0 || foundRels.length > 0) && (
              <div className="space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Found ({foundConcepts.length + foundRels.length})
                </div>
                {foundConcepts.map((c) => (
                  <div
                    key={c.requirement.id}
                    className="flex items-start gap-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span>{c.requirement.label}</span>
                  </div>
                ))}
                {foundRels.map((r) => (
                  <div
                    key={r.requirement.id}
                    className="flex items-start gap-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span>{r.requirement.label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Pinned Bottom Footer */}
      <div className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-primary)] shrink-0 space-y-2">
        {!evaluation ? (
          <>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={onSubmitModel}
              className="w-full px-3 py-2 rounded-xl text-xs font-semibold bg-gray-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity shadow-xs cursor-pointer"
            >
              Submit Model
            </button>
            {canCompareReference ? (
              <button
                type="button"
                onClick={onToggleReference}
                className="w-full px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
              >
                {showReference ? 'Hide Reference' : 'Compare Reference'}
              </button>
            ) : (
              !isCustom && (
                <button
                  type="button"
                  onClick={onRequestRevealReference}
                  className="w-full px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
                >
                  View Reference Solution
                </button>
              )
            )}
          </>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRetry}
                className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
              >
                Edit &amp; Retry
              </button>
              {hasNextCase && (
                <button
                  type="button"
                  onClick={onNextCase}
                  className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold bg-gray-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-90 transition-opacity shadow-xs cursor-pointer"
                >
                  Next Case →
                </button>
              )}
            </div>
            {canCompareReference ? (
              <button
                type="button"
                onClick={onToggleReference}
                className="w-full px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
              >
                {showReference ? 'Hide Reference' : 'Compare Reference'}
              </button>
            ) : (
              !isCustom && (
                <button
                  type="button"
                  onClick={onRequestRevealReference}
                  className="w-full px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
                >
                  View Reference Solution
                </button>
              )
            )}
          </div>
        )}
      </div>
    </aside>
  )
}
