import React, {
  useState,
  useCallback,
  useRef,
  useEffect,
} from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  reconnectEdge,
  useReactFlow,
  useStoreApi,
  ReactFlowProvider,
  ViewportPortal,
  BackgroundVariant,
  SelectionMode,
  ConnectionMode,
  ConnectionLineType,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type OnSelectionChangeParams,
  type OnNodeDrag,
  type FinalConnectionState,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { motion, AnimatePresence } from 'motion/react'
import {
  AlertCircle,
  X,
  Check,
} from 'lucide-react'

import { UmlMarkers } from '../canvas/UmlMarkers'
import { UML_NODE_TYPES, UML_EDGE_TYPES } from '../canvas/nodeRegistry'
import {
  getNodeDimensions,
  expandIdsWithBoundaryChildren,
} from './canvasHelpers'
import { getDefaultNodeBox, buildInitialNodeData } from './nodeFactory'
import { buildStudioCommands } from './buildStudioCommands'
import {
  QuickCreatePreview,
  parseHandleDir,
  getTargetOptionsForDirection,
  computeQuickCreatePlacement,
  type QuickCreateDirection,
} from './QuickCreate'
import { StudioToolbar } from './StudioToolbar'
import { StudioBottomDock } from './StudioBottomDock'
import { StudioInspector } from './StudioInspector'
import { CommandPalette } from './CommandPalette'
import { ShortcutsModal } from './ShortcutsModal'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import {
  CanvasContextMenu,
  ContextMenuItem,
  ContextMenuDivider,
} from './CanvasContextMenu'
import { DropCreateMenu } from './DropCreateMenu'
import { DIAGRAM_TEMPLATES } from '../../data/templates'
import {
  exportDiagramImage,
  computeExportDimensions,
  exportDiagramAsJson,
  copyDiagramAsPngToClipboard,
  generatePlantUml,
  generateMermaid,
  downloadTextFile,
  type ExportFormat,
  type ExportBoundary,
  type ExportResolution,
  type ExportBackground,
  type ExportCustomRect,
} from '../../lib/exportDiagram'
import {
  formatLabelCase,
  LABEL_CASE_OPTIONS,
  type LabelCaseMode,
} from '../../lib/labelCasing'
import { ExportDiagramModal } from './ExportDiagramModal'
import {
  getDiagramDraft,
  saveDiagramDraft,
  getLastActiveDiagramId,
  listDiagramSnapshots,
  saveDiagramSnapshot,
  type DiagramDraft,
  type DiagramSnapshot,
  type DiagramType,
} from '../../lib/diagramStorage'
import { createShareFn } from '../../lib/shareServer'
import {
  getAllowedRelationshipTypes,
  inferRelationshipType,
  validateUmlConnection,
} from '../../lib/umlValidation'
import { computeTidyLayout, computeTidyEdges } from '../../lib/tidyLayout'
import {
  toSourceHandleId,
  toTargetHandleId,
  getFloatingEdgeParams,
} from '../../lib/floatingEdges'
import type {
  UmlRelationshipType,
  UmlNodeData,
  UmlEdgeData,
} from '../../types/game'

interface HistorySnapshot {
  nodes: Node[]
  edges: Edge[]
}

export type AlignmentMode =
  | 'horizontal-row'
  | 'vertical-column'
  | 'align-left'
  | 'align-center-x'
  | 'align-right'
  | 'align-top'
  | 'align-center-y'
  | 'align-bottom'
  | 'distribute-horizontal'
  | 'distribute-vertical'

interface AlignmentGuides {
  vertical: { x: number; y1: number; y2: number } | null
  horizontal: { y: number; x1: number; x2: number } | null
}

interface DropCreateMenuState {
  sourceNodeId: string
  sourceNodeType: string
  clientX: number
  clientY: number
  flowX: number
  flowY: number
}

interface EdgeContextMenuState {
  edgeId: string
  clientX: number
  clientY: number
}

interface NodeContextMenuState {
  nodeId: string
  clientX: number
  clientY: number
}

interface PaneContextMenuState {
  clientX: number
  clientY: number
  flowX: number
  flowY: number
}

const MULTI_SELECTION_KEY_CODES = ['Meta', 'Control', 'Shift']

export interface StudioCanvasPuzzleProps {
  initialNodes: Node[]
  initialEdges: Edge[]
  diagramType?: DiagramType
  title?: string
  resetKey?: string | number
  onDiagramChange?: (nodes: Node[], edges: Edge[]) => void
  customHeader?: React.ReactNode
  leftSidebar?: React.ReactNode
  hideInspector?: boolean
  collapseInspectorByDefault?: boolean
  emptyStateHint?: React.ReactNode
  highlightedNodeIds?: string[]
  onSaveCopyToWorkspace?: () => void
}

interface StudioCanvasProps {
  diagramId?: string
  puzzle?: StudioCanvasPuzzleProps
}

