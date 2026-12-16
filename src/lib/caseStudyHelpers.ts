import type {
  CaseStudy,
  CaseStudyDiagramSpec,
  CaseStudyProgress,
} from '../types/caseStudy'
import type { PuzzleDiagramType } from '../types/game'

export function isMultiDiagramCaseStudy(cs: CaseStudy): boolean {
  return Array.isArray(cs.diagrams) && cs.diagrams.length > 1
}

export function getCaseStudyDiagrams(cs: CaseStudy): CaseStudyDiagramSpec[] {
  if (Array.isArray(cs.diagrams) && cs.diagrams.length > 0) {
    return cs.diagrams
  }
  return [
    {
      diagramType: cs.diagramType,
      statement: cs.statement,
      scopeNote: cs.scopeNote,
      deliverables: cs.deliverables,
      hints: cs.hints,
      concepts: cs.concepts,
      relationships: cs.relationships,
      referenceSolution: cs.referenceSolution,
    },
  ]
}

export function getCaseStudyDiagramTypes(cs: CaseStudy): PuzzleDiagramType[] {
  return getCaseStudyDiagrams(cs).map((d) => d.diagramType)
}

export function getCaseStudyStorageKey(
  cs: CaseStudy,
  diagramType: PuzzleDiagramType
): string {
  if (!isMultiDiagramCaseStudy(cs)) {
    return cs.id
  }
  return `${cs.id}::${diagramType}`
}

export function resolveCaseStudyForDiagram(
  cs: CaseStudy,
  requestedType?: PuzzleDiagramType
): CaseStudy {
  const diagrams = getCaseStudyDiagrams(cs)
  const chosen =
    (requestedType && diagrams.find((d) => d.diagramType === requestedType)) ||
    diagrams[0]

  return {
    ...cs,
    diagramType: chosen.diagramType,
    statement: chosen.statement ?? cs.statement,
    scopeNote: chosen.scopeNote ?? cs.scopeNote,
    deliverables: chosen.deliverables,
    hints: chosen.hints,
    concepts: chosen.concepts,
    relationships: chosen.relationships,
    referenceSolution: chosen.referenceSolution,
  }
}

export function getCaseStudyCompletionSummary(
  cs: CaseStudy,
  allProgress: Record<string, CaseStudyProgress>
): {
  completedDiagrams: number
  totalDiagrams: number
  isFullyCompleted: boolean
  bestScore: number | null
} {
  const diagrams = getCaseStudyDiagrams(cs)
  if (diagrams.length <= 1) {
    const p = allProgress[cs.id]
    return {
      completedDiagrams: p?.completed ? 1 : 0,
      totalDiagrams: 1,
      isFullyCompleted: Boolean(p?.completed),
      bestScore: p ? p.bestScore : null,
    }
  }

  let completedDiagrams = 0
  let bestScore: number | null = null
  for (const d of diagrams) {
    const p = allProgress[getCaseStudyStorageKey(cs, d.diagramType)]
    if (p?.completed) completedDiagrams += 1
    if (p && (bestScore === null || p.bestScore > bestScore)) {
      bestScore = p.bestScore
    }
  }

  return {
    completedDiagrams,
    totalDiagrams: diagrams.length,
    isFullyCompleted: completedDiagrams === diagrams.length,
    bestScore,
  }
}
