import { useState, useEffect, useCallback, useMemo } from 'react'
import { createFileRoute, Link, useNavigate, notFound } from '@tanstack/react-router'
import type { Node, Edge } from '@xyflow/react'
import {
  ArrowLeft,
  CheckCircle2,
  BookOpen,
  Timer,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react'

import { loadLevelById, getNextLevelSummary } from '../data/levels'
import { StudioCanvas } from '../components/studio/StudioCanvas'
import { ScenarioPanel } from '../components/game/ScenarioPanel'
import { FeedbackModal } from '../components/game/FeedbackModal'
import { SuccessModal } from '../components/game/SuccessModal'
import { UmlCheatsheetModal } from '../components/game/UmlCheatsheetModal'
import { validateLevelDiagram } from '../lib/validator'
import { saveLevelProgress } from '../lib/storage'
import type {
  ValidationResult,
  UmlNodeData,
  UmlEdgeData,
} from '../types/game'

export const Route = createFileRoute('/play/$levelId')({
  validateSearch: (search: Record<string, unknown>): { timer?: number } => {
    const raw = search.timer
    const parsed =
      typeof raw === 'number'
        ? raw
        : typeof raw === 'string' && raw.trim() !== ''
          ? Number(raw)
          : NaN
    if (Number.isFinite(parsed) && parsed > 0) {
      return { timer: Math.min(3600, Math.round(parsed)) }
    }
    return {}
  },
  loader: async ({ params }) => {
    const level = await loadLevelById(params.levelId)
    if (!level) {
      throw notFound()
    }
    return { level }
  },
  component: PlayLevelPage,
})

function PlayLevelPage() {
  const { level } = Route.useLoaderData()
  const { timer: searchTimer } = Route.useSearch()
  const navigate = useNavigate()

  // Prepare initial react-flow nodes & edges from level definition
  const defaultNodes: Node[] = useMemo(() => {
    return level.initialNodes.map((n) => ({
      id: n.id,
      type: n.type,
      position: n.position,
      data: n.data as unknown as Record<string, unknown>,
    }))
  }, [level])

  const defaultEdges: Edge[] = useMemo(() => {
    if (!level.initialEdges) return []
    return level.initialEdges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      type: 'umlEdge',
      data: e.data as unknown as Record<string, unknown>,
    }))
  }, [level])

  // Current canvas state
  const [currentNodes, setCurrentNodes] = useState<Node[]>(defaultNodes)
  const [currentEdges, setCurrentEdges] = useState<Edge[]>(defaultEdges)
  const [resetCounter, setResetCounter] = useState(0)

  // Game state
  const [attempts, setAttempts] = useState(0)
  const [hintsUsed, setHintsUsed] = useState(0)
  const [validationResult, setValidationResult] =
    useState<ValidationResult | null>(null)
  const [showFeedbackModal, setShowFeedbackModal] = useState(false)
  const [showSuccessModal, setShowSuccessModal] = useState(false)
  const [showCheatsheet, setShowCheatsheet] = useState(false)
  const [earnedStars, setEarnedStars] = useState(0)

  // Timed challenge state
  const [timeLimitSeconds, setTimeLimitSeconds] = useState<number | null>(
    searchTimer ?? null,
  )
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(
    searchTimer ?? null,
  )
  const [isTimerPaused, setIsTimerPaused] = useState(false)
  const [isTimeUp, setIsTimeUp] = useState(false)
  const [showTimerPopover, setShowTimerPopover] = useState(false)
  const [customMinutesInput, setCustomMinutesInput] = useState('3')

  // Reset local state when level changes
  useEffect(() => {
    setCurrentNodes(defaultNodes)
    setCurrentEdges(defaultEdges)
    setAttempts(0)
    setHintsUsed(0)
    setValidationResult(null)
    setShowFeedbackModal(false)
    setShowSuccessModal(false)
    const initialTimer = searchTimer ?? null
    setTimeLimitSeconds(initialTimer)
    setRemainingSeconds(initialTimer)
    setIsTimerPaused(false)
    setIsTimeUp(false)
    setShowTimerPopover(false)
  }, [defaultNodes, defaultEdges, searchTimer])

  // Countdown tick
  useEffect(() => {
    if (
      timeLimitSeconds === null ||
      remainingSeconds === null ||
      isTimerPaused ||
      isTimeUp ||
      showSuccessModal
    ) {
      return
    }
    if (remainingSeconds <= 0) {
      setIsTimeUp(true)
      return
    }
    const intervalId = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev === null) return null
        if (prev <= 1) {
          setIsTimeUp(true)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(intervalId)
  }, [
    timeLimitSeconds,
    remainingSeconds,
    isTimerPaused,
    isTimeUp,
    showSuccessModal,
  ])

  const applyTimeLimit = useCallback(
    (seconds: number | null) => {
      setTimeLimitSeconds(seconds)
      setRemainingSeconds(seconds)
      setIsTimerPaused(false)
      setIsTimeUp(false)
      setShowTimerPopover(false)
      navigate({
        to: '/play/$levelId',
        params: { levelId: level.id },
        search: seconds ? { timer: seconds } : {},
        replace: true,
      })
    },
    [navigate, level.id],
  )

  const handleDiagramChange = useCallback((nodes: Node[], edges: Edge[]) => {
    setCurrentNodes(nodes)
    setCurrentEdges(edges)
  }, [])

  const handleUseHint = useCallback(() => {
    setHintsUsed((prev) => Math.min(prev + 1, level.hints.length))
  }, [level.hints.length])

  const handleResetDiagram = useCallback(() => {
    setCurrentNodes(defaultNodes)
    setCurrentEdges(defaultEdges)
    setValidationResult(null)
    setResetCounter((c) => c + 1)
    if (timeLimitSeconds !== null) {
      setRemainingSeconds(timeLimitSeconds)
      setIsTimerPaused(false)
      setIsTimeUp(false)
    }
  }, [defaultNodes, defaultEdges, timeLimitSeconds])

  // Validation execution
  const handleValidate = () => {
    const newAttemptCount = attempts + 1
    setAttempts(newAttemptCount)

    const userNodes = currentNodes.map((n) => ({
      id: n.id,
      data: n.data as unknown as UmlNodeData,
    }))

    const userEdges = currentEdges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      data: e.data as unknown as UmlEdgeData,
    }))

    const result = validateLevelDiagram(level, userNodes, userEdges)
    setValidationResult(result)

    if (result.isCorrect) {
      let stars = 3
      if (hintsUsed > 0 || newAttemptCount > 2) {
        stars = 2
      }
      if (hintsUsed >= 2 || newAttemptCount > 4) {
        stars = 1
      }

      setEarnedStars(stars)
      saveLevelProgress(level.id, stars, hintsUsed, newAttemptCount)
      setShowSuccessModal(true)
    } else {
      setShowFeedbackModal(true)
    }
  }

  const nextLevel = getNextLevelSummary(level.id)

  const handleNextLevel = () => {
    if (nextLevel) {
      navigate({
        to: '/play/$levelId',
        params: { levelId: nextLevel.id },
        search: timeLimitSeconds ? { timer: timeLimitSeconds } : {},
      })
    }
  }

  const handleLevelSelect = () => {
    navigate({ to: '/puzzles' })
  }

  const puzzleHeader = (
    <header className="h-14 flex items-center justify-between px-4 mx-1.5 sm:mx-2 mt-1.5 sm:mt-2 bg-[var(--bg-primary)] border border-[var(--border-subtle)] rounded-2xl shadow-xs shrink-0 select-none">
      {/* Left: Back Link & Level Indicator */}
      <div className="flex items-center gap-2.5">
        <Link
          to="/puzzles"
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Puzzles</span>
        </Link>

        <div className="h-3.5 w-px bg-[var(--border-subtle)]" />

        <div className="flex items-center gap-2 text-xs">
          <span className="font-mono font-semibold text-[var(--text-primary)]">
            Level {level.number}
          </span>
          <span className="text-[var(--text-secondary)] hidden md:inline truncate max-w-xs">
            {level.title}
          </span>
        </div>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2">
        {/* Timed Challenge Control */}
        <div className="relative flex items-center">
          <div className="flex items-center rounded-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTimerPopover((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                remainingSeconds !== null && remainingSeconds <= 10
                  ? 'text-red-600 dark:text-red-400 bg-red-500/10 animate-pulse'
                  : remainingSeconds !== null && remainingSeconds <= 30
                    ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10'
                    : timeLimitSeconds !== null
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title="Set or configure time limit"
            >
              <Timer className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">
                {remainingSeconds !== null
                  ? `${Math.floor(remainingSeconds / 60)}:${String(
                      remainingSeconds % 60,
                    ).padStart(2, '0')}`
                  : 'Timer'}
              </span>
            </button>

            {timeLimitSeconds !== null && !isTimeUp && !showSuccessModal && (
              <button
                type="button"
                onClick={() => setIsTimerPaused((p) => !p)}
                className="px-2 py-1.5 border-l border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
                title={isTimerPaused ? 'Resume timer' : 'Pause timer'}
              >
                {isTimerPaused ? (
                  <Play className="w-3 h-3 fill-current" />
                ) : (
                  <Pause className="w-3 h-3" />
                )}
              </button>
            )}
          </div>

          {showTimerPopover && (
            <div className="absolute right-0 top-full mt-2 w-64 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] shadow-lg p-3 z-50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Timed Challenge
                </span>
                <button
                  type="button"
                  onClick={() => setShowTimerPopover(false)}
                  className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 5, 10].map((mins) => {
                  const secs = mins * 60
                  const isActive = timeLimitSeconds === secs
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => applyTimeLimit(secs)}
                      className={`py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                          : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {mins}m
                    </button>
                  )
                })}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const mins = Number(customMinutesInput)
                  if (Number.isFinite(mins) && mins > 0) {
                    applyTimeLimit(Math.min(3600, Math.round(mins * 60)))
                  }
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="number"
                  min={0.5}
                  max={60}
                  step={0.5}
                  value={customMinutesInput}
                  onChange={(e) => setCustomMinutesInput(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                  placeholder="Minutes"
                />
                <span className="text-[11px] text-[var(--text-tertiary)]">min</span>
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-gray-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-90 cursor-pointer"
                >
                  Set
                </button>
              </form>

              {timeLimitSeconds !== null && (
                <button
                  type="button"
                  onClick={() => applyTimeLimit(null)}
                  className="w-full py-1.5 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                >
                  Turn Off Timer
                </button>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowCheatsheet(true)}
          className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:bg-[var(--hover-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          title="Open UML Notation Rules"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Rules</span>
        </button>

        <button
          type="button"
          onClick={handleValidate}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-gray-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-90 transition-opacity shadow-xs cursor-pointer"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Check Diagram</span>
        </button>
      </div>
    </header>
  )

  const scenarioSidebar = (
    <div className="w-full md:w-72 lg:w-80 shrink-0 h-52 sm:h-56 md:h-full flex flex-col min-h-0">
      <ScenarioPanel
        level={level}
        hintsUsedCount={hintsUsed}
        onUseHint={handleUseHint}
        onReset={handleResetDiagram}
      />
    </div>
  )

  return (
    <div className="flex-1 flex flex-col h-full w-full min-h-0 overflow-hidden bg-[var(--bg-primary)]">
      <StudioCanvas
        puzzle={{
          initialNodes: defaultNodes,
          initialEdges: defaultEdges,
          diagramType: level.diagramType || 'use_case',
          title: `Level ${level.number}: ${level.title}`,
          resetKey: `${level.id}-${resetCounter}`,
          onDiagramChange: handleDiagramChange,
          customHeader: puzzleHeader,
          leftSidebar: scenarioSidebar,
        }}
      />

      {/* Feedback Modal for Diagnostics */}
      <FeedbackModal
        isOpen={showFeedbackModal}
        result={validationResult}
        onClose={() => setShowFeedbackModal(false)}
        onTryAgain={() => setShowFeedbackModal(false)}
      />

      {/* Success Modal */}
      <SuccessModal
        isOpen={showSuccessModal}
        level={level}
        stars={earnedStars}
        hintsUsed={hintsUsed}
        attempts={attempts}
        elapsedSeconds={
          timeLimitSeconds !== null && remainingSeconds !== null
            ? Math.max(0, timeLimitSeconds - remainingSeconds)
            : undefined
        }
        timeLimitSeconds={timeLimitSeconds ?? undefined}
        onNextLevel={nextLevel ? handleNextLevel : undefined}
        onReplay={() => {
          setShowSuccessModal(false)
          handleResetDiagram()
        }}
        onLevelSelect={handleLevelSelect}
      />

      {/* Time's Up Modal */}
      {isTimeUp && !showSuccessModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px] animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-[var(--bg-primary)] border border-[var(--border-subtle)] rounded-xl shadow-2xl p-6 text-center space-y-5">
            <div className="space-y-2">
              <div className="w-12 h-12 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
                <Timer className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-[var(--text-primary)]">
                Time&apos;s Up!
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                The{' '}
                {timeLimitSeconds !== null
                  ? `${Math.floor(timeLimitSeconds / 60)}:${String(
                      timeLimitSeconds % 60,
                    ).padStart(2, '0')}`
                  : ''}{' '}
                timer ran out on Level {level.number}: {level.title}.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleLevelSelect}
                className="notion-btn w-full sm:w-auto justify-center py-2 px-3"
              >
                <span>Puzzles</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTimeLimitSeconds((prev) => (prev ?? 0) + 60)
                  setRemainingSeconds(60)
                  setIsTimerPaused(false)
                  setIsTimeUp(false)
                }}
                className="notion-btn w-full sm:w-auto flex-1 justify-center py-2"
              >
                <span>+1 Min &amp; Continue</span>
              </button>

              <button
                type="button"
                onClick={handleResetDiagram}
                className="notion-btn notion-btn-primary w-full sm:w-auto flex-1 justify-center py-2"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Visual Cheatsheet Modal */}
      <UmlCheatsheetModal
        isOpen={showCheatsheet}
        onClose={() => setShowCheatsheet(false)}
        defaultDiagramType={level.diagramType}
      />
    </div>
  )
}