function StudioCanvasInner({ diagramId, puzzle }: StudioCanvasProps) {
  const reactFlowInstance = useReactFlow()
  const storeApi = useStoreApi()
  const canvasRef = useRef<HTMLDivElement>(null)

  const isPuzzleMode = Boolean(puzzle)

  // Resolve active diagram draft ID
  const activeDraftId = diagramId || getLastActiveDiagramId()
  const initialDraft = isPuzzleMode ? null : getDiagramDraft(activeDraftId)

  const defaultTemplate = DIAGRAM_TEMPLATES[1]

  const [title, setTitle] = useState<string>(
    puzzle?.title || initialDraft?.title || defaultTemplate.name
  )
  const [diagramType, setDiagramType] = useState<DiagramType>(
    puzzle?.diagramType || initialDraft?.type || 'use_case'
  )
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(
    puzzle?.initialNodes || initialDraft?.nodes || defaultTemplate.nodes
  )
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(
    puzzle?.initialEdges || initialDraft?.edges || defaultTemplate.edges
  )

  // Default routing style for edges ('straight' | 'orthogonal' | 'bezier')
  const getDefaultRoutingForType = (
    dt?: DiagramType
  ): 'straight' | 'orthogonal' | 'bezier' =>
    dt === 'dfd' || dt === 'er' || dt === 'class' ? 'orthogonal' : 'straight'

  const [defaultRoutingStyle, setDefaultRoutingStyle] = useState<
    'straight' | 'orthogonal' | 'bezier'
  >(() =>
    getDefaultRoutingForType(
      puzzle?.diagramType || initialDraft?.type || 'use_case'
    )
  )

  // Modals & floating menus
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false)
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false)
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string
    description: string
    confirmLabel: string
    variant: 'danger' | 'default'
    onConfirm: () => void
  } | null>(null)
  const [dropCreateMenu, setDropCreateMenu] =
    useState<DropCreateMenuState | null>(null)
  const [edgeContextMenu, setEdgeContextMenu] =
    useState<EdgeContextMenuState | null>(null)
  const [nodeContextMenu, setNodeContextMenu] =
    useState<NodeContextMenuState | null>(null)
  const [paneContextMenu, setPaneContextMenu] =
    useState<PaneContextMenuState | null>(null)
  const [showGrid, setShowGrid] = useState(true)
  const [snapToGrid, setSnapToGrid] = useState(false)
  const [snapObjects, setSnapObjects] = useState(true)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [isSharing, setIsSharing] = useState(false)
  const contextMenuTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastContextMenuCloseAtRef = useRef(0)

  // Version history snapshots
  const [snapshots, setSnapshots] = useState<DiagramSnapshot[]>(() =>
    listDiagramSnapshots(activeDraftId)
  )

  // Selection states
  const [selectedNodes, setSelectedNodes] = useState<Node[]>([])
  const [selectedEdges, setSelectedEdges] = useState<Edge[]>([])
  const [isInspectorOpen, setIsInspectorOpen] = useState(() => {
    if (puzzle?.collapseInspectorByDefault) return false
    return typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  })
  const [isSaved, setIsSaved] = useState(true)

  // Export modal & boundary selection states
  const [showExportModal, setShowExportModal] = useState(false)
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png')
  const [exportPixelRatio, setExportPixelRatio] = useState<ExportResolution>(2)
  const [exportQuality, setExportQuality] = useState(0.95)
  const [exportBoundary, setExportBoundary] = useState<ExportBoundary>('all')
  const [exportPadding, setExportPadding] = useState(40)
  const [exportBackground, setExportBackground] = useState<ExportBackground>('theme')
  const [customExportBounds, setCustomExportBounds] = useState<ExportCustomRect | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [isDrawingExportBoundary, setIsDrawingExportBoundary] = useState(false)
  const [exportDragRect, setExportDragRect] = useState<{
    startX: number
    startY: number
    currentX: number
    currentY: number
  } | null>(null)

  useEffect(() => {
    if (!isDrawingExportBoundary) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportDragRect(null)
        setIsDrawingExportBoundary(false)
        setShowExportModal(true)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isDrawingExportBoundary])

  useEffect(() => {
    if (!puzzle?.collapseInspectorByDefault) return
    const hasSelection = selectedNodes.length > 0 || selectedEdges.length > 0
    setIsInspectorOpen(hasSelection)
  }, [puzzle?.collapseInspectorByDefault, selectedNodes.length, selectedEdges.length])

  // Robust Undo / Redo history refs
  const pastRef = useRef<HistorySnapshot[]>([])
  const futureRef = useRef<HistorySnapshot[]>([])
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)

  // Pre-drag snapshot ref so dragging/moving nodes records the exact pre-move state for Undo
  const dragStartSnapshotRef = useRef<HistorySnapshot | null>(null)

  // Clipboard for Cmd+C and Cmd+V
  const clipboardRef = useRef<{ nodes: Node[]; edges: Edge[] } | null>(null)

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg)
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev))
    }, 2200)
  }, [])

  // Helper: push snapshot of current state before a mutation
  const pushSnapshot = useCallback(() => {
    pastRef.current.push({
      nodes: JSON.parse(JSON.stringify(nodes)),
      edges: JSON.parse(JSON.stringify(edges)),
    })
    if (pastRef.current.length > 60) {
      pastRef.current.shift()
    }
    futureRef.current = []
    setCanUndo(true)
    setCanRedo(false)
  }, [nodes, edges])

  // Undo execution
  const handleUndo = useCallback(() => {
    if (pastRef.current.length === 0) return

    const previous = pastRef.current.pop()
    if (!previous) return

    futureRef.current.unshift({
      nodes: JSON.parse(JSON.stringify(nodes)),
      edges: JSON.parse(JSON.stringify(edges)),
    })

    setNodes(previous.nodes)
    setEdges(previous.edges)
    setCanUndo(pastRef.current.length > 0)
    setCanRedo(true)
  }, [nodes, edges, setNodes, setEdges])

  // Redo execution
  const handleRedo = useCallback(() => {
    if (futureRef.current.length === 0) return

    const next = futureRef.current.shift()
    if (!next) return

    pastRef.current.push({
      nodes: JSON.parse(JSON.stringify(nodes)),
      edges: JSON.parse(JSON.stringify(edges)),
    })

    setNodes(next.nodes)
    setEdges(next.edges)
    setCanUndo(true)
    setCanRedo(futureRef.current.length > 0)
  }, [nodes, edges, setNodes, setEdges])

  // Save a version snapshot
  const handleSaveSnapshot = useCallback(
    (label = 'Snapshot') => {
      const updated = saveDiagramSnapshot(activeDraftId, label, nodes, edges)
      setSnapshots(updated)
      if (label === 'Manual Checkpoint') {
        showToast('Snapshot saved to Version History')
      }
    },
    [activeDraftId, nodes, edges, showToast]
  )

  // Restore a version snapshot with Undo support
  const handleRestoreSnapshot = useCallback(
    (snap: DiagramSnapshot) => {
      pushSnapshot()
      setNodes(JSON.parse(JSON.stringify(snap.nodes)))
      setEdges(JSON.parse(JSON.stringify(snap.edges)))
      showToast(`Restored "${snap.label}"`)
    },
    [pushSnapshot, setNodes, setEdges, showToast]
  )

  // Copy handler
  const handleCopy = useCallback(() => {
    const selNodes = nodes.filter((n) => n.selected)
    if (selNodes.length === 0) return

    const selNodeIds = new Set(selNodes.map((n) => n.id))
    const selEdges = edges.filter(
      (e) => selNodeIds.has(e.source) && selNodeIds.has(e.target)
    )

    clipboardRef.current = {
      nodes: JSON.parse(JSON.stringify(selNodes)),
      edges: JSON.parse(JSON.stringify(selEdges)),
    }
  }, [nodes, edges])

  // Paste handler
  const handlePaste = useCallback(() => {
    if (!clipboardRef.current || clipboardRef.current.nodes.length === 0) return

    pushSnapshot()

    const idMap = new Map<string, string>()
    const newNodes: Node[] = []
    const timestamp = Date.now()

    clipboardRef.current.nodes.forEach((node, idx) => {
      const newId = `${node.type}-${timestamp}-${idx}`
      idMap.set(node.id, newId)
      newNodes.push({
        ...node,
        id: newId,
        position: {
          x: node.position.x + 35,
          y: node.position.y + 35,
        },
        selected: true,
        data: {
          ...node.data,
          autoFocusEdit: false,
        },
      })
    })

    const newEdges: Edge[] = []
    clipboardRef.current.edges.forEach((edge, idx) => {
      const newSource = idMap.get(edge.source)
      const newTarget = idMap.get(edge.target)
      if (newSource && newTarget) {
        newEdges.push({
          ...edge,
          id: `edge-${timestamp}-${idx}`,
          source: newSource,
          target: newTarget,
          selected: true,
        })
      }
    })

    // Advance clipboard positions so consecutive pastes tile
    clipboardRef.current.nodes.forEach((n) => {
      n.position.x += 35
      n.position.y += 35
    })

    setNodes((nds) => [
      ...nds.map((n) => ({ ...n, selected: false })),
      ...newNodes,
    ])
    setEdges((eds) => [
      ...eds.map((e) => ({ ...e, selected: false })),
      ...newEdges,
    ])
  }, [pushSnapshot, setNodes, setEdges])

  // When diagramId or puzzle resetKey changes, load new draft or reset puzzle
  useEffect(() => {
    if (puzzle) {
      setTitle(puzzle.title || 'Puzzle')
      setDiagramType(puzzle.diagramType || 'use_case')
      setDefaultRoutingStyle(
        getDefaultRoutingForType(puzzle.diagramType || 'use_case')
      )
      setNodes(puzzle.initialNodes)
      setEdges(puzzle.initialEdges)
      pastRef.current = []
      futureRef.current = []
      setCanUndo(false)
      setCanRedo(false)
      setSelectedNodes([])
      setSelectedEdges([])
      setTimeout(() => {
        reactFlowInstance.fitView({ padding: 0.2, maxZoom: 1 })
      }, 50)
      return
    }

    const draft = getDiagramDraft(activeDraftId)
    if (draft) {
      setTitle(draft.title)
      setDiagramType(draft.type || 'use_case')
      setDefaultRoutingStyle(getDefaultRoutingForType(draft.type || 'use_case'))
      setNodes(draft.nodes)
      setEdges(draft.edges)
      pastRef.current = []
      futureRef.current = []
      setCanUndo(false)
      setCanRedo(false)
      setSelectedNodes([])
      setSelectedEdges([])
      setSnapshots(listDiagramSnapshots(activeDraftId))
      setTimeout(() => {
        reactFlowInstance.fitView({ padding: 0.2, maxZoom: 1 })
      }, 50)
    }
  }, [activeDraftId, isPuzzleMode, puzzle?.resetKey, setNodes, setEdges, reactFlowInstance])

  const onDiagramChangeRef = useRef(puzzle?.onDiagramChange)
  onDiagramChangeRef.current = puzzle?.onDiagramChange

  // Notify puzzle host when nodes/edges change
  useEffect(() => {
    if (!isPuzzleMode) return
    onDiagramChangeRef.current?.(nodes, edges)
  }, [isPuzzleMode, nodes, edges])

  // Auto-save to diagram draft storage + periodic version history snapshots
  const lastSnapshotTimeRef = useRef<number>(Date.now())
  useEffect(() => {
    if (isPuzzleMode) return
    setIsSaved(false)
    const timeout = setTimeout(() => {
      try {
        const existing = getDiagramDraft(activeDraftId)
        const updatedDraft: DiagramDraft = {
          id: activeDraftId,
          title,
          type: existing?.type || 'use_case',
          createdAt: existing?.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          nodes,
          edges,
        }
        saveDiagramDraft(updatedDraft)
        setIsSaved(true)

        // Save an automatic version history snapshot every 45 seconds of active editing
        const now = Date.now()
        if (now - lastSnapshotTimeRef.current > 45000 && nodes.length > 0) {
          lastSnapshotTimeRef.current = now
          const updatedSnaps = saveDiagramSnapshot(
            activeDraftId,
            'Autosave',
            nodes,
            edges
          )
          setSnapshots(updatedSnaps)
        }
      } catch (err) {
        console.warn('Failed to save diagram draft', err)
      }
    }, 450)

    return () => clearTimeout(timeout)
  }, [isPuzzleMode, activeDraftId, title, nodes, edges])

  // Close floating menus on outside pointerdown
  useEffect(() => {
    if (
      !dropCreateMenu &&
      !edgeContextMenu &&
      !nodeContextMenu &&
      !paneContextMenu
    )
      return
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('.floating-context-menu')) return
      lastContextMenuCloseAtRef.current = Date.now()
      setDropCreateMenu(null)
      setEdgeContextMenu(null)
      setNodeContextMenu(null)
      setPaneContextMenu(null)
    }
    window.addEventListener('pointerdown', handlePointerDown, true)
    return () =>
      window.removeEventListener('pointerdown', handlePointerDown, true)
  }, [dropCreateMenu, edgeContextMenu, nodeContextMenu, paneContextMenu])

  // System Boundary Contained Children Drag Logic
  const draggingBoundaryChildrenRef = useRef<{
    boundaryId: string
    childInitialPositions: Map<string, { x: number; y: number }>
    boundaryStartPos: { x: number; y: number }
  } | null>(null)

  // Smart alignment guides ON by default; holding Shift temporarily disables snapping
  const shiftKeyPressedRef = useRef(false)
  const [isShiftPressed, setIsShiftPressed] = useState(false)
  const [alignmentGuides, setAlignmentGuides] = useState<AlignmentGuides>({
    vertical: null,
    horizontal: null,
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        if (!shiftKeyPressedRef.current) {
          shiftKeyPressedRef.current = true
          setIsShiftPressed(true)
        }
        setAlignmentGuides({ vertical: null, horizontal: null })
        setHoveredHandle(null)
      } else if (e.key === 'Meta' || e.key === 'Control') {
        setHoveredHandle(null)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        if (shiftKeyPressedRef.current) {
          shiftKeyPressedRef.current = false
          setIsShiftPressed(false)
        }
      }
    }
    const onBlur = () => {
      shiftKeyPressedRef.current = false
      setIsShiftPressed(false)
      setAlignmentGuides({ vertical: null, horizontal: null })
      if (storeApi.getState().multiSelectionActive) {
        storeApi.setState({ multiSelectionActive: false })
      }
    }
    const onVisibilityChange = () => {
      if (document.hidden) {
        onBlur()
      }
    }
    const onPointerDownCapture = (e: PointerEvent) => {
      if (!e.shiftKey && !e.metaKey && !e.ctrlKey) {
        shiftKeyPressedRef.current = false
        if (storeApi.getState().multiSelectionActive) {
          storeApi.setState({ multiSelectionActive: false })
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pointerdown', onPointerDownCapture, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pointerdown', onPointerDownCapture, true)
    }
  }, [storeApi])

  // Custom onNodesChange wrapper: Snaps by default unless Shift is held
  const handleNodesChange = useCallback(
    (changes: NodeChange<Node>[]) => {
      const removedIds = new Set(
        changes
          .filter((c): c is Extract<NodeChange<Node>, { type: 'remove' }> => c.type === 'remove')
          .map((c) => c.id)
      )
      if (removedIds.size > 0) {
        const expandedIds = expandIdsWithBoundaryChildren(removedIds, nodes)
        if (expandedIds.size > removedIds.size) {
          const extraRemoves: NodeChange<Node>[] = []
          expandedIds.forEach((id) => {
            if (!removedIds.has(id)) {
              extraRemoves.push({ type: 'remove', id })
            }
          })
          setEdges((eds) =>
            eds.filter(
              (e) => !expandedIds.has(e.source) && !expandedIds.has(e.target)
            )
          )
          onNodesChange([...changes, ...extraRemoves])
          return
        }
      }

      const posChanges = changes.filter(
        (c): c is Extract<NodeChange<Node>, { type: 'position' }> =>
          c.type === 'position' && Boolean(c.position)
      )
      const isActivelyDragging = posChanges.some((c) => Boolean(c.dragging))

      const dragEnded = changes.some(
        (c) => c.type === 'position' && c.dragging === false
      )

      if (dragEnded) {
        setAlignmentGuides({ vertical: null, horizontal: null })
      }

      let finalChanges: NodeChange<Node>[] = changes

      // Snapping is ON by default; holding Shift or toggling Snap objects disables snapping
      if (posChanges.length > 0 && snapObjects && !shiftKeyPressedRef.current) {
        const primaryChange = posChanges[0]
        const draggedNode = nodes.find((n) => n.id === primaryChange.id)

        if (
          draggedNode &&
          draggedNode.type !== 'boundary' &&
          primaryChange.position
        ) {
          const { w: nw, h: nh } = getNodeDimensions(draggedNode)
          const rawX = primaryChange.position.x
          const rawY = primaryChange.position.y

          const nLeft = rawX
          const nCenterX = rawX + nw / 2
          const nRight = rawX + nw

          const nTop = rawY
          const nCenterY = rawY + nh / 2
          const nBottom = rawY + nh

          const SNAP_THRESHOLD = 10
          let bestDx: number | null = null
          let bestAbsDx = SNAP_THRESHOLD
          let vGuide: AlignmentGuides['vertical'] = null

          let bestDy: number | null = null
          let bestAbsDy = SNAP_THRESHOLD
          let hGuide: AlignmentGuides['horizontal'] = null

          const draggingIds = new Set(posChanges.map((c) => c.id))

          for (const other of nodes) {
            if (
              draggingIds.has(other.id) ||
              other.selected ||
              other.type === 'boundary' ||
              other.hidden
            ) {
              continue
            }

            const { w: ow, h: oh } = getNodeDimensions(other)
            const oLeft = other.position.x
            const oCenterX = other.position.x + ow / 2
            const oRight = other.position.x + ow

            const oTop = other.position.y
            const oCenterY = other.position.y + oh / 2
            const oBottom = other.position.y + oh

            // X-axis alignment candidates (vertical guide line)
            const xPairs = [
              { diff: oCenterX - nCenterX, guideX: oCenterX },
              { diff: oLeft - nLeft, guideX: oLeft },
              { diff: oRight - nRight, guideX: oRight },
            ]

            for (const pair of xPairs) {
              const absDiff = Math.abs(pair.diff)
              if (absDiff < bestAbsDx) {
                bestAbsDx = absDiff
                bestDx = pair.diff
                vGuide = {
                  x: pair.guideX,
                  y1: Math.min(nTop, oTop) - 24,
                  y2: Math.max(nBottom, oBottom) + 24,
                }
              }
            }

            // Y-axis alignment candidates (horizontal guide line)
            const yPairs = [
              { diff: oCenterY - nCenterY, guideY: oCenterY },
              { diff: oTop - nTop, guideY: oTop },
              { diff: oBottom - nBottom, guideY: oBottom },
            ]

            for (const pair of yPairs) {
              const absDiff = Math.abs(pair.diff)
              if (absDiff < bestAbsDy) {
                bestAbsDy = absDiff
                bestDy = pair.diff
                hGuide = {
                  y: pair.guideY,
                  x1: Math.min(nLeft, oLeft) - 24,
                  x2: Math.max(nRight, oRight) + 24,
                }
              }
            }
          }

          if (isActivelyDragging) {
            setAlignmentGuides({ vertical: vGuide, horizontal: hGuide })
          }

          if (bestDx !== null || bestDy !== null) {
            const snappedChanges = changes.map((c) => {
              if (c.type === 'position' && c.position) {
                return {
                  ...c,
                  position: {
                    x:
                      bestDx !== null
                        ? c.position.x + bestDx
                        : Math.round(c.position.x),
                    y:
                      bestDy !== null
                        ? c.position.y + bestDy
                        : Math.round(c.position.y),
                  },
                }
              }
              return c
            })
            finalChanges = snappedChanges
          }
        }
      } else if (isActivelyDragging && shiftKeyPressedRef.current) {
        setAlignmentGuides({ vertical: null, horizontal: null })
      }

      // Keep edge waypoints moving with dragged nodes instead of staying pinned in place
      const finalPosChanges = finalChanges.filter(
        (c): c is Extract<NodeChange<Node>, { type: 'position' }> =>
          c.type === 'position' && Boolean(c.position)
      )
      if (finalPosChanges.length > 0) {
        const nodePosById = new Map(nodes.map((n) => [n.id, n.position]))
        const deltas = new Map<string, { dx: number; dy: number }>()
        for (const pc of finalPosChanges) {
          const prev = nodePosById.get(pc.id)
          if (!prev || !pc.position) continue
          const dx = pc.position.x - prev.x
          const dy = pc.position.y - prev.y
          if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
            deltas.set(pc.id, { dx, dy })
          }
        }
        if (deltas.size > 0) {
          setEdges((eds) => {
            let changed = false
            const next = eds.map((ed) => {
              const wps = ed.data?.waypoints as
                | Array<{ x: number; y: number }>
                | undefined
              if (!Array.isArray(wps) || wps.length === 0) return ed
              const sDelta = deltas.get(ed.source)
              const tDelta = deltas.get(ed.target)
              if (!sDelta && !tDelta) return ed
              changed = true
              if (sDelta && tDelta) {
                const dx = (sDelta.dx + tDelta.dx) / 2
                const dy = (sDelta.dy + tDelta.dy) / 2
                return {
                  ...ed,
                  data: {
                    ...ed.data,
                    waypoints: wps.map((p) => ({ x: p.x + dx, y: p.y + dy })),
                  },
                }
              }
              if (ed.data?.autoWaypoints) {
                const nextData = { ...ed.data }
                delete nextData.waypoints
                delete nextData.autoWaypoints
                return { ...ed, data: nextData }
              }
              const d = sDelta || tDelta!
              return {
                ...ed,
                data: {
                  ...ed.data,
                  waypoints: wps.map((p) => ({
                    x: p.x + d.dx * 0.5,
                    y: p.y + d.dy * 0.5,
                  })),
                },
              }
            })
            return changed ? next : eds
          })
        }
      }

      onNodesChange(finalChanges)
    },
    [nodes, onNodesChange, setEdges]
  )

  const onNodeDragStart: OnNodeDrag<Node> = useCallback(
    (event, node) => {
      shiftKeyPressedRef.current = Boolean(
        (event as unknown as MouseEvent)?.shiftKey
      )
      // Capture pre-drag state for rock-solid move undo
      dragStartSnapshotRef.current = {
        nodes: JSON.parse(JSON.stringify(nodes)),
        edges: JSON.parse(JSON.stringify(edges)),
      }

      if (node.type === 'boundary') {
        const bWidth = (node.data?.width as number) || 440
        const bHeight = (node.data?.height as number) || 380
        const bx1 = node.position.x
        const by1 = node.position.y
        const bx2 = bx1 + bWidth
        const by2 = by1 + bHeight

        const childMap = new Map<string, { x: number; y: number }>()

        nodes.forEach((n) => {
          if (n.id === node.id || n.type === 'boundary') return
          const nw = n.measured?.width ?? 120
          const nh = n.measured?.height ?? 60
          const cx = n.position.x + nw / 2
          const cy = n.position.y + nh / 2

          if (cx >= bx1 && cx <= bx2 && cy >= by1 && cy <= by2) {
            childMap.set(n.id, { x: n.position.x, y: n.position.y })
          }
        })

        draggingBoundaryChildrenRef.current = {
          boundaryId: node.id,
          childInitialPositions: childMap,
          boundaryStartPos: { x: node.position.x, y: node.position.y },
        }
      } else {
        draggingBoundaryChildrenRef.current = null
      }
    },
    [nodes, edges]
  )

  const onNodeDrag: OnNodeDrag<Node> = useCallback(
    (event, node) => {
      shiftKeyPressedRef.current = Boolean(
        (event as unknown as MouseEvent)?.shiftKey
      )
      if (
        node.type === 'boundary' &&
        draggingBoundaryChildrenRef.current &&
        draggingBoundaryChildrenRef.current.boundaryId === node.id
      ) {
        const { boundaryStartPos, childInitialPositions } =
          draggingBoundaryChildrenRef.current
        const dx = node.position.x - boundaryStartPos.x
        const dy = node.position.y - boundaryStartPos.y

        setNodes((nds) =>
          nds.map((n) => {
            const init = childInitialPositions.get(n.id)
            if (init) {
              return {
                ...n,
                position: {
                  x: Math.round(init.x + dx),
                  y: Math.round(init.y + dy),
                },
              }
            }
            return n
          })
        )
      }
    },
    [setNodes]
  )

  const onNodeDragStop: OnNodeDrag<Node> = useCallback(
    (_event, _node) => {
      draggingBoundaryChildrenRef.current = null
      setAlignmentGuides({ vertical: null, horizontal: null })

      // Clear boundary hover highlight
      setNodes((nds) =>
        nds.map((n) =>
          n.type === 'boundary' && n.data?.isHoveredByDrag
            ? { ...n, data: { ...n.data, isHoveredByDrag: false } }
            : n
        )
      )

      // Push pre-drag snapshot if any node actually moved
      if (dragStartSnapshotRef.current) {
        const pre = dragStartSnapshotRef.current
        const moved = pre.nodes.some((pn) => {
          const cur = nodes.find((cn) => cn.id === pn.id)
          return (
            cur &&
            (Math.round(cur.position.x) !== Math.round(pn.position.x) ||
              Math.round(cur.position.y) !== Math.round(pn.position.y))
          )
        })
        if (moved) {
          pastRef.current.push(pre)
          if (pastRef.current.length > 60) {
            pastRef.current.shift()
          }
          futureRef.current = []
          setCanUndo(true)
          setCanRedo(false)
        }
        dragStartSnapshotRef.current = null
      }
    },
    [nodes, setNodes]
  )

  // Add Node helper: auto-drops at visible viewport center (avoiding overlap) or at explicit drag-drop position
  const handleAddNode = useCallback(
    (
      type:
        | 'actor'
        | 'useCase'
        | 'boundary'
        | 'note'
        | 'erEntity'
        | 'umlClass'
        | 'dfdProcess'
        | 'dfdDataStore'
        | 'dfdExternalEntity',
      options?: {
        actorType?: 'primary' | 'secondary' | 'system'
        position?: { x: number; y: number }
        autoFocusEdit?: boolean
        label?: string
      }
    ) => {
      pushSnapshot()
      const id = `${type}-${Date.now()}`
      const { w: nodeW, h: nodeH } = getDefaultNodeBox(type)

      let posX: number
      let posY: number

      if (options?.position) {
        posX = options.position.x
        posY = options.position.y
      } else {
        // Compute exact center of the visible canvas container
        const rect = canvasRef.current?.getBoundingClientRect()
        const centerClientX = rect
          ? rect.left + rect.width / 2
          : window.innerWidth / 2
        const centerClientY = rect
          ? rect.top + rect.height / 2
          : window.innerHeight / 2

        const flowCenter = reactFlowInstance.screenToFlowPosition({
          x: centerClientX,
          y: centerClientY,
        })

        // Place actors slightly to the left of center by default, useCases at center
        posX =
          type === 'actor'
            ? flowCenter.x - nodeW / 2 - 180
            : flowCenter.x - nodeW / 2
        posY = flowCenter.y - nodeH / 2

        // Step diagonally if another node of the same/solid layer is already at this spot
        let attempts = 0
        while (
          attempts < 12 &&
          nodes.some(
            (n) =>
              n.type !== 'boundary' &&
              Math.abs(n.position.x - posX) < 42 &&
              Math.abs(n.position.y - posY) < 42
          )
        ) {
          posX += 32
          posY += 32
          attempts++
        }
      }

      const initialData = buildInitialNodeData(type, diagramType, nodes, options)

      const newNode: Node = {
        id,
        type,
        position: { x: Math.round(posX), y: Math.round(posY) },
        selected: true,
        data: initialData as unknown as Record<string, unknown>,
        zIndex: type === 'boundary' ? 1 : 10,
      }

      setNodes((nds) => [
        ...nds.map((n) => ({ ...n, selected: false })),
        newNode,
      ])
      setEdges((eds) => eds.map((e) => ({ ...e, selected: false })))
      return newNode
    },
    [reactFlowInstance, nodes, pushSnapshot, setNodes, setEdges]
  )

  // Create & connect next element (triggered by Tab key or Drop-on-Empty-Canvas menu)
  const createConnectedElement = useCallback(
    (
      sourceNodeId: string,
      targetType:
        | 'useCase'
        | 'actor'
        | 'note'
        | 'erEntity'
        | 'umlClass'
        | 'dfdProcess'
        | 'dfdDataStore'
        | 'dfdExternalEntity',
      relationshipType: UmlRelationshipType,
      flowPos?: { x: number; y: number },
      exactTopLeft?: boolean,
      boundaryResize?: { id: string; width: number; height: number }
    ) => {
      const sourceNode = nodes.find((n) => n.id === sourceNodeId)
      if (!sourceNode) return

      pushSnapshot()
      const timestamp = Date.now()
      const newNodeId = `${targetType}-${timestamp}`

      const { w: sw, h: sh } = getNodeDimensions(sourceNode)
      const defaultPos =
        sourceNode.type === 'actor'
          ? {
            x: Math.round(sourceNode.position.x + sw + 130),
            y: Math.round(sourceNode.position.y + sh / 2 - 34),
          }
          : {
            x: Math.round(sourceNode.position.x + sw + 110),
            y: Math.round(sourceNode.position.y),
          }

      const pos = flowPos
        ? exactTopLeft
          ? { x: Math.round(flowPos.x), y: Math.round(flowPos.y) }
          : { x: Math.round(flowPos.x - 70), y: Math.round(flowPos.y - 32) }
        : defaultPos

      const newNodeData: UmlNodeData =
        targetType === 'actor'
          ? {
            nodeType: 'actor',
            label: 'Actor',
            actorType: 'primary',
            autoFocusEdit: true,
          }
          : targetType === 'note'
            ? {
              nodeType: 'note',
              label: 'Note',
              description: 'Constraint',
              autoFocusEdit: true,
            }
            : targetType === 'erEntity'
              ? {
                nodeType: 'erEntity',
                label: 'NewEntity',
                width: 230,
                attributes: [
                  {
                    id: `attr-${timestamp}-1`,
                    name: 'id',
                    dataType: 'uuid',
                    isPrimaryKey: true,
                  },
                  {
                    id: `attr-${timestamp}-2`,
                    name: 'name',
                    dataType: 'varchar',
                  },
                ],
                autoFocusEdit: true,
              }
              : targetType === 'umlClass'
                ? {
                  nodeType: 'umlClass',
                  label: 'NewClass',
                  width: 230,
                  classKind: 'class',
                  classAttributes: [
                    {
                      id: `attr-${timestamp}-1`,
                      visibility: '-',
                      name: 'id',
                      type: 'String',
                    },
                  ],
                  classMethods: [
                    {
                      id: `meth-${timestamp}-1`,
                      visibility: '+',
                      name: 'execute',
                      params: '',
                      returnType: '',
                    },
                  ],
                  autoFocusEdit: true,
                }
                : targetType === 'dfdProcess'
                  ? {
                    nodeType: 'dfdProcess',
                    label: 'Process',
                    processNumber: `${nodes.filter((n) => n.type === 'dfdProcess').length + 1}.0`,
                    autoFocusEdit: true,
                  }
                  : targetType === 'dfdDataStore'
                    ? {
                      nodeType: 'dfdDataStore',
                      label: 'Data Store',
                      dataStoreId: `D${nodes.filter((n) => n.type === 'dfdDataStore').length + 1}`,
                      autoFocusEdit: true,
                    }
                    : targetType === 'dfdExternalEntity'
                      ? {
                        nodeType: 'dfdExternalEntity',
                        label: 'External Entity',
                        autoFocusEdit: true,
                      }
                      : {
                        nodeType: 'useCase',
                        label: 'New Use Case',
                        autoFocusEdit: true,
                      }

      const newNode: Node = {
        id: newNodeId,
        type: targetType,
        position: pos,
        selected: true,
        data: newNodeData as unknown as Record<string, unknown>,
        zIndex: 10,
      }

      const initialParams = getFloatingEdgeParams(sourceNode, newNode)
      const newEdge: Edge = {
        id: `edge-${timestamp}`,
        source: sourceNodeId,
        target: newNodeId,
        sourceHandle: toSourceHandleId(initialParams.sourcePos),
        targetHandle: toTargetHandleId(initialParams.targetPos),
        type: 'umlEdge',
        data: {
          relationshipType,
          routingStyle: defaultRoutingStyle,
          ...(relationshipType === 'er'
            ? {
              erSourceCardinality: 'one_only',
              erTargetCardinality: 'zero_or_many',
              erIdentifying: false,
            }
            : {}),
        },
      }

      setNodes((nds) => [
        ...nds.map((n) => {
          if (boundaryResize && n.id === boundaryResize.id) {
            return {
              ...n,
              selected: false,
              data: {
                ...n.data,
                width: boundaryResize.width,
                height: boundaryResize.height,
              },
            }
          }
          return { ...n, selected: false }
        }),
        newNode,
      ])
      setEdges((eds) => [
        ...eds.map((e) => ({ ...e, selected: false })),
        newEdge,
      ])
    },
    [nodes, pushSnapshot, defaultRoutingStyle, setNodes, setEdges]
  )

  // Handle Connections with automatic relationship type inference (Item 2)
  const [validationNotice, setValidationNotice] = useState<{
    message: string
    suggestedType?: UmlRelationshipType
    pendingConnection?: Connection
  } | null>(null)

  const noticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showValidationWarning = useCallback(
    (
      message: string,
      suggestedType?: UmlRelationshipType,
      pendingConnection?: Connection
    ) => {
      if (noticeTimeoutRef.current) {
        clearTimeout(noticeTimeoutRef.current)
      }
      setValidationNotice({ message, suggestedType, pendingConnection })
      noticeTimeoutRef.current = setTimeout(() => {
        setValidationNotice(null)
      }, 5500)
    },
    []
  )

  const connectedInLastAttemptRef = useRef(false)
  const isConnectingRef = useRef(false)
  const connectStartRef = useRef<{
    nodeId: string | null
    handleId: string | null
    clientX: number
    clientY: number
  } | null>(null)
  const handlePointerDownRef = useRef<{
    nodeId: string
    dir: QuickCreateDirection
    clientX: number
    clientY: number
  } | null>(null)
  const quickCreatedInPointerUpRef = useRef(false)
  const suppressNextHandleClickRef = useRef(false)
  const [hoveredHandle, setHoveredHandle] = useState<{
    nodeId: string
    dir: QuickCreateDirection
  } | null>(null)
  const [quickCreateCycleIndex, setQuickCreateCycleIndex] = useState(0)

  useEffect(() => {
    setQuickCreateCycleIndex(0)
  }, [hoveredHandle?.nodeId, hoveredHandle?.dir])

  useEffect(() => {
    if (!hoveredHandle) return
    const activeNode = nodes.find((n) => n.id === hoveredHandle.nodeId)
    if (!activeNode) return
    const opts = getTargetOptionsForDirection(
      activeNode.type,
      diagramType,
      hoveredHandle.dir
    )
    if (opts.length <= 1) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        e.preventDefault()
        e.stopPropagation()
        setQuickCreateCycleIndex((i) => (i + 1) % opts.length)
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [hoveredHandle, nodes, diagramType])

  const onConnect = useCallback(
    (params: Connection) => {
      if (params.source === params.target) return
      connectedInLastAttemptRef.current = true
      const startNodeId = connectStartRef.current?.nodeId

      // Ensure the relationship always points in the exact direction it was drawn in:
      // Drag start -> source (tail), Drag release -> target (arrowhead)
      let sourceId = params.source
      let targetId = params.target
      let sHandle = params.sourceHandle
      let tHandle = params.targetHandle

      if (startNodeId && params.target === startNodeId) {
        // React Flow inverted source and target because connection started from a 'target' handle
        sourceId = params.target
        targetId = params.source
        sHandle = params.targetHandle
        tHandle = params.sourceHandle
      } else if (startNodeId && params.source !== startNodeId) {
        sourceId = startNodeId
        targetId = params.source === startNodeId ? params.target : params.source
      }

      const sourceNode = nodes.find((n) => n.id === sourceId)
      const targetNode = nodes.find((n) => n.id === targetId)

      // Infer relationship type automatically based on source and target node types
      const inferredType: UmlRelationshipType =
        inferRelationshipType(sourceNode?.type, targetNode?.type) ||
        'association'

      const validation = validateUmlConnection(
        sourceNode,
        targetNode,
        inferredType
      )

      if (!validation.valid) {
        showValidationWarning(
          validation.reason || 'Invalid UML 2.5 relationship.',
          validation.suggestedType,
          params
        )
        return
      }

      setValidationNotice(null)
      pushSnapshot()

      if ((!sHandle || !tHandle) && sourceNode && targetNode) {
        const initialParams = getFloatingEdgeParams(
          sourceNode,
          targetNode,
          0,
          sHandle,
          tHandle
        )
        if (!sHandle) sHandle = initialParams.sourcePos
        if (!tHandle) tHandle = initialParams.targetPos
      }

      const newEdge: Edge = {
        id: `edge-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        source: sourceId,
        target: targetId,
        sourceHandle: toSourceHandleId(sHandle),
        targetHandle: toTargetHandleId(tHandle),
        type: 'umlEdge',
        selected: true,
        data: {
          relationshipType: inferredType,
          routingStyle: defaultRoutingStyle,
          ...(inferredType === 'er'
            ? {
              erSourceCardinality: 'one_only',
              erTargetCardinality: 'zero_or_many',
              erIdentifying: false,
            }
            : {}),
        },
      }

      // Deselect all previous selections; select the newly drawn relationship line
      setNodes((nds) => nds.map((n) => ({ ...n, selected: false })))
      setSelectedNodes([])
      setEdges((eds) => [
        ...eds.map((ed) => ({ ...ed, selected: false })),
        newEdge,
      ])
      setSelectedEdges([newEdge])

      // React Flow may process handle mouseup in the same tick; ensure edge remains the only selected element
      requestAnimationFrame(() => {
        setNodes((nds) =>
          nds.some((n) => n.selected)
            ? nds.map((n) => ({ ...n, selected: false }))
            : nds
        )
        setEdges((eds) =>
          eds.map((ed) => ({
            ...ed,
            selected: ed.id === newEdge.id,
          }))
        )
        setSelectedNodes([])
        setSelectedEdges([newEdge])
      })
    },
    [
      nodes,
      defaultRoutingStyle,
      pushSnapshot,
      setEdges,
      setNodes,
      setSelectedNodes,
      setSelectedEdges,
      showValidationWarning,
    ]
  )

  // Drop connection line on empty canvas -> open "Create Connected Element" menu (Item 2)
  const onConnectStart = useCallback(
    (
      event: MouseEvent | TouchEvent,
      params?: { nodeId?: string | null; handleId?: string | null }
    ) => {
      connectedInLastAttemptRef.current = false
      isConnectingRef.current = true
      setHoveredHandle(null)
      const clientX =
        'touches' in event
          ? event.touches[0]?.clientX ?? 0
          : event.clientX
      const clientY =
        'touches' in event
          ? event.touches[0]?.clientY ?? 0
          : event.clientY
      connectStartRef.current = {
        nodeId: params?.nodeId ?? null,
        handleId: params?.handleId ?? null,
        clientX,
        clientY,
      }
    },
    []
  )

  const executeQuickCreate = useCallback(
    (fromNode: Node, dir: QuickCreateDirection) => {
      if (fromNode.type === 'boundary') return
      const opts = getTargetOptionsForDirection(
        fromNode.type,
        diagramType,
        dir
      )
      const opt = opts[quickCreateCycleIndex % opts.length]
      const placement = computeQuickCreatePlacement(
        fromNode,
        nodes,
        dir,
        opt
      )
      setHoveredHandle(null)
      if (placement.snapTarget) {
        pushSnapshot()
        const fp = getFloatingEdgeParams(fromNode, placement.snapTarget)
        const newEdge: Edge = {
          id: `edge-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          source: fromNode.id,
          target: placement.snapTarget.id,
          sourceHandle: toSourceHandleId(fp.sourcePos),
          targetHandle: toTargetHandleId(fp.targetPos),
          type: 'umlEdge',
          selected: true,
          data: {
            relationshipType: placement.snapRelType,
            routingStyle: defaultRoutingStyle,
            ...(placement.snapRelType === 'er'
              ? {
                  erSourceCardinality: 'one_only',
                  erTargetCardinality: 'zero_or_many',
                  erIdentifying: false,
                }
              : {}),
          },
        }
        setEdges((eds) => [
          ...eds.map((e) => ({ ...e, selected: false })),
          newEdge,
        ])
      } else {
        createConnectedElement(
          fromNode.id,
          opt.targetType,
          opt.relationshipType,
          { x: placement.rect.x, y: placement.rect.y },
          true,
          placement.boundaryResize
        )
      }
    },
    [
      diagramType,
      quickCreateCycleIndex,
      nodes,
      pushSnapshot,
      defaultRoutingStyle,
      setEdges,
      createConnectedElement,
    ]
  )

  const onConnectEnd = useCallback(
    (
      event: MouseEvent | TouchEvent,
      connectionState: FinalConnectionState
    ) => {
      isConnectingRef.current = false
      if (quickCreatedInPointerUpRef.current) {
        quickCreatedInPointerUpRef.current = false
        return
      }
      const startInfo = connectStartRef.current
      const fromNode =
        connectionState.fromNode ||
        (startInfo?.nodeId
          ? nodes.find((n) => n.id === startInfo.nodeId)
          : undefined)
      if (!fromNode || fromNode.type === 'boundary') return

      const clientX =
        'changedTouches' in event
          ? event.changedTouches[0]?.clientX ?? 0
          : event.clientX
      const clientY =
        'changedTouches' in event
          ? event.changedTouches[0]?.clientY ?? 0
          : event.clientY

      const dragDist = startInfo
        ? Math.hypot(clientX - startInfo.clientX, clientY - startInfo.clientY)
        : 999

      // Click with tiny jitter (< 6px) on a handle -> instant QuickCreate!
      if (dragDist < 6) {
        const dir = parseHandleDir(
          connectionState.fromHandle?.id || startInfo?.handleId
        )
        if (dir) {
          executeQuickCreate(fromNode, dir)
          return
        }
      }

      if (connectedInLastAttemptRef.current) return
      if (connectionState.isValid) return

      // Check if dropped onto an existing node element (in case loose handle wasn't hit directly)
      const elemUnderCursor = document.elementFromPoint(clientX, clientY)
      const targetNodeEl = elemUnderCursor?.closest('.react-flow__node')
      if (targetNodeEl) {
        const targetId = targetNodeEl.getAttribute('data-id')
        if (targetId && targetId !== fromNode.id) {
          onConnect({
            source: fromNode.id,
            target: targetId,
            sourceHandle: connectionState.fromHandle?.id || null,
            targetHandle: null,
          })
          return
        }
      }

      const flowPos = reactFlowInstance.screenToFlowPosition({
        x: clientX,
        y: clientY,
      })

      setDropCreateMenu({
        sourceNodeId: fromNode.id,
        sourceNodeType: fromNode.type || 'useCase',
        clientX,
        clientY,
        flowX: flowPos.x,
        flowY: flowPos.y,
      })
    },
    [nodes, executeQuickCreate, reactFlowInstance, onConnect]
  )

  // Handle dragging the source or target end of an existing relationship to reconnect it
  const onReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      const sourceNode = nodes.find((n) => n.id === newConnection.source)
      const targetNode = nodes.find((n) => n.id === newConnection.target)
      const currentRelType: UmlRelationshipType =
        (oldEdge.data?.relationshipType as UmlRelationshipType) ||
        inferRelationshipType(sourceNode?.type, targetNode?.type) ||
        'association'

      const validation = validateUmlConnection(
        sourceNode,
        targetNode,
        currentRelType
      )

      const finalRelType: UmlRelationshipType = validation.valid
        ? currentRelType
        : validation.suggestedType ||
        inferRelationshipType(sourceNode?.type, targetNode?.type) ||
        'association'

      const recheck = validateUmlConnection(
        sourceNode,
        targetNode,
        finalRelType
      )

      if (!recheck.valid) {
        showValidationWarning(
          recheck.reason ||
          'Invalid UML 2.5 relationship for this reconnection.'
        )
        return
      }

      setValidationNotice(null)
      pushSnapshot()
      const oldSourceNode = nodes.find((n) => n.id === oldEdge.source)
      const oldTargetNode = nodes.find((n) => n.id === oldEdge.target)
      const oldFp =
        oldSourceNode && oldTargetNode
          ? getFloatingEdgeParams(
              oldSourceNode,
              oldTargetNode,
              0,
              oldEdge.sourceHandle,
              oldEdge.targetHandle
            )
          : null

      const preservedSourceHandle =
        newConnection.source === oldEdge.source && !newConnection.sourceHandle
          ? toSourceHandleId(oldEdge.sourceHandle || oldFp?.sourcePos) ?? null
          : toSourceHandleId(newConnection.sourceHandle) ?? null

      const preservedTargetHandle =
        newConnection.target === oldEdge.target && !newConnection.targetHandle
          ? toTargetHandleId(oldEdge.targetHandle || oldFp?.targetPos) ?? null
          : toTargetHandleId(newConnection.targetHandle) ?? null

      const normalizedConnection: Connection = {
        ...newConnection,
        sourceHandle: preservedSourceHandle,
        targetHandle: preservedTargetHandle,
      }
      setEdges((eds) =>
        reconnectEdge(oldEdge, normalizedConnection, eds).map((e) =>
          e.id === oldEdge.id
            ? {
              ...e,
              sourceHandle: toSourceHandleId(normalizedConnection.sourceHandle),
              targetHandle: toTargetHandleId(normalizedConnection.targetHandle),
              data: {
                ...e.data,
                relationshipType: finalRelType,
              },
            }
            : e
        )
      )
    },
    [nodes, pushSnapshot, setEdges, showValidationWarning]
  )

  useEffect(() => {
    return () => {
      if (contextMenuTimerRef.current) {
        clearTimeout(contextMenuTimerRef.current)
      }
    }
  }, [])

  const scheduleContextMenuOpen = useCallback(
    (openFn: () => void) => {
      if (contextMenuTimerRef.current) {
        clearTimeout(contextMenuTimerRef.current)
        contextMenuTimerRef.current = null
      }
      const wasOpenOrJustClosed =
        Boolean(
          edgeContextMenu || nodeContextMenu || paneContextMenu || dropCreateMenu
        ) || Date.now() - lastContextMenuCloseAtRef.current < 120

      setDropCreateMenu(null)
      setEdgeContextMenu(null)
      setNodeContextMenu(null)
      setPaneContextMenu(null)

      if (wasOpenOrJustClosed) {
        contextMenuTimerRef.current = setTimeout(() => {
          contextMenuTimerRef.current = null
          openFn()
        }, 70)
      } else {
        openFn()
      }
    },
    [edgeContextMenu, nodeContextMenu, paneContextMenu, dropCreateMenu]
  )

  // Right-click on edge opens context menu to change relationship type or routing (Item 2)
  const onEdgeContextMenu = useCallback(
    (event: React.MouseEvent, edge: Edge) => {
      event.preventDefault()
      const { clientX, clientY } = event
      scheduleContextMenuOpen(() => {
        setEdgeContextMenu({
          edgeId: edge.id,
          clientX,
          clientY,
        })
      })
    },
    [scheduleContextMenuOpen]
  )

  // Right-click on node opens element context menu
  const onNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: Node) => {
      event.preventDefault()
      const { clientX, clientY } = event
      setNodes((nds) =>
        nds.map((n) =>
          n.id === node.id ? { ...n, selected: true } : { ...n, selected: false }
        )
      )
      setEdges((eds) => eds.map((e) => ({ ...e, selected: false })))
      scheduleContextMenuOpen(() => {
        setNodeContextMenu({
          nodeId: node.id,
          clientX,
          clientY,
        })
      })
    },
    [setNodes, setEdges, scheduleContextMenuOpen]
  )

  // Right-click on empty canvas opens canvas context menu
  const onPaneContextMenu = useCallback(
    (event: MouseEvent | React.MouseEvent) => {
      event.preventDefault()
      const { clientX, clientY } = event
      const flowPos = reactFlowInstance.screenToFlowPosition({
        x: clientX,
        y: clientY,
      })
      scheduleContextMenuOpen(() => {
        setPaneContextMenu({
          clientX,
          clientY,
          flowX: flowPos.x,
          flowY: flowPos.y,
        })
      })
    },
    [reactFlowInstance, scheduleContextMenuOpen]
  )

  // Selection change
  const onSelectionChange = useCallback(
    ({ nodes: selNodes, edges: selEdges }: OnSelectionChangeParams) => {
      setSelectedNodes(selNodes)
      setSelectedEdges(selEdges)
    },
    []
  )

  // Duplicate node: deselects all other elements, selects ONLY clone
  const handleDuplicateNode = useCallback(
    (id: string) => {
      const target = nodes.find((n) => n.id === id)
      if (!target) return

      pushSnapshot()
      const newId = `${target.type}-${Date.now()}`
      const duplicated: Node = {
        ...target,
        id: newId,
        position: {
          x: target.position.x + 35,
          y: target.position.y + 35,
        },
        selected: true,
        data: {
          ...target.data,
          label: `${(target.data as unknown as UmlNodeData).label || ''} Copy`,
          autoFocusEdit: false,
        },
      }

      setNodes((nds) => [
        ...nds.map((n) => ({ ...n, selected: false })),
        duplicated,
      ])
      setEdges((eds) => eds.map((e) => ({ ...e, selected: false })))
    },
    [nodes, pushSnapshot, setNodes, setEdges]
  )

  // Duplicate all selected elements
  const handleDuplicateSelected = useCallback(() => {
    handleCopy()
    handlePaste()
  }, [handleCopy, handlePaste])

  // Delete all selected elements
  const handleDeleteSelected = useCallback(() => {
    if (selectedNodes.length === 0 && selectedEdges.length === 0) return

    pushSnapshot()
    const selNodeIds = expandIdsWithBoundaryChildren(
      new Set(selectedNodes.map((n) => n.id)),
      nodes
    )
    const selEdgeIds = new Set(selectedEdges.map((e) => e.id))

    setNodes((nds) => nds.filter((n) => !selNodeIds.has(n.id)))
    setEdges((eds) =>
      eds.filter(
        (e) =>
          !selEdgeIds.has(e.id) &&
          !selNodeIds.has(e.source) &&
          !selNodeIds.has(e.target)
      )
    )
    setSelectedNodes([])
    setSelectedEdges([])
  }, [selectedNodes, selectedEdges, nodes, pushSnapshot, setNodes, setEdges])

  const handleDeselectAll = useCallback(() => {
    setNodes((nds) => nds.map((n) => ({ ...n, selected: false })))
    setEdges((eds) => eds.map((e) => ({ ...e, selected: false })))
    setSelectedNodes([])
    setSelectedEdges([])
  }, [setNodes, setEdges])

  // One-click Tidy Up auto-layout (Item 5)
  const handleTidyLayout = useCallback(() => {
    if (nodes.length === 0) return
    pushSnapshot()
    const tidied = computeTidyLayout(nodes, edges)
    const tidiedEdges = computeTidyEdges(tidied, edges)
    setNodes(tidied)
    setEdges(tidiedEdges)
    handleSaveSnapshot('Before Tidy Layout')
    setTimeout(() => {
      reactFlowInstance.fitView({ padding: 0.2, maxZoom: 1, duration: 350 })
    }, 60)
    showToast('Diagram layout tidied')
  }, [
    nodes,
    edges,
    pushSnapshot,
    setNodes,
    setEdges,
    handleSaveSnapshot,
    reactFlowInstance,
    showToast,
  ])

  // Change default routing style and apply to edges
  const handleDefaultRoutingStyleChange = useCallback(
    (style: 'straight' | 'orthogonal' | 'bezier') => {
      setDefaultRoutingStyle(style)
      pushSnapshot()
      setEdges((eds) =>
        eds.map((e) => ({
          ...e,
          data: {
            ...e.data,
            routingStyle: style,
          },
        }))
      )
    },
    [pushSnapshot, setEdges]
  )

  // Align or distribute multiple selected nodes
  const handleAlignSelected = useCallback(
    (mode: AlignmentMode) => {
      if (selectedNodes.length < 2) return

      pushSnapshot()
      const selIds = new Set(selectedNodes.map((n) => n.id))
      const targetNodes = nodes.filter((n) => selIds.has(n.id))
      if (targetNodes.length < 2) return

      const metrics = targetNodes.map((n) => {
        const { w, h } = getNodeDimensions(n)
        return {
          id: n.id,
          x: n.position.x,
          y: n.position.y,
          w,
          h,
          cx: n.position.x + w / 2,
          cy: n.position.y + h / 2,
          right: n.position.x + w,
          bottom: n.position.y + h,
        }
      })

      const newPositions = new Map<string, { x: number; y: number }>()

      if (mode === 'horizontal-row' || mode === 'align-center-y') {
        const avgCy =
          metrics.reduce((sum, m) => sum + m.cy, 0) / metrics.length
        for (const m of metrics) {
          newPositions.set(m.id, {
            x: Math.round(m.x),
            y: Math.round(avgCy - m.h / 2),
          })
        }
      } else if (mode === 'vertical-column' || mode === 'align-center-x') {
        const avgCx =
          metrics.reduce((sum, m) => sum + m.cx, 0) / metrics.length
        for (const m of metrics) {
          newPositions.set(m.id, {
            x: Math.round(avgCx - m.w / 2),
            y: Math.round(m.y),
          })
        }
      } else if (mode === 'align-left') {
        const minX = Math.min(...metrics.map((m) => m.x))
        for (const m of metrics) {
          newPositions.set(m.id, {
            x: Math.round(minX),
            y: Math.round(m.y),
          })
        }
      } else if (mode === 'align-right') {
        const maxRight = Math.max(...metrics.map((m) => m.right))
        for (const m of metrics) {
          newPositions.set(m.id, {
            x: Math.round(maxRight - m.w),
            y: Math.round(m.y),
          })
        }
      } else if (mode === 'align-top') {
        const minY = Math.min(...metrics.map((m) => m.y))
        for (const m of metrics) {
          newPositions.set(m.id, {
            x: Math.round(m.x),
            y: Math.round(minY),
          })
        }
      } else if (mode === 'align-bottom') {
        const maxBottom = Math.max(...metrics.map((m) => m.bottom))
        for (const m of metrics) {
          newPositions.set(m.id, {
            x: Math.round(m.x),
            y: Math.round(maxBottom - m.h),
          })
        }
      } else if (mode === 'distribute-horizontal') {
        const sorted = [...metrics].sort((a, b) => a.cx - b.cx)
        const totalWidth = sorted.reduce((sum, m) => sum + m.w, 0)
        const minLeft = sorted[0].x
        const maxRight = Math.max(...sorted.map((m) => m.right))
        const span = Math.max(
          maxRight - minLeft,
          totalWidth + (sorted.length - 1) * 36
        )
        const gap = (span - totalWidth) / (sorted.length - 1)
        let cursorX = minLeft
        for (const m of sorted) {
          newPositions.set(m.id, {
            x: Math.round(cursorX),
            y: Math.round(m.y),
          })
          cursorX += m.w + gap
        }
      } else if (mode === 'distribute-vertical') {
        const sorted = [...metrics].sort((a, b) => a.cy - b.cy)
        const totalHeight = sorted.reduce((sum, m) => sum + m.h, 0)
        const minTop = sorted[0].y
        const maxBottom = Math.max(...sorted.map((m) => m.bottom))
        const span = Math.max(
          maxBottom - minTop,
          totalHeight + (sorted.length - 1) * 28
        )
        const gap = (span - totalHeight) / (sorted.length - 1)
        let cursorY = minTop
        for (const m of sorted) {
          newPositions.set(m.id, {
            x: Math.round(m.x),
            y: Math.round(cursorY),
          })
          cursorY += m.h + gap
        }
      }

      setNodes((nds) =>
        nds.map((n) => {
          const nextPos = newPositions.get(n.id)
          if (nextPos) {
            return {
              ...n,
              position: nextPos,
            }
          }
          return n
        })
      )
    },
    [selectedNodes, nodes, pushSnapshot, setNodes]
  )

  // Direct reconnection of an edge endpoint (with smart UML 2.5 type adaptation)
  const handleReconnectEdge = useCallback(
    (
      edgeId: string,
      end: 'source' | 'target',
      newNodeId: string,
      newHandleId?: string | null,
      stationaryHandle?: string | null,
      anchorOffset?: number,
      rowId?: string | null
    ) => {
      const targetEdge = edges.find((ed) => ed.id === edgeId)
      if (!targetEdge) return

      const nextSourceId = end === 'source' ? newNodeId : targetEdge.source
      const nextTargetId = end === 'target' ? newNodeId : targetEdge.target

      if (nextSourceId === nextTargetId) return

      const sNode = nodes.find((n) => n.id === nextSourceId)
      const tNode = nodes.find((n) => n.id === nextTargetId)
      const currentRelType: UmlRelationshipType =
        (targetEdge.data?.relationshipType as UmlRelationshipType) ||
        'association'

      const validation = validateUmlConnection(sNode, tNode, currentRelType)
      const finalRelType: UmlRelationshipType = validation.valid
        ? currentRelType
        : validation.suggestedType ||
        inferRelationshipType(sNode?.type, tNode?.type) ||
        'association'

      const recheck = validateUmlConnection(sNode, tNode, finalRelType)
      if (!recheck.valid) {
        showValidationWarning(
          recheck.reason ||
          'Invalid UML 2.5 relationship for this reconnection.'
        )
        return
      }

      const oldSNode = nodes.find((n) => n.id === targetEdge.source)
      const oldTNode = nodes.find((n) => n.id === targetEdge.target)
      const oldFp =
        oldSNode && oldTNode
          ? getFloatingEdgeParams(
              oldSNode,
              oldTNode,
              0,
              targetEdge.sourceHandle,
              targetEdge.targetHandle
            )
          : null

      const nextSourceHandle =
        end === 'source'
          ? (newHandleId !== undefined ? toSourceHandleId(newHandleId) : targetEdge.sourceHandle)
          : (targetEdge.sourceHandle ||
            toSourceHandleId(stationaryHandle || oldFp?.sourcePos))

      const nextTargetHandle =
        end === 'target'
          ? (newHandleId !== undefined ? toTargetHandleId(newHandleId) : targetEdge.targetHandle)
          : (targetEdge.targetHandle ||
            toTargetHandleId(stationaryHandle || oldFp?.targetPos))

      const nextDataPatch: Record<string, unknown> = {
        relationshipType: finalRelType,
      }
      if (end === 'source') {
        if (anchorOffset !== undefined) {
          nextDataPatch.sourceAnchorOffset = anchorOffset || undefined
        }
        if (rowId !== undefined) {
          nextDataPatch.sourceRowId = rowId || undefined
        }
      } else {
        if (anchorOffset !== undefined) {
          nextDataPatch.targetAnchorOffset = anchorOffset || undefined
        }
        if (rowId !== undefined) {
          nextDataPatch.targetRowId = rowId || undefined
        }
      }

      setValidationNotice(null)
      pushSnapshot()
      setEdges((eds) =>
        eds.map((ed) =>
          ed.id === edgeId
            ? {
              ...ed,
              source: nextSourceId,
              target: nextTargetId,
              sourceHandle: nextSourceHandle,
              targetHandle: nextTargetHandle,
              data: {
                ...ed.data,
                ...nextDataPatch,
              },
            }
            : ed
        )
      )
      setSelectedEdges((prev) =>
        prev.map((ed) =>
          ed.id === edgeId
            ? {
              ...ed,
              source: nextSourceId,
              target: nextTargetId,
              sourceHandle: nextSourceHandle,
              targetHandle: nextTargetHandle,
              data: {
                ...ed.data,
                ...nextDataPatch,
              },
            }
            : ed
        )
      )
    },
    [edges, nodes, pushSnapshot, setEdges, setSelectedEdges, showValidationWarning]
  )

  // Custom events from node & edge UI buttons
  useEffect(() => {
    const handleDuplicateEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ nodeId: string }>
      const nodeId = customEvent.detail?.nodeId
      if (nodeId) handleDuplicateNode(nodeId)
    }

    const handleSetEdgeType = (e: Event) => {
      const customEvent = e as CustomEvent<{
        edgeId: string
        relationshipType: UmlRelationshipType
      }>
      const { edgeId, relationshipType } = customEvent.detail || {}
      if (!edgeId || !relationshipType) return

      pushSnapshot()
      setEdges((eds) =>
        eds.map((edge) =>
          edge.id === edgeId
            ? {
              ...edge,
              data: {
                ...edge.data,
                relationshipType,
              },
            }
            : edge
        )
      )
      setSelectedEdges((prev) =>
        prev.map((edge) =>
          edge.id === edgeId
            ? {
              ...edge,
              data: {
                ...edge.data,
                relationshipType,
              },
            }
            : edge
        )
      )
    }

    const handleCreateNextConnected = (e: Event) => {
      const customEvent = e as CustomEvent<{ nodeId: string }>
      const nodeId = customEvent.detail?.nodeId
      if (!nodeId) return
      const sNode = nodes.find((n) => n.id === nodeId)
      if (!sNode) return
      if (sNode.type === 'erEntity') {
        createConnectedElement(nodeId, 'erEntity', 'er')
        return
      }
      if (sNode.type === 'umlClass') {
        createConnectedElement(nodeId, 'umlClass', 'association')
        return
      }
      if (
        sNode.type === 'dfdProcess' ||
        sNode.type === 'dfdDataStore' ||
        sNode.type === 'dfdExternalEntity'
      ) {
        createConnectedElement(nodeId, 'dfdProcess', 'data_flow')
        return
      }
      const rel = sNode.type === 'actor' ? 'association' : 'include'
      createConnectedElement(nodeId, 'useCase', rel)
    }

    const handleFlip = (e: Event) => {
      const customEvent = e as CustomEvent<{ edgeId: string }>
      const edgeId = customEvent.detail?.edgeId
      if (!edgeId) return

      const swapEndpoints = (edge: Edge): Edge =>
        edge.id !== edgeId
          ? edge
          : {
            ...edge,
            source: edge.target,
            target: edge.source,
            sourceHandle: toSourceHandleId(edge.targetHandle),
            targetHandle: toTargetHandleId(edge.sourceHandle),
            data: edge.data
              ? {
                  ...edge.data,
                  sourceAnchorOffset: edge.data.targetAnchorOffset,
                  targetAnchorOffset: edge.data.sourceAnchorOffset,
                  sourceRowId: edge.data.targetRowId,
                  targetRowId: edge.data.sourceRowId,
                }
              : edge.data,
          }

      pushSnapshot()
      setEdges((eds) => eds.map(swapEndpoints))
      setSelectedEdges((prev) => prev.map(swapEndpoints))
    }

    const handleDelete = (e: Event) => {
      const customEvent = e as CustomEvent<{ edgeId: string }>
      const edgeId = customEvent.detail?.edgeId
      if (!edgeId) return

      pushSnapshot()
      setEdges((eds) => eds.filter((edge) => edge.id !== edgeId))
    }

    const handleReconnectEndpoint = (e: Event) => {
      const customEvent = e as CustomEvent<{
        edgeId: string
        end: 'source' | 'target'
        newNodeId: string
        newHandleId?: string | null
        stationaryHandle?: string | null
        anchorOffset?: number
        rowId?: string | null
      }>
      const {
        edgeId,
        end,
        newNodeId,
        newHandleId,
        stationaryHandle,
        anchorOffset,
        rowId,
      } = customEvent.detail || {}
      if (!edgeId || !end || !newNodeId) return
      handleReconnectEdge(
        edgeId,
        end,
        newNodeId,
        newHandleId,
        stationaryHandle,
        anchorOffset,
        rowId
      )
    }

    window.addEventListener('duplicate-node', handleDuplicateEvent)
    window.addEventListener('set-edge-type', handleSetEdgeType)
    window.addEventListener('create-next-connected', handleCreateNextConnected)
    window.addEventListener('flip-edge-direction', handleFlip)
    window.addEventListener('delete-edge', handleDelete)
    window.addEventListener('reconnect-edge-endpoint', handleReconnectEndpoint)

    return () => {
      window.removeEventListener('duplicate-node', handleDuplicateEvent)
      window.removeEventListener('set-edge-type', handleSetEdgeType)
      window.removeEventListener(
        'create-next-connected',
        handleCreateNextConnected
      )
      window.removeEventListener('flip-edge-direction', handleFlip)
      window.removeEventListener('delete-edge', handleDelete)
      window.removeEventListener(
        'reconnect-edge-endpoint',
        handleReconnectEndpoint
      )
    }
  }, [
    handleDuplicateNode,
    createConnectedElement,
    pushSnapshot,
    setEdges,
    edges,
    nodes,
    showValidationWarning,
  ])

  // Node deletion
  const handleDeleteNode = useCallback(
    (id: string) => {
      pushSnapshot()
      const idsToDelete = expandIdsWithBoundaryChildren(new Set([id]), nodes)
      setNodes((nds) => nds.filter((n) => !idsToDelete.has(n.id)))
      setEdges((eds) =>
        eds.filter(
          (e) => !idsToDelete.has(e.source) && !idsToDelete.has(e.target)
        )
      )
      setSelectedNodes((prev) => prev.filter((n) => !idsToDelete.has(n.id)))
    },
    [nodes, pushSnapshot, setNodes, setEdges]
  )

  // Edge deletion
  const handleDeleteEdge = useCallback(
    (id: string) => {
      pushSnapshot()
      setEdges((eds) => eds.filter((e) => e.id !== id))
      setSelectedEdges((prev) => prev.filter((e) => e.id !== id))
    },
    [pushSnapshot, setEdges]
  )

  // Flip edge
  const handleFlipEdge = useCallback(
    (id: string) => {
      const swapEndpoints = (edge: Edge): Edge =>
        edge.id !== id
          ? edge
          : {
            ...edge,
            source: edge.target,
            target: edge.source,
            sourceHandle: toSourceHandleId(edge.targetHandle),
            targetHandle: toTargetHandleId(edge.sourceHandle),
            data: edge.data
              ? {
                  ...edge.data,
                  sourceAnchorOffset: edge.data.targetAnchorOffset,
                  targetAnchorOffset: edge.data.sourceAnchorOffset,
                  sourceRowId: edge.data.targetRowId,
                  targetRowId: edge.data.sourceRowId,
                }
              : edge.data,
          }

      pushSnapshot()
      setEdges((eds) => eds.map(swapEndpoints))
      setSelectedEdges((prev) => prev.map(swapEndpoints))
    },
    [pushSnapshot, setEdges]
  )

  // Update node data from Inspector
  const handleUpdateNodeData = useCallback(
    (id: string, partial: Partial<UmlNodeData>) => {
      pushSnapshot()
      reactFlowInstance.updateNodeData(id, partial)
      setNodes((nds) =>
        nds.map((n) => {
          if (n.id !== id) return n
          return {
            ...n,
            data: {
              ...n.data,
              ...partial,
            },
          }
        })
      )
      setSelectedNodes((prev) =>
        prev.map((n) => {
          if (n.id !== id) return n
          return {
            ...n,
            data: {
              ...n.data,
              ...partial,
            },
          }
        })
      )
    },
    [pushSnapshot, reactFlowInstance, setNodes, setSelectedNodes]
  )

  // Update node position from Inspector
  const handleUpdateNodePosition = useCallback(
    (id: string, position: { x: number; y: number }) => {
      pushSnapshot()
      setNodes((nds) =>
        nds.map((n) => {
          if (n.id !== id) return n
          return {
            ...n,
            position: {
              x: Math.round(position.x),
              y: Math.round(position.y),
            },
          }
        })
      )
      setSelectedNodes((prev) =>
        prev.map((n) => {
          if (n.id !== id) return n
          return {
            ...n,
            position: {
              x: Math.round(position.x),
              y: Math.round(position.y),
            },
          }
        })
      )
    },
    [pushSnapshot, setNodes, setSelectedNodes]
  )

  // Update edge data from Inspector (with UML 2.5 validation)
  const handleUpdateEdgeData = useCallback(
    (id: string, partial: Partial<UmlEdgeData>) => {
      if (partial.relationshipType) {
        const targetEdge = edges.find((e) => e.id === id)
        if (targetEdge) {
          const sNode = nodes.find((n) => n.id === targetEdge.source)
          const tNode = nodes.find((n) => n.id === targetEdge.target)
          const validation = validateUmlConnection(
            sNode,
            tNode,
            partial.relationshipType
          )
          if (!validation.valid) {
            showValidationWarning(
              validation.reason || 'Invalid UML 2.5 relationship.'
            )
            return
          }
        }
      }

      pushSnapshot()
      setEdges((eds) =>
        eds.map((e) => {
          if (e.id !== id) return e
          return {
            ...e,
            data: {
              ...e.data,
              ...partial,
            },
          }
        })
      )
      setSelectedEdges((prev) =>
        prev.map((e) => {
          if (e.id !== id) return e
          return {
            ...e,
            data: {
              ...e.data,
              ...partial,
            },
          }
        })
      )
    },
    [edges, nodes, pushSnapshot, setEdges, setSelectedEdges, showValidationWarning]
  )

  // Template loader
  const applyTemplate = useCallback(
    (templateId: string) => {
      const template = DIAGRAM_TEMPLATES.find((t) => t.id === templateId)
      if (!template) return

      pushSnapshot()
      setTitle(template.name)
      setNodes(template.nodes)
      setEdges(template.edges)
      setSelectedNodes([])
      setSelectedEdges([])

      setTimeout(() => {
        reactFlowInstance.fitView({ padding: 0.2, maxZoom: 1 })
      }, 50)
    },
    [pushSnapshot, reactFlowInstance, setNodes, setEdges]
  )

  const handleLoadTemplate = useCallback(
    (templateId: string) => {
      const template = DIAGRAM_TEMPLATES.find((t) => t.id === templateId)
      if (!template) return

      if (nodes.length > 0) {
        setConfirmDialog({
          title: 'Load template?',
          description: `Load "${template.name}"? This will replace your current canvas.`,
          confirmLabel: 'Load Template',
          variant: 'default',
          onConfirm: () => {
            setConfirmDialog(null)
            applyTemplate(templateId)
          },
        })
        return
      }

      applyTemplate(templateId)
    },
    [applyTemplate, nodes.length]
  )

  // Clear Canvas
  const handleClearCanvas = useCallback(() => {
    if (nodes.length === 0) return
    setConfirmDialog({
      title: 'Clear canvas?',
      description: 'Clear all nodes and connections from the diagram?',
      confirmLabel: 'Clear Canvas',
      variant: 'danger',
      onConfirm: () => {
        pushSnapshot()
        setTitle('Untitled Diagram')
        setNodes([])
        setEdges([])
        setSelectedNodes([])
        setSelectedEdges([])
        setConfirmDialog(null)
      },
    })
  }, [nodes.length, pushSnapshot, setNodes, setEdges])

  // Fit View
  const handleFitView = useCallback(() => {
    reactFlowInstance.fitView({ padding: 0.2, maxZoom: 1, duration: 350 })
  }, [reactFlowInstance])

  // Exports
  const handleShareLink = useCallback(async () => {
    if (isSharing) return
    setIsSharing(true)
    try {
      const { id } = await createShareFn({
        data: {
          title,
          type: diagramType,
          payloadJson: JSON.stringify({ nodes, edges }),
        },
      })
      const shareUrl = `${window.location.origin}/s/${id}`
      try {
        await navigator.clipboard.writeText(shareUrl)
        showToast('Share link copied to clipboard')
      } catch {
        showToast(`Share link ready: /s/${id}`)
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to create share link'
      )
    } finally {
      setIsSharing(false)
    }
  }, [isSharing, title, diagramType, nodes, edges, showToast])

  const handleExportPng = useCallback(() => {
    setExportFormat('png')
    setExportBoundary((prev) =>
      prev === 'selection' && selectedNodes.length === 0
        ? nodes.length > 0
          ? 'all'
          : 'viewport'
        : prev
    )
    setShowExportModal(true)
  }, [selectedNodes.length, nodes.length])

  const handleCopyPngClipboard = useCallback(async () => {
    if (!canvasRef.current) return false
    const ok = await copyDiagramAsPngToClipboard(canvasRef.current)
    if (ok) {
      showToast('Copied diagram image to clipboard')
    } else {
      showToast('Could not copy image to clipboard')
    }
    return ok
  }, [showToast])

  const handleExportSvg = useCallback(() => {
    setExportFormat('svg')
    setExportBoundary((prev) =>
      prev === 'selection' && selectedNodes.length === 0
        ? nodes.length > 0
          ? 'all'
          : 'viewport'
        : prev
    )
    setShowExportModal(true)
  }, [selectedNodes.length, nodes.length])

  const handleChangeAllLabelsCasing = useCallback(
    (mode: LabelCaseMode) => {
      pushSnapshot()
      setNodes((nds) =>
        nds.map((n) => {
          const d = n.data as unknown as UmlNodeData
          if (typeof d?.label !== 'string' || !d.label.trim()) return n
          const nextLabel = formatLabelCase(d.label, mode)
          if (nextLabel === d.label) return n
          return {
            ...n,
            data: {
              ...n.data,
              label: nextLabel,
            },
          }
        })
      )
      setEdges((eds) =>
        eds.map((e) => {
          const d = e.data as unknown as UmlEdgeData | undefined
          if (!d) return e
          const nextLabel =
            typeof d.label === 'string' && d.label.trim()
              ? formatLabelCase(d.label, mode)
              : d.label
          const nextCondition =
            typeof d.condition === 'string' && d.condition.trim()
              ? formatLabelCase(d.condition, mode)
              : d.condition
          if (nextLabel === d.label && nextCondition === d.condition) return e
          return {
            ...e,
            data: {
              ...e.data,
              label: nextLabel,
              condition: nextCondition,
            },
          }
        })
      )
      const label =
        LABEL_CASE_OPTIONS.find((o) => o.id === mode)?.label ?? mode
      showToast(`Converted all labels to ${label}`)
    },
    [pushSnapshot, setNodes, setEdges, showToast]
  )

  const handleRunCustomExport = useCallback(async () => {
    if (!canvasRef.current || isExporting) return
    setIsExporting(true)
    try {
      const safeTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'diagram'
      const ext = exportFormat === 'jpeg' ? 'jpg' : exportFormat
      await exportDiagramImage(canvasRef.current, {
        format: exportFormat,
        pixelRatio: exportPixelRatio,
        quality: exportQuality,
        boundary: exportBoundary,
        padding: exportPadding,
        background: exportBackground,
        customBounds: customExportBounds,
        nodes,
        edges,
        selectedNodeIds: selectedNodes.map((n) => n.id),
        fileName: `${safeTitle}.${ext}`,
      })
      setShowExportModal(false)
      showToast(`Exported ${exportFormat.toUpperCase()} (${exportPixelRatio}×)`)
    } finally {
      setIsExporting(false)
    }
  }, [
    isExporting,
    title,
    exportFormat,
    exportPixelRatio,
    exportQuality,
    exportBoundary,
    exportPadding,
    exportBackground,
    customExportBounds,
    nodes,
    edges,
    selectedNodes,
    showToast,
  ])

  const handleExportPlantUml = useCallback(() => {
    const safeTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    const puml = generatePlantUml(title, nodes, edges)
    downloadTextFile(puml, `${safeTitle}.puml`)
    showToast('Exported PlantUML (.puml)')
  }, [title, nodes, edges, showToast])

  const handleCopyPlantUml = useCallback(async () => {
    try {
      const puml = generatePlantUml(title, nodes, edges)
      await navigator.clipboard.writeText(puml)
      showToast('Copied PlantUML to clipboard')
    } catch {
      showToast('Failed to copy PlantUML')
    }
  }, [title, nodes, edges, showToast])

  const handleExportMermaid = useCallback(() => {
    const safeTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    const mmd = generateMermaid(title, nodes, edges)
    downloadTextFile(mmd, `${safeTitle}.mmd`)
    showToast('Exported Mermaid (.mmd)')
  }, [title, nodes, edges, showToast])

  const handleCopyMermaid = useCallback(async () => {
    try {
      const mmd = generateMermaid(title, nodes, edges)
      await navigator.clipboard.writeText(mmd)
      showToast('Copied Mermaid to clipboard')
    } catch {
      showToast('Failed to copy Mermaid')
    }
  }, [title, nodes, edges, showToast])

  const handleExportJson = useCallback(() => {
    const safeTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    exportDiagramAsJson(
      {
        title,
        version: '1.0',
        updatedAt: new Date().toISOString(),
        nodes,
        edges,
      },
      `${safeTitle}.umly.json`
    )
  }, [title, nodes, edges])

  // Keyboard-first shortcuts (Item 3 & Item 7)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return
      }

      // Cmd/Ctrl + K -> Command Palette
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setIsCommandPaletteOpen((prev) => !prev)
        return
      }

      // Cmd/Ctrl + Shift + C -> Copy PNG to Clipboard
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === 'c'
      ) {
        e.preventDefault()
        handleCopyPngClipboard()
        return
      }

      // Cmd/Ctrl + D -> Duplicate selected
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        if (selectedNodes.length === 1) {
          handleDuplicateNode(selectedNodes[0].id)
        } else if (selectedNodes.length > 1) {
          handleDuplicateSelected()
        }
        return
      }

      // Cmd/Ctrl + Z
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) {
          handleRedo()
        } else {
          handleUndo()
        }
        return
      }
      // Cmd/Ctrl + Y
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        handleRedo()
        return
      }
      // Cmd/Ctrl + C
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault()
        handleCopy()
        return
      }
      // Cmd/Ctrl + V
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v') {
        e.preventDefault()
        handlePaste()
        return
      }
      // Cmd/Ctrl + A
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        setNodes((nds) => nds.map((n) => ({ ...n, selected: true })))
        setEdges((eds) => eds.map((e) => ({ ...e, selected: true })))
        return
      }

      // Don't trigger single-key shortcuts when modifiers are held
      if (e.metaKey || e.ctrlKey || e.altKey) return

      // ? -> Keyboard Shortcuts Overlay
      if (e.key === '?') {
        e.preventDefault()
        setIsShortcutsOpen((prev) => !prev)
        return
      }

      // Single-key instant element auto-drop: E, C, U, A, B, N
      const keyLower = e.key.toLowerCase()
      if (keyLower === 'e' && diagramType === 'er') {
        e.preventDefault()
        handleAddNode('erEntity')
        return
      }
      if (keyLower === 'c' && diagramType === 'class') {
        e.preventDefault()
        handleAddNode('umlClass')
        return
      }
      if (keyLower === 'p' && diagramType === 'dfd') {
        e.preventDefault()
        handleAddNode('dfdProcess')
        return
      }
      if (keyLower === 'd' && diagramType === 'dfd') {
        e.preventDefault()
        handleAddNode('dfdDataStore')
        return
      }
      if (keyLower === 'e' && diagramType === 'dfd') {
        e.preventDefault()
        handleAddNode('dfdExternalEntity')
        return
      }
      if (keyLower === 'u' && diagramType === 'use_case') {
        e.preventDefault()
        handleAddNode('useCase')
        return
      }
      if (keyLower === 'a' && diagramType === 'use_case') {
        e.preventDefault()
        handleAddNode('actor')
        return
      }
      if (keyLower === 'b') {
        e.preventDefault()
        handleAddNode('boundary')
        return
      }
      if (keyLower === 'n') {
        e.preventDefault()
        handleAddNode('note')
        return
      }

      // Enter -> Rename selected node inline
      if (e.key === 'Enter' && selectedNodes.length === 1) {
        e.preventDefault()
        window.dispatchEvent(
          new CustomEvent('start-node-edit', {
            detail: { nodeId: selectedNodes[0].id },
          })
        )
        return
      }

      // Tab -> Create & connect next element from selected node
      if (e.key === 'Tab' && selectedNodes.length === 1) {
        e.preventDefault()
        const sNode = selectedNodes[0]
        if (sNode.type === 'erEntity') {
          createConnectedElement(sNode.id, 'erEntity', 'er')
        } else if (sNode.type === 'umlClass') {
          createConnectedElement(sNode.id, 'umlClass', 'association')
        } else if (
          sNode.type === 'dfdProcess' ||
          sNode.type === 'dfdDataStore' ||
          sNode.type === 'dfdExternalEntity'
        ) {
          createConnectedElement(sNode.id, 'dfdProcess', 'data_flow')
        } else if (sNode.type !== 'boundary') {
          const rel = sNode.type === 'actor' ? 'association' : 'include'
          createConnectedElement(sNode.id, 'useCase', rel)
        }
        return
      }

      // Arrow keys -> Nudge selected elements (1px, or 10px with Shift)
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) &&
        selectedNodes.length > 0
      ) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const dx =
          e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0
        const dy =
          e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0

        pushSnapshot()
        const selIds = new Set(selectedNodes.map((n) => n.id))
        setNodes((nds) =>
          nds.map((n) =>
            selIds.has(n.id)
              ? {
                ...n,
                position: {
                  x: Math.round(n.position.x + dx),
                  y: Math.round(n.position.y + dy),
                },
              }
              : n
          )
        )
        return
      }

      // G -> toggle grid visibility
      if (
        !(e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'g'
      ) {
        e.preventDefault()
        setShowGrid((v) => !v)
        return
      }

      // Escape -> close menus, deselect
      if (e.key === 'Escape') {
        setDropCreateMenu(null)
        setEdgeContextMenu(null)
        setNodeContextMenu(null)
        setPaneContextMenu(null)
        setNodes((nds) => nds.map((n) => ({ ...n, selected: false })))
        setEdges((eds) => eds.map((e) => ({ ...e, selected: false })))
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    selectedNodes,
    handleAddNode,
    handleUndo,
    handleRedo,
    handleCopy,
    handlePaste,
    handleDuplicateNode,
    handleDuplicateSelected,
    handleCopyPngClipboard,
    createConnectedElement,
    pushSnapshot,
    setNodes,
    setEdges,
  ])

  // Pane click: close any open floating context menus
  const onPaneClick = useCallback(() => {
    setDropCreateMenu(null)
    setEdgeContextMenu(null)
    setNodeContextMenu(null)
    setPaneContextMenu(null)
  }, [])

  // Double-click empty canvas -> immediately create the diagram's primary element in inline edit mode
  const onCanvasDoubleClick = useCallback(
    (event: React.MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (!target) return
      if (
        target.closest('.react-flow__node') ||
        target.closest('.react-flow__edge') ||
        target.closest('.react-flow__edgelabel-renderer') ||
        target.closest('.studio-bottom-dock') ||
        target.closest('.react-flow__controls')
      ) {
        return
      }

      const flowPos = reactFlowInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      })

      const defaultType: Parameters<typeof handleAddNode>[0] =
        diagramType === 'er'
          ? 'erEntity'
          : diagramType === 'class'
            ? 'umlClass'
            : diagramType === 'dfd'
              ? 'dfdProcess'
              : 'useCase'

      const box = getDefaultNodeBox(defaultType)
      handleAddNode(defaultType, {
        position: { x: flowPos.x - box.w / 2, y: flowPos.y - box.h / 2 },
        autoFocusEdit: true,
      })
    },
    [reactFlowInstance, handleAddNode, diagramType]
  )

  // Drag-from-palette onto canvas (Item 3)
  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }, [])

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault()
      const rawType = event.dataTransfer.getData('application/umly-node-type')
      if (
        rawType !== 'actor' &&
        rawType !== 'useCase' &&
        rawType !== 'boundary' &&
        rawType !== 'note' &&
        rawType !== 'erEntity' &&
        rawType !== 'umlClass' &&
        rawType !== 'dfdProcess' &&
        rawType !== 'dfdDataStore' &&
        rawType !== 'dfdExternalEntity'
      ) {
        return
      }

      const flowPos = reactFlowInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      })
      const offsetX =
        rawType === 'boundary'
          ? -220
          : rawType === 'erEntity' || rawType === 'umlClass'
            ? -115
            : rawType === 'dfdDataStore'
              ? -92
              : rawType === 'dfdProcess'
                ? -80
                : rawType === 'dfdExternalEntity' || rawType === 'useCase'
                  ? -74
                  : -45
      const offsetY =
        rawType === 'boundary'
          ? -190
          : rawType === 'erEntity'
            ? -70
            : rawType === 'umlClass'
              ? -80
              : rawType === 'dfdProcess'
                ? -42
                : rawType === 'dfdExternalEntity'
                  ? -34
                  : rawType === 'dfdDataStore'
                    ? -27
                    : rawType === 'useCase'
                      ? -32
                      : -50

      const customLabel = event.dataTransfer.getData('application/umly-node-label')
      handleAddNode(rawType, {
        position: { x: flowPos.x + offsetX, y: flowPos.y + offsetY },
        autoFocusEdit: !customLabel,
        label: customLabel || undefined,
      })
    },
    [reactFlowInstance, handleAddNode]
  )

  return (
    <div className="flex-1 flex flex-col h-full w-full min-h-0 overflow-hidden bg-[var(--bg-primary)]">
      {/* Top Document Bar */}
      {puzzle?.customHeader ?? (
        <StudioToolbar
          title={title}
          diagramType={diagramType}
          onTitleChange={setTitle}
          onUndo={handleUndo}
          onRedo={handleRedo}
          canUndo={canUndo}
          canRedo={canRedo}
          onClearCanvas={handleClearCanvas}
          onLoadTemplate={handleLoadTemplate}
          onShareLink={handleShareLink}
          isSharing={isSharing}
          onSaveCopyToWorkspace={puzzle?.onSaveCopyToWorkspace}
          onExportPng={handleExportPng}
          onCopyImageToClipboard={handleCopyPngClipboard}
          onExportSvg={handleExportSvg}
          onExportPlantUml={handleExportPlantUml}
          onCopyPlantUml={handleCopyPlantUml}
          onExportMermaid={handleExportMermaid}
          onCopyMermaid={handleCopyMermaid}
          onExportJson={handleExportJson}
          isSaved={isSaved}
          snapshots={snapshots}
          onSaveSnapshot={handleSaveSnapshot}
          onRestoreSnapshot={handleRestoreSnapshot}
          onChangeAllLabelsCasing={handleChangeAllLabelsCasing}
        />
      )}

      {/* Main Studio Workspace: Optional Left Sidebar + Canvas + Inspector */}
      <div className="flex-1 flex flex-col md:flex-row p-1.5 sm:p-2 gap-2 min-h-0 overflow-hidden h-full relative">
        {puzzle?.leftSidebar}
        {/* Canvas Area */}
        <div
          ref={canvasRef}
          onDoubleClick={onCanvasDoubleClick}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onPointerDownCapture={(e) => {
            quickCreatedInPointerUpRef.current = false
            const storeState = storeApi.getState()
            const isMultiSelect =
              e.shiftKey ||
              e.metaKey ||
              e.ctrlKey ||
              shiftKeyPressedRef.current ||
              selectedNodes.length !== 1 ||
              selectedEdges.length > 0 ||
              storeState.multiSelectionActive ||
              storeState.userSelectionRect !== null
            if (e.button !== 0 || isMultiSelect) {
              handlePointerDownRef.current = null
              return
            }
            const handleEl = (e.target as HTMLElement | null)?.closest(
              '.react-flow__handle'
            ) as HTMLElement | null
            if (!handleEl) {
              handlePointerDownRef.current = null
              return
            }
            const nodeId = handleEl.getAttribute('data-nodeid')
            const handleId = handleEl.getAttribute('data-handleid')
            const dir = parseHandleDir(handleId)
            if (nodeId && dir) {
              handlePointerDownRef.current = {
                nodeId,
                dir,
                clientX: e.clientX,
                clientY: e.clientY,
              }
            } else {
              handlePointerDownRef.current = null
            }
          }}
          onPointerUpCapture={(e) => {
            const start = handlePointerDownRef.current
            handlePointerDownRef.current = null
            if (!start || e.button !== 0) return
            const dist = Math.hypot(
              e.clientX - start.clientX,
              e.clientY - start.clientY
            )
            if (dist < 6) {
              const fromNode = nodes.find((n) => n.id === start.nodeId)
              if (fromNode) {
                quickCreatedInPointerUpRef.current = true
                suppressNextHandleClickRef.current = true
                executeQuickCreate(fromNode, start.dir)
              }
            }
          }}
          onClickCapture={(e) => {
            if (suppressNextHandleClickRef.current) {
              suppressNextHandleClickRef.current = false
              e.stopPropagation()
              e.preventDefault()
            }
          }}
          onMouseOver={(e) => {
            if (isConnectingRef.current) return
            const storeState = storeApi.getState()
            if (
              e.shiftKey ||
              e.metaKey ||
              e.ctrlKey ||
              shiftKeyPressedRef.current ||
              selectedNodes.length !== 1 ||
              selectedEdges.length > 0 ||
              storeState.multiSelectionActive ||
              storeState.userSelectionRect !== null
            ) {
              setHoveredHandle(null)
              return
            }
            const handleEl = (e.target as HTMLElement | null)?.closest(
              '.react-flow__handle'
            ) as HTMLElement | null
            if (!handleEl) return
            const nodeId = handleEl.getAttribute('data-nodeid')
            const handleId = handleEl.getAttribute('data-handleid')
            const dir = parseHandleDir(handleId)
            if (nodeId && dir && selectedNodes[0].id === nodeId) {
              setHoveredHandle({ nodeId, dir })
            }
          }}
          onMouseOut={(e) => {
            const fromHandle = (e.target as HTMLElement | null)?.closest(
              '.react-flow__handle'
            )
            if (!fromHandle) return
            const toHandle = (e.relatedTarget as HTMLElement | null)?.closest(
              '.react-flow__handle'
            )
            if (toHandle !== fromHandle) {
              setHoveredHandle(null)
            }
          }}
          className="flex-1 h-full min-h-0 relative overflow-hidden bg-[var(--bg-secondary)] rounded-2xl border border-[var(--border-subtle)] shadow-xs"
        >

          {/* Subtle Action Toast */}
          <AnimatePresence>
            {toastMessage && (
              <motion.div
                initial={{ opacity: 0, y: -10, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.96 }}
                className="studio-bottom-dock absolute top-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] bg-[var(--bg-primary)] border border-[var(--border-default)] shadow-lg text-xs font-medium text-[var(--text-primary)]"
              >
                <Check className="w-3.5 h-3.5 text-[#448361]" />
                <span>{toastMessage}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* UML 2.5 Relationship Validation Toast Banner */}
          <AnimatePresence>
            {validationNotice && (
              <motion.div
                initial={{ opacity: 0, y: -12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                className="studio-bottom-dock absolute top-3 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] sm:w-auto max-w-lg flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[var(--bg-primary)] border border-[var(--notion-red-text)]/40 shadow-xl text-xs font-sans"
              >
                <AlertCircle className="w-4 h-4 text-[var(--notion-red-text)] shrink-0" />
                <span className="text-[var(--text-primary)] leading-snug">
                  {validationNotice.message}
                </span>
                {validationNotice.suggestedType &&
                  validationNotice.pendingConnection && (
                    <button
                      type="button"
                      onClick={() => {
                        const suggested = validationNotice.suggestedType!
                        const conn = validationNotice.pendingConnection!
                        setValidationNotice(null)
                        pushSnapshot()
                        const newEdge: Edge = {
                          id: `edge-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                          source: conn.source,
                          target: conn.target,
                          sourceHandle: conn.sourceHandle,
                          targetHandle: conn.targetHandle,
                          type: 'umlEdge',
                          selected: true,
                          data: {
                            relationshipType: suggested,
                            routingStyle: defaultRoutingStyle,
                          },
                        }
                        setNodes((nds) => nds.map((n) => ({ ...n, selected: false })))
                        setSelectedNodes([])
                        setEdges((eds) => [
                          ...eds.map((ed) => ({ ...ed, selected: false })),
                          newEdge,
                        ])
                        setSelectedEdges([newEdge])

                        requestAnimationFrame(() => {
                          setNodes((nds) =>
                            nds.some((n) => n.selected)
                              ? nds.map((n) => ({ ...n, selected: false }))
                              : nds
                          )
                          setEdges((eds) =>
                            eds.map((ed) => ({
                              ...ed,
                              selected: ed.id === newEdge.id,
                            }))
                          )
                          setSelectedNodes([])
                          setSelectedEdges([newEdge])
                        })
                      }}
                      className="px-2 py-1 rounded-[5px] bg-[var(--primary-btn)] text-white font-medium text-[11px] whitespace-nowrap hover:bg-[var(--primary-btn-hover)] transition-colors cursor-pointer shrink-0"
                    >
                      Use{' '}
                      {validationNotice.suggestedType === 'include'
                        ? '«include»'
                        : validationNotice.suggestedType === 'extend'
                          ? '«extend»'
                          : validationNotice.suggestedType === 'generalization'
                            ? 'Generalization'
                            : 'Association'}
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setValidationNotice(null)}
                  className="p-0.5 rounded-[4px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer shrink-0"
                  title="Dismiss"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Drop Connection on Empty Canvas: "Create Connected Element" Menu */}
          <AnimatePresence>
            {dropCreateMenu && (
              <DropCreateMenu
                menu={dropCreateMenu}
                onSelect={createConnectedElement}
                onClose={() => setDropCreateMenu(null)}
              />
            )}
          </AnimatePresence>

          {/* Right-Click Edge Context Menu (Item 2) */}
          <AnimatePresence>
            {edgeContextMenu &&
              (() => {
                const targetEdge = edges.find(
                  (e) => e.id === edgeContextMenu.edgeId
                )
                if (!targetEdge) return null
                const sNode = nodes.find((n) => n.id === targetEdge.source)
                const tNode = nodes.find((n) => n.id === targetEdge.target)
                const allowed = getAllowedRelationshipTypes(
                  sNode?.type,
                  tNode?.type
                )
                const currentRel =
                  (targetEdge.data?.relationshipType as UmlRelationshipType) ||
                  'association'

                return (
                  <CanvasContextMenu
                    x={edgeContextMenu.clientX}
                    y={edgeContextMenu.clientY}
                    estimatedHeight={230}
                  >
                    {(
                      [
                        { id: 'association', label: 'Association' },
                        { id: 'include', label: '«include»' },
                        { id: 'extend', label: '«extend»' },
                        { id: 'generalization', label: 'Generalization' },
                      ] as const
                    )
                      .filter(
                        (r) => allowed.length === 0 || allowed.includes(r.id)
                      )
                      .map((r) => (
                        <ContextMenuItem
                          key={r.id}
                          label={r.label}
                          checked={currentRel === r.id}
                          onClick={() => {
                            handleUpdateEdgeData(targetEdge.id, {
                              relationshipType: r.id,
                            })
                            setEdgeContextMenu(null)
                          }}
                        />
                      ))}

                    <ContextMenuDivider />
                    <ContextMenuItem
                      label="Flip direction"
                      onClick={() => {
                        handleFlipEdge(targetEdge.id)
                        setEdgeContextMenu(null)
                      }}
                    />
                    <ContextMenuItem
                      label="Delete connection"
                      shortcut="⌫"
                      danger
                      onClick={() => {
                        handleDeleteEdge(targetEdge.id)
                        setEdgeContextMenu(null)
                      }}
                    />
                  </CanvasContextMenu>
                )
              })()}

            {nodeContextMenu &&
              (() => {
                const targetNode = nodes.find(
                  (n) => n.id === nodeContextMenu.nodeId
                )
                if (!targetNode) return null

                return (
                  <CanvasContextMenu
                    x={nodeContextMenu.clientX}
                    y={nodeContextMenu.clientY}
                    estimatedHeight={210}
                  >
                    <ContextMenuItem
                      label="Copy"
                      shortcut="⌘ + C"
                      onClick={() => {
                        handleCopy()
                        setNodeContextMenu(null)
                      }}
                    />
                    <ContextMenuItem
                      label="Duplicate"
                      shortcut="⌘ + D"
                      onClick={() => {
                        handleDuplicateNode(targetNode.id)
                        setNodeContextMenu(null)
                      }}
                    />
                    <ContextMenuDivider />
                    <ContextMenuItem
                      label="Auto-tidy layout"
                      onClick={() => {
                        handleTidyLayout()
                        setNodeContextMenu(null)
                      }}
                    />
                    <ContextMenuItem
                      label="Fit view"
                      onClick={() => {
                        reactFlowInstance?.fitView({
                          padding: 0.2,
                          duration: 300,
                        })
                        setNodeContextMenu(null)
                      }}
                    />
                    <ContextMenuDivider />
                    <ContextMenuItem
                      label="Delete element"
                      shortcut="⌫"
                      danger
                      onClick={() => {
                        pushSnapshot()
                        const removedIds = expandIdsWithBoundaryChildren(
                          new Set([targetNode.id]),
                          nodes
                        )
                        setNodes((nds) => nds.filter((n) => !removedIds.has(n.id)))
                        setEdges((eds) =>
                          eds.filter(
                            (e) =>
                              !removedIds.has(e.source) &&
                              !removedIds.has(e.target)
                          )
                        )
                        setNodeContextMenu(null)
                      }}
                    />
                  </CanvasContextMenu>
                )
              })()}

            {paneContextMenu && (() => {
              const addOptions: Array<{
                type: Parameters<typeof handleAddNode>[0]
                label: string
              }> =
                diagramType === 'er'
                  ? [
                      { type: 'erEntity', label: 'Add entity' },
                      { type: 'note', label: 'Add note' },
                    ]
                  : diagramType === 'class'
                    ? [
                        { type: 'umlClass', label: 'Add class' },
                        { type: 'note', label: 'Add note' },
                      ]
                    : diagramType === 'dfd'
                      ? [
                          { type: 'dfdProcess', label: 'Add process' },
                          { type: 'dfdDataStore', label: 'Add data store' },
                          { type: 'dfdExternalEntity', label: 'Add external entity' },
                          { type: 'note', label: 'Add note' },
                        ]
                      : [
                          { type: 'useCase', label: 'Add use case' },
                          { type: 'actor', label: 'Add actor' },
                          { type: 'boundary', label: 'Add system boundary' },
                          { type: 'note', label: 'Add note' },
                        ]

              const hasClipboard = Boolean(clipboardRef.current?.nodes.length)

              return (
                <CanvasContextMenu
                  x={paneContextMenu.clientX}
                  y={paneContextMenu.clientY}
                  estimatedHeight={390}
                >
                  <ContextMenuItem
                    label="Paste"
                    shortcut="⌘ + V"
                    disabled={!hasClipboard}
                    onClick={() => {
                      handlePaste()
                      setPaneContextMenu(null)
                    }}
                  />
                  <ContextMenuItem
                    label="Select all"
                    shortcut="⌘ + A"
                    onClick={() => {
                      setNodes((nds) => nds.map((n) => ({ ...n, selected: true })))
                      setEdges((eds) => eds.map((e) => ({ ...e, selected: true })))
                      setPaneContextMenu(null)
                    }}
                  />

                  <ContextMenuDivider />

                  {addOptions.map((opt) => (
                    <ContextMenuItem
                      key={opt.type}
                      label={opt.label}
                      onClick={() => {
                        handleAddNode(opt.type, {
                          position: {
                            x: paneContextMenu.flowX,
                            y: paneContextMenu.flowY,
                          },
                        })
                        setPaneContextMenu(null)
                      }}
                    />
                  ))}

                  <ContextMenuDivider />

                  <ContextMenuItem
                    label="Auto-tidy layout"
                    onClick={() => {
                      handleTidyLayout()
                      setPaneContextMenu(null)
                    }}
                  />
                  <ContextMenuItem
                    label="Fit view"
                    onClick={() => {
                      reactFlowInstance?.fitView({ padding: 0.2, duration: 300 })
                      setPaneContextMenu(null)
                    }}
                  />
                  {(canUndo || canRedo) && (
                    <>
                      <ContextMenuItem
                        label="Undo"
                        shortcut="⌘ + Z"
                        disabled={!canUndo}
                        onClick={() => {
                          handleUndo()
                          setPaneContextMenu(null)
                        }}
                      />
                      <ContextMenuItem
                        label="Redo"
                        shortcut="⌘ + ⇧ + Z"
                        disabled={!canRedo}
                        onClick={() => {
                          handleRedo()
                          setPaneContextMenu(null)
                        }}
                      />
                    </>
                  )}

                  <ContextMenuDivider />

                  <ContextMenuItem
                    label="Show grid"
                    shortcut="G"
                    checked={showGrid}
                    onClick={() => {
                      setShowGrid((v) => !v)
                      setPaneContextMenu(null)
                    }}
                  />
                  <ContextMenuItem
                    label="Snap to grid"
                    checked={snapToGrid}
                    onClick={() => {
                      setSnapToGrid((v) => !v)
                      setPaneContextMenu(null)
                    }}
                  />
                  <ContextMenuItem
                    label="Snap objects"
                    checked={snapObjects}
                    onClick={() => {
                      setSnapObjects((v) => !v)
                      setPaneContextMenu(null)
                    }}
                  />
                </CanvasContextMenu>
              )
            })()}
          </AnimatePresence>

          <UmlMarkers />
          {puzzle?.emptyStateHint}
          <ReactFlow
            nodes={
              puzzle?.highlightedNodeIds && puzzle.highlightedNodeIds.length > 0
                ? nodes.map((n) =>
                    puzzle.highlightedNodeIds!.includes(n.id)
                      ? {
                          ...n,
                          className: `${n.className || ''} ring-2 ring-rose-500/85 ring-offset-2 rounded-xl`,
                        }
                      : n
                  )
                : nodes
            }
            edges={edges}
            nodeTypes={UML_NODE_TYPES}
            edgeTypes={UML_EDGE_TYPES}
            onNodesChange={handleNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeDragStart={onNodeDragStart}
            onNodeDrag={onNodeDrag}
            onNodeDragStop={onNodeDragStop}
            onConnect={onConnect}
            onConnectStart={onConnectStart}
            onConnectEnd={onConnectEnd}
            isValidConnection={(conn) => conn.source !== conn.target}
            onReconnect={onReconnect}
            onPaneClick={onPaneClick}
            onPaneContextMenu={onPaneContextMenu}
            onNodeContextMenu={onNodeContextMenu}
            onEdgeContextMenu={onEdgeContextMenu}
            edgesReconnectable
            connectionLineType={
              defaultRoutingStyle === 'orthogonal'
                ? ConnectionLineType.SmoothStep
                : defaultRoutingStyle === 'bezier'
                  ? ConnectionLineType.Bezier
                  : ConnectionLineType.Straight
            }
            connectionLineStyle={{
              stroke: 'var(--primary-btn)',
              strokeWidth: 2,
            }}
            reconnectRadius={14}
            elevateEdgesOnSelect
            connectionMode={ConnectionMode.Loose}
            connectionRadius={28}
            onSelectionChange={onSelectionChange}
            selectionMode={SelectionMode.Partial}
            multiSelectionKeyCode={MULTI_SELECTION_KEY_CODES}
            selectionKeyCode={null}
            selectionOnDrag={isShiftPressed}
            panOnDrag={!isShiftPressed}
            panActivationKeyCode="Space"
            snapToGrid={snapToGrid}
            snapGrid={[20, 20]}
            zoomOnDoubleClick={false}
            fitView
            fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
            minZoom={0.25}
            maxZoom={2.4}
            deleteKeyCode={['Backspace', 'Delete']}
            proOptions={{ hideAttribution: true }}
            style={{ width: '100%', height: '100%' }}
          >
            {/* Smart Alignment Guide Lines (On by Default, Hold Shift to Disable) */}
            {(alignmentGuides.vertical || alignmentGuides.horizontal) && (
              <ViewportPortal>
                <svg
                  style={{
                    overflow: 'visible',
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: 1,
                    height: 1,
                    pointerEvents: 'none',
                    zIndex: 99999,
                  }}
                >
                  {alignmentGuides.vertical && (
                    <g>
                      <line
                        x1={alignmentGuides.vertical.x}
                        y1={alignmentGuides.vertical.y1}
                        x2={alignmentGuides.vertical.x}
                        y2={alignmentGuides.vertical.y2}
                        stroke="var(--primary-btn)"
                        strokeWidth={1.5}
                        strokeDasharray="4,4"
                      />
                      <circle
                        cx={alignmentGuides.vertical.x}
                        cy={alignmentGuides.vertical.y1}
                        r={3}
                        fill="var(--primary-btn)"
                      />
                      <circle
                        cx={alignmentGuides.vertical.x}
                        cy={alignmentGuides.vertical.y2}
                        r={3}
                        fill="var(--primary-btn)"
                      />
                    </g>
                  )}
                  {alignmentGuides.horizontal && (
                    <g>
                      <line
                        x1={alignmentGuides.horizontal.x1}
                        y1={alignmentGuides.horizontal.y}
                        x2={alignmentGuides.horizontal.x2}
                        y2={alignmentGuides.horizontal.y}
                        stroke="var(--primary-btn)"
                        strokeWidth={1.5}
                        strokeDasharray="4,4"
                      />
                      <circle
                        cx={alignmentGuides.horizontal.x1}
                        cy={alignmentGuides.horizontal.y}
                        r={3}
                        fill="var(--primary-btn)"
                      />
                      <circle
                        cx={alignmentGuides.horizontal.x2}
                        cy={alignmentGuides.horizontal.y}
                        r={3}
                        fill="var(--primary-btn)"
                      />
                    </g>
                  )}
                </svg>
              </ViewportPortal>
            )}

            {showGrid && (
              <Background
                variant={BackgroundVariant.Dots}
                gap={20}
                size={1}
                color="currentColor"
                className="text-[var(--text-tertiary)] opacity-45"
              />
            )}
            <Controls
              showInteractive={false}
              className="!mb-14 sm:!mb-0 !bg-[var(--bg-primary)] !border-[var(--border-default)] !rounded-xl !shadow-xs overflow-hidden"
            />
            {/* Unified QuickCreate ghost preview when hovering a selected node's handle */}
            {hoveredHandle &&
              selectedNodes.length === 1 &&
              selectedNodes[0].id === hoveredHandle.nodeId &&
              (() => {
                const active = nodes.find((n) => n.id === hoveredHandle.nodeId)
                if (!active || active.type === 'boundary' || active.dragging) {
                  return null
                }
                return (
                  <QuickCreatePreview
                    sourceNode={active}
                    allNodes={nodes}
                    diagramType={diagramType}
                    hoverDir={hoveredHandle.dir}
                    cycleIndex={quickCreateCycleIndex}
                  />
                )
              })()}
          </ReactFlow>

          {/* Direct-Manipulation Bottom Dock */}
          <StudioBottomDock
            diagramType={diagramType}
            onAddNode={(type) => handleAddNode(type)}
            onTidyLayout={handleTidyLayout}
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            onOpenShortcuts={() => setIsShortcutsOpen(true)}
          />

          {/* Interactive Custom Export Boundary Selector */}
          {isDrawingExportBoundary && (
            <div
              className="absolute inset-0 z-40 cursor-crosshair select-none bg-black/15"
              onMouseDown={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                const x = e.clientX - rect.left
                const y = e.clientY - rect.top
                setExportDragRect({
                  startX: x,
                  startY: y,
                  currentX: x,
                  currentY: y,
                })
              }}
              onMouseMove={(e) => {
                if (!exportDragRect) return
                const rect = e.currentTarget.getBoundingClientRect()
                setExportDragRect((prev) =>
                  prev
                    ? {
                        ...prev,
                        currentX: e.clientX - rect.left,
                        currentY: e.clientY - rect.top,
                      }
                    : null
                )
              }}
              onMouseUp={(e) => {
                if (!exportDragRect) return
                const rect = e.currentTarget.getBoundingClientRect()
                const endX = e.clientX - rect.left
                const endY = e.clientY - rect.top
                const minX = Math.min(exportDragRect.startX, endX)
                const minY = Math.min(exportDragRect.startY, endY)
                const maxX = Math.max(exportDragRect.startX, endX)
                const maxY = Math.max(exportDragRect.startY, endY)
                setExportDragRect(null)

                if (maxX - minX >= 12 && maxY - minY >= 12) {
                  const topLeft = reactFlowInstance.screenToFlowPosition({
                    x: rect.left + minX,
                    y: rect.top + minY,
                  })
                  const bottomRight = reactFlowInstance.screenToFlowPosition({
                    x: rect.left + maxX,
                    y: rect.top + maxY,
                  })
                  setCustomExportBounds({
                    x: topLeft.x,
                    y: topLeft.y,
                    width: Math.max(20, bottomRight.x - topLeft.x),
                    height: Math.max(20, bottomRight.y - topLeft.y),
                  })
                  setExportBoundary('custom')
                  setIsDrawingExportBoundary(false)
                  setShowExportModal(true)
                }
              }}
            >
              <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-primary)] border border-[var(--border-default)] shadow-lg text-xs text-[var(--text-primary)] pointer-events-auto">
                <span className="font-medium">
                  Drag to select export boundary
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    setExportDragRect(null)
                    setIsDrawingExportBoundary(false)
                    setShowExportModal(true)
                  }}
                  className="px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] hover:bg-[var(--hover-bg)] text-[11px] text-[var(--text-secondary)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              {exportDragRect && (
                <div
                  className="absolute border-2 border-blue-500 bg-blue-500/15 pointer-events-none"
                  style={{
                    left: Math.min(exportDragRect.startX, exportDragRect.currentX),
                    top: Math.min(exportDragRect.startY, exportDragRect.currentY),
                    width: Math.abs(exportDragRect.currentX - exportDragRect.startX),
                    height: Math.abs(exportDragRect.currentY - exportDragRect.startY),
                  }}
                />
              )}
            </div>
          )}
        </div>

        {/* Right Properties Inspector */}
        {(() => {
          const activeNode =
            selectedNodes.length === 1
              ? nodes.find((n) => n.id === selectedNodes[0].id) || selectedNodes[0]
              : null
          const activeEdge =
            selectedEdges.length === 1
              ? edges.find((e) => e.id === selectedEdges[0].id) || selectedEdges[0]
              : null
          const selNodeIds = new Set(selectedNodes.map((n) => n.id))
          const currentNodes = nodes.filter((n) => selNodeIds.has(n.id) || n.selected)
          const selEdgeIds = new Set(selectedEdges.map((e) => e.id))
          const currentEdges = edges.filter((e) => selEdgeIds.has(e.id) || e.selected)

          return (
            <StudioInspector
              selectedNode={activeNode}
              selectedEdge={activeEdge}
              selectedNodes={currentNodes}
              selectedEdges={currentEdges}
              onUpdateNodeData={handleUpdateNodeData}
              onUpdateNodePosition={handleUpdateNodePosition}
              onUpdateEdgeData={handleUpdateEdgeData}
              onDeleteNode={handleDeleteNode}
              onDuplicateNode={handleDuplicateNode}
              onFlipEdgeDirection={handleFlipEdge}
              onReconnectEdge={handleReconnectEdge}
              onDeleteSelected={handleDeleteSelected}
              onDuplicateSelected={handleDuplicateSelected}
              onDeselectAll={handleDeselectAll}
              onAlignSelected={handleAlignSelected}
              defaultRoutingStyle={defaultRoutingStyle}
              onDefaultRoutingStyleChange={handleDefaultRoutingStyleChange}
              onChangeAllLabelsCasing={handleChangeAllLabelsCasing}
              diagramTitle={title}
              diagramType={diagramType}
              allNodes={nodes}
              allEdges={edges}
              isOpen={isInspectorOpen}
              onToggleOpen={() => setIsInspectorOpen(!isInspectorOpen)}
            />
          )
        })()}
      </div>

      {/* Cmd+K Command Palette Modal */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        commands={buildStudioCommands({
          diagramType,
          onAddNode: (t) => handleAddNode(t),
          onTidyLayout: handleTidyLayout,
          onSetRoutingStyle: handleDefaultRoutingStyleChange,
          onFitView: handleFitView,
          onCopyPngClipboard: handleCopyPngClipboard,
          onExportPng: handleExportPng,
          onExportSvg: handleExportSvg,
          onCopyPlantUml: handleCopyPlantUml,
          onExportPlantUml: handleExportPlantUml,
          onCopyMermaid: handleCopyMermaid,
          onExportMermaid: handleExportMermaid,
          onSaveSnapshot: () => handleSaveSnapshot('Manual Checkpoint'),
          onUndo: handleUndo,
          onRedo: handleRedo,
          onOpenShortcuts: () => setIsShortcutsOpen(true),
          onChangeAllLabelsCasing: handleChangeAllLabelsCasing,
          onClearCanvas: handleClearCanvas,
        })}
      />

      {/* ? Keyboard Shortcuts Overlay Modal */}
      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      <ExportDiagramModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        format={exportFormat}
        onFormatChange={setExportFormat}
        pixelRatio={exportPixelRatio}
        onPixelRatioChange={setExportPixelRatio}
        quality={exportQuality}
        onQualityChange={setExportQuality}
        boundary={exportBoundary}
        onBoundaryChange={setExportBoundary}
        padding={exportPadding}
        onPaddingChange={setExportPadding}
        background={exportBackground}
        onBackgroundChange={setExportBackground}
        hasSelection={selectedNodes.length > 0}
        hasNodes={nodes.length > 0}
        customBounds={customExportBounds}
        onStartCustomRegionSelect={() => {
          setShowExportModal(false)
          setIsDrawingExportBoundary(true)
        }}
        previewDimensions={computeExportDimensions(canvasRef.current, {
          format: exportFormat,
          pixelRatio: exportPixelRatio,
          boundary: exportBoundary,
          padding: exportPadding,
          customBounds: customExportBounds,
          nodes,
          selectedNodeIds: selectedNodes.map((n) => n.id),
        })}
        isExporting={isExporting}
        onExport={handleRunCustomExport}
      />

      <ConfirmDialog
        isOpen={confirmDialog !== null}
        title={confirmDialog?.title ?? ''}
        description={confirmDialog?.description ?? ''}
        confirmLabel={confirmDialog?.confirmLabel}
        variant={confirmDialog?.variant}
        onConfirm={() => confirmDialog?.onConfirm()}
        onCancel={() => setConfirmDialog(null)}
      />
    </div>
  )
}

export function StudioCanvas({ diagramId, puzzle }: StudioCanvasProps) {
  return (
    <ReactFlowProvider>
      <StudioCanvasInner diagramId={diagramId} puzzle={puzzle} />
    </ReactFlowProvider>
  )
}
