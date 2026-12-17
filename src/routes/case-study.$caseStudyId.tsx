import { useState, useCallback, useMemo, useRef, useEffect } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import type { Edge, Node } from '@xyflow/react'
import confetti from 'canvas-confetti'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import { CASE_STUDIES } from '../data/caseStudies'
import { CUSTOM_CASE_STUDY_KEY } from './case-studies'
import { StudioCanvas } from '../components/studio/StudioCanvas'
import {
  CaseStudyBriefPanel,
  getNextKindForDiagram,
} from '../components/case-studies/CaseStudyBriefPanel'
import { ReferenceSolutionSplit } from '../components/case-studies/ReferenceSolutionSplit'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { evaluateCaseStudy } from '../lib/caseStudyEvaluator'
import {
  getCaseStudyDiagrams,
  getCaseStudyStorageKey,
  resolveCaseStudyForDiagram,
} from '../lib/caseStudyHelpers'
import {
  clearCaseStudyDraft,
  getAllCaseStudyProgress,
  getCaseStudyDraft,
  saveCaseStudyDraft,
  saveCaseStudyProgress,
  type HighlightedTerm,
} from '../lib/caseStudyStorage'
import { DIAGRAM_TYPE_META } from '../lib/diagramMeta'
import type { CaseStudy, CaseStudyEvaluation } from '../types/caseStudy'
import type { PuzzleDiagramType } from '../types/game'

const VALID_DIAGRAM_TYPES: PuzzleDiagramType[] = ['use_case', 'er', 'class', 'dfd']

export const Route = createFileRoute('/case-study/$caseStudyId')({
  validateSearch: (search: Record<string, unknown>): { diagram?: PuzzleDiagramType } => {
    const raw = search?.diagram
    if (
      typeof raw === 'string' &&
      VALID_DIAGRAM_TYPES.includes(raw as PuzzleDiagramType)
    ) {
      return { diagram: raw as PuzzleDiagramType }
    }
    return {}
  },
  component: CaseStudyWorkspacePage,
})

function loadCustomCaseStudy(): CaseStudy {
  let parsed: { title?: string; diagramType?: PuzzleDiagramType; statement?: string } = {}
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(CUSTOM_CASE_STUDY_KEY)
      if (raw) parsed = JSON.parse(raw)
    } catch {
      // ignore
    }
  }
  return {
    id: 'custom',
    number: 0,
    title: parsed.title || 'Custom System Statement',
    diagramType: parsed.diagramType || 'use_case',
    difficulty: 'Intermediate',
    domain: 'Custom Prompt',
    statement:
      parsed.statement ||
      'Model your own system statement on the canvas and submit anytime for syntax feedback.',
    deliverables: [],
    hints: [],
    concepts: [],
    relationships: [],
    referenceSolution: {
      explanation: '',
      nodes: [],
      edges: [],
    },
  }
}

function getInitialNodesForCaseStudy(cs: CaseStudy): Node[] {
  if (cs.diagramType === 'use_case') {
    return [
      {
        id: `boundary-${cs.id}`,
        type: 'boundary',
        position: { x: 240, y: 40 },
        zIndex: -1,
        data: {
          label: 'System Boundary',
          nodeType: 'boundary',
          boundaryTitle: `${cs.domain} System`,
          width: 480,
          height: 380,
        },
      },
    ]
  }
  return []
}

function getEmptyHintText(diagramType: PuzzleDiagramType): string {
  if (diagramType === 'er') {
    return 'Press E to add an Entity · or drag tagged words from the statement'
  }
  if (diagramType === 'class') {
    return 'Press C to add a Class · or drag tagged words from the statement'
  }
  if (diagramType === 'dfd') {
    return 'Press P for Process · D for Data Store · E for External Entity'
  }
  return 'Press A to add an Actor · U for a Use Case · or drag tagged words from the statement'
}

function CaseStudyWorkspacePage() {
  const { caseStudyId } = Route.useParams()
  const { diagram: requestedDiagram } = Route.useSearch()
  const navigate = useNavigate()
  const isCustom = caseStudyId === 'custom'

  const baseCaseStudy = useMemo(() => {
    if (isCustom) return loadCustomCaseStudy()
    return CASE_STUDIES.find((c) => c.id === caseStudyId) || null
  }, [caseStudyId, isCustom])

  const currentIndex = useMemo(() => {
    if (isCustom || !baseCaseStudy) return -1
    return CASE_STUDIES.findIndex((c) => c.id === baseCaseStudy.id)
  }, [baseCaseStudy, isCustom])

  const prevCaseStudy = currentIndex > 0 ? CASE_STUDIES[currentIndex - 1] : null
  const nextCaseStudy =
    currentIndex !== -1 && currentIndex + 1 < CASE_STUDIES.length
      ? CASE_STUDIES[currentIndex + 1]
      : null

  const resolvedCaseStudy = useMemo(() => {
    if (!baseCaseStudy) return null
    return resolveCaseStudyForDiagram(baseCaseStudy, requestedDiagram)
  }, [baseCaseStudy, requestedDiagram])

  if (!baseCaseStudy || !resolvedCaseStudy) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center p-6 text-center gap-3">
        <h1 className="text-lg font-bold">Case Study Not Found</h1>
        <Link
          to="/case-studies"
          className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
        >
          Back to Case Studies
        </Link>
      </main>
    )
  }

  const storageKey = getCaseStudyStorageKey(
    baseCaseStudy,
    resolvedCaseStudy.diagramType
  )
  const availableDiagrams = getCaseStudyDiagrams(baseCaseStudy)

  return (
    <CaseStudyWorkspace
      key={storageKey}
      baseCaseStudy={baseCaseStudy}
      caseStudy={resolvedCaseStudy}
      storageKey={storageKey}
      availableDiagrams={availableDiagrams.map((d) => d.diagramType)}
      onSelectDiagram={(diagramType) => {
        navigate({
          to: '/case-study/$caseStudyId',
          params: { caseStudyId: baseCaseStudy.id },
          search: { diagram: diagramType },
          replace: true,
        })
      }}
      isCustom={isCustom}
      currentIndex={currentIndex}
      prevCaseStudy={prevCaseStudy}
      nextCaseStudy={nextCaseStudy}
    />
  )
}

interface CaseStudyWorkspaceProps {
  baseCaseStudy: CaseStudy
  caseStudy: CaseStudy
  storageKey: string
  availableDiagrams: PuzzleDiagramType[]
  onSelectDiagram: (diagramType: PuzzleDiagramType) => void
  isCustom: boolean
  currentIndex: number
  prevCaseStudy: CaseStudy | null
  nextCaseStudy: CaseStudy | null
}

function CaseStudyWorkspace({
  baseCaseStudy,
  caseStudy,
  storageKey,
  availableDiagrams,
  onSelectDiagram,
  isCustom,
  currentIndex,
  prevCaseStudy,
  nextCaseStudy,
}: CaseStudyWorkspaceProps) {
  const navigate = useNavigate()

  const initialDefaultNodes = useMemo(
    () => getInitialNodesForCaseStudy(caseStudy),
    [caseStudy]
  )

  const [seedNodes, setSeedNodes] = useState<Node[]>(initialDefaultNodes)
  const [seedEdges, setSeedEdges] = useState<Edge[]>([])
  const [userNodeCount, setUserNodeCount] = useState(0)
  const [resetKey, setResetKey] = useState(0)
  const [showBrief, setShowBrief] = useState(true)
  const [showReference, setShowReference] = useState(false)
  const [showRevealConfirm, setShowRevealConfirm] = useState(false)
  const [attempts, setAttempts] = useState(0)
  const [hasPassed, setHasPassed] = useState(false)
  const [revealedReference, setRevealedReference] = useState(false)
  const [completedDiagramTypes, setCompletedDiagramTypes] = useState<
    Set<PuzzleDiagramType>
  >(() => new Set())
  const [evaluation, setEvaluation] = useState<CaseStudyEvaluation | null>(null)
  const [checkedDeliverables, setCheckedDeliverables] = useState<number[]>([])
  const [highlightedTerms, setHighlightedTerms] = useState<HighlightedTerm[]>([])
  const [hintsUsed, setHintsUsed] = useState(0)

  const latestNodesRef = useRef<Node[]>(initialDefaultNodes)
  const latestEdgesRef = useRef<Edge[]>([])
  const hasHydratedDraftRef = useRef(false)

  // Hydrate saved draft from localStorage once this case study + diagram mounts
  useEffect(() => {
    const draft = getCaseStudyDraft(storageKey)
    const allProgress = !isCustom ? getAllCaseStudyProgress() : {}
    const savedProgress = allProgress[storageKey]
    const alreadyPassed = Boolean(draft?.hasPassed || savedProgress?.completed)
    if (alreadyPassed) {
      setHasPassed(true)
    }

    if (availableDiagrams.length > 1) {
      const done = new Set<PuzzleDiagramType>()
      for (const dt of availableDiagrams) {
        const key = getCaseStudyStorageKey(baseCaseStudy, dt)
        if (allProgress[key]?.completed) {
          done.add(dt)
        }
      }
      setCompletedDiagramTypes(done)
    }

    if (draft) {
      const nodes =
        draft.nodes.length > 0 ? draft.nodes : getInitialNodesForCaseStudy(caseStudy)
      const edges = draft.edges || []
      latestNodesRef.current = nodes
      latestEdgesRef.current = edges
      setSeedNodes(nodes)
      setSeedEdges(edges)
      setUserNodeCount(nodes.filter((n) => n.type !== 'boundary').length)
      setCheckedDeliverables(draft.checkedDeliverables || [])
      setHighlightedTerms(draft.highlightedTerms || [])
      setHintsUsed(draft.hintsUsed || 0)
      setAttempts(draft.attempts || (draft.hasSubmitted ? 1 : 0))
      setRevealedReference(Boolean(draft.revealedReference))
      setResetKey((k) => k + 1)
    }
    hasHydratedDraftRef.current = true
  }, [availableDiagrams, baseCaseStudy, caseStudy, isCustom, storageKey])

  const persistExtraDraftState = useCallback(
    (patch: {
      checkedDeliverables?: number[]
      highlightedTerms?: HighlightedTerm[]
      hintsUsed?: number
      attempts?: number
      hasSubmitted?: boolean
      hasPassed?: boolean
      revealedReference?: boolean
    }) => {
      saveCaseStudyDraft(storageKey, {
        nodes: latestNodesRef.current,
        edges: latestEdgesRef.current,
        ...patch,
      })
    },
    [storageKey]
  )

  const handleDiagramChange = useCallback(
    (nodes: Node[], edges: Edge[]) => {
      latestNodesRef.current = nodes
      latestEdgesRef.current = edges
      setUserNodeCount(nodes.filter((n) => n.type !== 'boundary').length)
      if (!hasHydratedDraftRef.current) return
      saveCaseStudyDraft(storageKey, { nodes, edges })
    },
    [storageKey]
  )

  const handleSubmitModel = useCallback(() => {
    if (!caseStudy) return
    const isAssisted = revealedReference && !hasPassed
    const result = evaluateCaseStudy(
      caseStudy,
      latestNodesRef.current,
      latestEdgesRef.current,
      hintsUsed,
      { revealedReference: isAssisted }
    )
    const nextAttempts = attempts + 1
    const passedNow = !isAssisted && result.score >= 80
    const nextHasPassed = hasPassed || passedNow

    setEvaluation(result)
    setAttempts(nextAttempts)
    if (passedNow) {
      setHasPassed(true)
      setCompletedDiagramTypes((prev) => {
        const next = new Set(prev)
        next.add(caseStudy.diagramType)
        return next
      })
    }
    setShowBrief(true)
    persistExtraDraftState({
      hasSubmitted: true,
      attempts: nextAttempts,
      hasPassed: nextHasPassed,
    })
    if (!isCustom) {
      saveCaseStudyProgress(storageKey, result.score, result.stars, {
        assisted: isAssisted,
      })
      if (passedNow) {
        confetti({ particleCount: 70, spread: 60, origin: { y: 0.65 } })
      }
    }
  }, [
    attempts,
    caseStudy,
    hasPassed,
    hintsUsed,
    isCustom,
    persistExtraDraftState,
    revealedReference,
    storageKey,
  ])

  const handleRetry = useCallback(() => {
    setEvaluation(null)
  }, [])

  const handleToggleReference = useCallback(() => {
    setShowReference((prev) => {
      const next = !prev
      setShowBrief(!next)
      return next
    })
  }, [])

  const handleConfirmRevealReference = useCallback(() => {
    setShowRevealConfirm(false)
    setRevealedReference(true)
    persistExtraDraftState({ hasSubmitted: true, revealedReference: true })
    setShowBrief(false)
    setShowReference(true)
  }, [persistExtraDraftState])

  const handleResetCanvas = useCallback(() => {
    if (!caseStudy) return
    clearCaseStudyDraft(storageKey)
    const initialNodes = getInitialNodesForCaseStudy(caseStudy)
    latestNodesRef.current = initialNodes
    latestEdgesRef.current = []
    setSeedNodes(initialNodes)
    setSeedEdges([])
    setUserNodeCount(0)
    setCheckedDeliverables([])
    setHighlightedTerms([])
    setHintsUsed(0)
    setAttempts(0)
    setRevealedReference(false)
    setEvaluation(null)
    setShowReference(false)
    setShowBrief(true)
    setResetKey((k) => k + 1)
  }, [caseStudy, storageKey])

  const handleLoadReferenceIntoCanvas = useCallback(() => {
    if (!caseStudy) return
    const refNodes: Node[] = caseStudy.referenceSolution.nodes.map((n) => ({
      id: n.id,
      type: n.type,
      position: n.position,
      zIndex: n.type === 'boundary' ? -1 : undefined,
      data: n.data as unknown as Record<string, unknown>,
    }))
    const refEdges: Edge[] = caseStudy.referenceSolution.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      type: 'umlEdge',
      data: e.data,
    }))
    latestNodesRef.current = refNodes
    latestEdgesRef.current = refEdges
    setUserNodeCount(refNodes.filter((n) => n.type !== 'boundary').length)
    const markRevealed = !hasPassed || revealedReference
    if (!hasPassed) {
      setRevealedReference(true)
    }
    saveCaseStudyDraft(storageKey, {
      nodes: refNodes,
      edges: refEdges,
      revealedReference: markRevealed,
    })
    setSeedNodes(refNodes)
    setSeedEdges(refEdges)
    setResetKey((k) => k + 1)
  }, [caseStudy, hasPassed, revealedReference, storageKey])

  const handleToggleDeliverable = useCallback(
    (index: number) => {
      setCheckedDeliverables((prev) => {
        const next = prev.includes(index)
          ? prev.filter((i) => i !== index)
          : [...prev, index]
        persistExtraDraftState({ checkedDeliverables: next })
        return next
      })
    },
    [persistExtraDraftState]
  )

  const handleAddHighlightedTerm = useCallback(
    (term: HighlightedTerm) => {
      setHighlightedTerms((prev) => {
        if (prev.some((t) => t.text.toLowerCase() === term.text.toLowerCase())) {
          return prev
        }
        const next = [...prev, term]
        persistExtraDraftState({ highlightedTerms: next })
        return next
      })
    },
    [persistExtraDraftState]
  )

  const handleRemoveHighlightedTerm = useCallback(
    (text: string) => {
      setHighlightedTerms((prev) => {
        const next = prev.filter(
          (t) => t.text.toLowerCase() !== text.toLowerCase()
        )
        persistExtraDraftState({ highlightedTerms: next })
        return next
      })
    },
    [persistExtraDraftState]
  )

  const handleCycleHighlightedTermKind = useCallback(
    (text: string) => {
      if (!caseStudy) return
      setHighlightedTerms((prev) => {
        const next = prev.map((t) =>
          t.text.toLowerCase() === text.toLowerCase()
            ? { ...t, kind: getNextKindForDiagram(caseStudy.diagramType, t.kind) }
            : t
        )
        persistExtraDraftState({ highlightedTerms: next })
        return next
      })
    },
    [caseStudy, persistExtraDraftState]
  )

  const handleRevealHint = useCallback(() => {
    setHintsUsed((prev) => {
      const next = prev + 1
      persistExtraDraftState({ hintsUsed: next })
      return next
    })
  }, [persistExtraDraftState])

  const handleExitReference = useCallback(() => {
    setShowReference(false)
    setShowBrief(true)
  }, [])

  const workspaceHeader = (
    <div className="h-12 px-3 sm:px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] flex items-center justify-between gap-2 shrink-0 select-none">
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
        {showReference && !isCustom ? (
          <button
            type="button"
            onClick={handleExitReference}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-secondary)] border border-[var(--border-default)] text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Brief</span>
          </button>
        ) : (
          <>
            <Link
              to="/case-studies"
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors shrink-0"
              title="Back to Case Studies"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={() => setShowBrief((v) => !v)}
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors shrink-0 cursor-pointer"
              title={showBrief ? 'Hide brief panel' : 'Show brief panel'}
            >
              {showBrief ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>
          </>
        )}

        <span className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
          {caseStudy.title}
        </span>

        {showReference && !isCustom ? (
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--notion-blue-bg)] text-[var(--notion-blue-text)] text-[11px] font-medium shrink-0">
            <Columns2 className="w-3 h-3" />
            Comparing Reference
          </span>
        ) : (
          !isCustom &&
          currentIndex !== -1 && (
            <div className="hidden sm:flex items-center gap-0.5 ml-1 pl-2 border-l border-[var(--border-subtle)] shrink-0">
              <button
                type="button"
                disabled={!prevCaseStudy}
                onClick={() =>
                  prevCaseStudy &&
                  navigate({
                    to: '/case-study/$caseStudyId',
                    params: { caseStudyId: prevCaseStudy.id },
                  })
                }
                className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                title="Previous case study"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-medium text-[var(--text-tertiary)] px-1 whitespace-nowrap">
                Case {currentIndex + 1} of {CASE_STUDIES.length}
              </span>
              <button
                type="button"
                disabled={!nextCaseStudy}
                onClick={() =>
                  nextCaseStudy &&
                  navigate({
                    to: '/case-study/$caseStudyId',
                    params: { caseStudyId: nextCaseStudy.id },
                  })
                }
                className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                title="Next case study"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )
        )}
      </div>

      {/* Multi-diagram perspective switcher */}
      {availableDiagrams.length > 1 && (
        <div
          role="tablist"
          aria-label="Case study diagram perspectives"
          className="hidden md:inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] shrink-0"
        >
          {availableDiagrams.map((dt) => {
            const isActive = dt === caseStudy.diagramType
            const isDone = completedDiagramTypes.has(dt)
            const shortLabel =
              dt === 'use_case'
                ? 'Use Case'
                : dt === 'er'
                  ? 'ER'
                  : dt === 'class'
                    ? 'Class'
                    : 'DFD'
            return (
              <button
                key={dt}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectDiagram(dt)}
                title={`Model ${DIAGRAM_TYPE_META[dt].label}`}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-[11px] font-semibold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                <span>{shortLabel}</span>
                {isDone && (
                  <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                )}
              </button>
            )
          })}
        </div>
      )}

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {showReference && !isCustom ? (
          <button
            type="button"
            onClick={handleExitReference}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-90 transition-opacity cursor-pointer"
          >
            Exit Compare
          </button>
        ) : (
          !isCustom && (
            <button
              type="button"
              onClick={
                hasPassed || revealedReference
                  ? handleToggleReference
                  : () => setShowRevealConfirm(true)
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {hasPassed || revealedReference
                  ? 'Compare Reference'
                  : 'View Reference'}
              </span>
            </button>
          )
        )}
        <button
          type="button"
          onClick={handleResetCanvas}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
          title="Reset case study canvas"
        >
          Reset
        </button>
      </div>
    </div>
  )

  const emptyStateHint =
    userNodeCount === 0 ? (
      <div className="pointer-events-none absolute inset-x-0 top-16 z-10 flex justify-center px-4">
        <div className="px-3.5 py-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)]/90 backdrop-blur-xs text-[11px] font-medium text-[var(--text-secondary)] shadow-xs text-center">
          {getEmptyHintText(caseStudy.diagramType)}
        </div>
      </div>
    ) : null

  return (
    <main className="flex-1 w-full h-full min-h-0 flex flex-col overflow-hidden bg-[var(--bg-primary)]">
      {workspaceHeader}

      {/* Mobile multi-diagram switcher */}
      {availableDiagrams.length > 1 && (
        <div className="md:hidden px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/50 flex items-center gap-1 overflow-x-auto shrink-0">
          {availableDiagrams.map((dt) => {
            const isActive = dt === caseStudy.diagramType
            const isDone = completedDiagramTypes.has(dt)
            const shortLabel =
              dt === 'use_case'
                ? 'Use Case'
                : dt === 'er'
                  ? 'ER'
                  : dt === 'class'
                    ? 'Class'
                    : 'DFD'
            return (
              <button
                key={dt}
                type="button"
                onClick={() => onSelectDiagram(dt)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-default)] shadow-2xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{shortLabel}</span>
                {isDone && (
                  <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                )}
              </button>
            )
          })}
        </div>
      )}

      <div className="flex-1 min-h-0 w-full flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {showBrief && (
          <div className="max-h-[44vh] lg:max-h-none lg:h-full shrink-0 overflow-hidden flex">
            <CaseStudyBriefPanel
              caseStudy={caseStudy}
              isCustom={isCustom}
              canSubmit={userNodeCount > 0}
              checkedDeliverables={checkedDeliverables}
              onToggleDeliverable={handleToggleDeliverable}
              highlightedTerms={highlightedTerms}
              onAddHighlightedTerm={handleAddHighlightedTerm}
              onRemoveHighlightedTerm={handleRemoveHighlightedTerm}
              onCycleHighlightedTermKind={handleCycleHighlightedTermKind}
              hintsUsed={hintsUsed}
              attempts={attempts}
              onRevealHint={handleRevealHint}
              evaluation={evaluation}
              hasPassed={hasPassed}
              revealedReference={revealedReference}
              hasNextCase={Boolean(nextCaseStudy)}
              showReference={showReference}
              onSubmitModel={handleSubmitModel}
              onRetry={handleRetry}
              onNextCase={() => {
                if (!nextCaseStudy) return
                navigate({
                  to: '/case-study/$caseStudyId',
                  params: { caseStudyId: nextCaseStudy.id },
                })
              }}
              onToggleReference={handleToggleReference}
              onRequestRevealReference={() => setShowRevealConfirm(true)}
            />
          </div>
        )}

        <div className="flex-1 min-w-0 min-h-[380px] lg:min-h-0 lg:h-full flex flex-col overflow-hidden">
          {showReference && !isCustom && (
            <div className="h-10 px-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/50 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  Your Diagram
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[var(--bg-tertiary)] text-[var(--text-secondary)] text-[10px] font-medium leading-none shrink-0">
                  Editable
                </span>
              </div>
            </div>
          )}

          <div className="flex-1 min-h-0 flex flex-col">
            <StudioCanvas
              puzzle={{
                initialNodes: seedNodes,
                initialEdges: seedEdges,
                diagramType: caseStudy.diagramType,
                title: caseStudy.title,
                resetKey: `${storageKey}-${resetKey}`,
                onDiagramChange: handleDiagramChange,
                customHeader: <></>,
                hideInspector: showReference,
                collapseInspectorByDefault: true,
                emptyStateHint,
                highlightedNodeIds: evaluation?.offendingNodeIds,
              }}
            />
          </div>
        </div>

        {showReference && !isCustom && (
          <ReferenceSolutionSplit
            caseStudy={caseStudy}
            onClose={handleExitReference}
            onLoadIntoCanvas={handleLoadReferenceIntoCanvas}
          />
        )}
      </div>

      <ConfirmDialog
        isOpen={showRevealConfirm}
        title="Reveal Reference Solution?"
        description="Viewing the reference before passing locks stars (0★) for this run. You can reset the canvas anytime to earn stars unaided."
        confirmLabel="Reveal Reference"
        cancelLabel="Keep Trying"
        variant="default"
        onConfirm={handleConfirmRevealReference}
        onCancel={() => setShowRevealConfirm(false)}
      />
    </main>
  )
}
