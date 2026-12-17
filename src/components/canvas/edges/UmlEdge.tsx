import { memo, useState, useRef, useEffect, useMemo } from 'react'
import {
  BaseEdge,
  EdgeLabelRenderer,
  Position,
  getStraightPath,
  getBezierPath,
  useNodes,
  useEdges,
  useReactFlow,
  useViewport,
  type EdgeProps,
} from '@xyflow/react'
import { motion, AnimatePresence } from 'motion/react'
import { Trash2, ArrowLeftRight, RotateCcw } from 'lucide-react'
import { useIsMultiSelectActive } from '../useSelectionState'
import { getAllowedRelationshipTypes } from '../../../lib/umlValidation'
import {
  getFloatingEdgeParams,
  getBorderIntersectionPoint,
  getNodeBox,
  getNodeHandles,
  getHandlePointAtOffset,
  parseHandlePosition,
  parseRowIdFromHandle,
} from '../../../lib/floatingEdges'
import {
  getOrthogonalPoints,
  getOrthogonalSegments,
  pointsToSmoothSvgPath,
  prepareDragTopology,
  applySegmentDrag,
  simplifyPoints,
} from '../../../lib/orthogonalRouting'
import {
  getCurvePoints,
  getCurveSegments,
  pointsToSmoothCurve,
  prepareCurveDragTopology,
  applyCurveDrag,
  simplifyCurvePoints,
} from '../../../lib/curveRouting'
import type { UmlEdgeData, UmlRelationshipType } from '../../../types/game'

interface UmlEdgeProps extends EdgeProps {
  data?: UmlEdgeData
}

export const UmlEdge = memo(
  ({
    id,
    source,
    target,
    sourceHandleId,
    targetHandleId,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    data,
    selected,
  }: UmlEdgeProps) => {
    const nodes = useNodes()
    const edges = useEdges()
    const { setEdges, setNodes, screenToFlowPosition } = useReactFlow()
    const { zoom } = useViewport()

    const [isHovered, setIsHovered] = useState(false)
    const [draggingEnd, setDraggingEnd] = useState<{
      end: 'source' | 'target'
      x: number
      y: number
      hoveredNodeId: string | null
      hoveredHandleId: string | null
      hoveredAnchorOffset?: number
      hoveredRowId?: string | null
    } | null>(null)
    const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const handleMouseEnter = () => {
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current)
        hoverTimeoutRef.current = null
      }
      setIsHovered(true)
    }

    const handleMouseLeave = () => {
      hoverTimeoutRef.current = setTimeout(() => {
        setIsHovered(false)
      }, 150)
    }

    useEffect(() => {
      return () => {
        if (hoverTimeoutRef.current) {
          clearTimeout(hoverTimeoutRef.current)
        }
      }
    }, [])

    const sourceNode = useMemo(
      () => nodes.find((n) => n.id === source),
      [nodes, source]
    )
    const targetNode = useMemo(
      () => nodes.find((n) => n.id === target),
      [nodes, target]
    )

    // Parallel offset if multiple edges connect the same two nodes
    const parallelOffset = useMemo(() => {
      const pairEdges = edges.filter(
        (e) =>
          (e.source === source && e.target === target) ||
          (e.source === target && e.target === source)
      )
      if (pairEdges.length <= 1) return 0
      const idx = pairEdges.findIndex((e) => e.id === id)
      return (idx - (pairEdges.length - 1) / 2) * 28
    }, [edges, source, target, id])

    const defaultStyleForEdge =
      data?.relationshipType === 'data_flow' ||
      data?.relationshipType === 'er' ||
      sourceNode?.type?.startsWith('dfd') ||
      targetNode?.type?.startsWith('dfd') ||
      sourceNode?.type === 'erEntity' ||
      targetNode?.type === 'erEntity' ||
      sourceNode?.type === 'umlClass' ||
      targetNode?.type === 'umlClass'
        ? 'orthogonal'
        : 'straight'
    const routingStyle = data?.routingStyle || defaultStyleForEdge
    const rawWaypoints = data?.waypoints
    const orthogonalOffset = data?.orthogonalOffset
    const curveOffset = data?.curveOffset
    const sourceAnchorOffset =
      typeof data?.sourceAnchorOffset === 'number' ? data.sourceAnchorOffset : 0
    const targetAnchorOffset =
      typeof data?.targetAnchorOffset === 'number' ? data.targetAnchorOffset : 0
    const sourceRowId =
      typeof data?.sourceRowId === 'string'
        ? data.sourceRowId
        : parseRowIdFromHandle(sourceHandleId)
    const targetRowId =
      typeof data?.targetRowId === 'string'
        ? data.targetRowId
        : parseRowIdFromHandle(targetHandleId)
    const hasManualOverride =
      (routingStyle === 'orthogonal' &&
        ((rawWaypoints && rawWaypoints.length > 0) ||
          orthogonalOffset !== undefined)) ||
      (routingStyle === 'bezier' &&
        ((rawWaypoints && rawWaypoints.length > 0) ||
          curveOffset !== undefined))

    // Track established handle positions and node positions to prevent disorienting auto-shifting
    const establishedSourcePosRef = useRef<Position | null>(null)
    const establishedTargetPosRef = useRef<Position | null>(null)
    const prevSourcePosRef = useRef<{ x: number; y: number } | null>(null)
    const prevTargetPosRef = useRef<{ x: number; y: number } | null>(null)

    // Compute floating border intersection coordinates so lines connect to the nearest border point
    const { sx, sy, tx, ty, sourcePos, targetPos } = useMemo(() => {
      if (draggingEnd && sourceNode && targetNode) {
        const hoveredNode = draggingEnd.hoveredNodeId
          ? nodes.find((n) => n.id === draggingEnd.hoveredNodeId)
          : null

        if (draggingEnd.end === 'source') {
          if (hoveredNode && hoveredNode.id !== target) {
            return getFloatingEdgeParams(
              hoveredNode,
              targetNode,
              0,
              draggingEnd.hoveredHandleId,
              targetHandleId || establishedTargetPosRef.current,
              rawWaypoints,
              establishedTargetPosRef.current,
              null,
              {
                sourceAnchorOffset: draggingEnd.hoveredAnchorOffset ?? 0,
                targetAnchorOffset,
                sourceRowId: draggingEnd.hoveredRowId ?? null,
                targetRowId,
              }
            )
          }
          const tPosToUse =
            parseHandlePosition(targetHandleId) ||
            establishedTargetPosRef.current
          const tInt = tPosToUse
            ? getHandlePointAtOffset(
                targetNode,
                tPosToUse,
                targetAnchorOffset,
                targetRowId
              )
            : getBorderIntersectionPoint(targetNode, {
                x: draggingEnd.x,
                y: draggingEnd.y,
              })
          return {
            sx: draggingEnd.x,
            sy: draggingEnd.y,
            tx: tInt.x,
            ty: tInt.y,
            sourcePos: sourcePosition,
            targetPos: tInt.position,
          }
        } else {
          if (hoveredNode && hoveredNode.id !== source) {
            return getFloatingEdgeParams(
              sourceNode,
              hoveredNode,
              0,
              sourceHandleId || establishedSourcePosRef.current,
              draggingEnd.hoveredHandleId,
              rawWaypoints,
              null,
              establishedSourcePosRef.current,
              {
                sourceAnchorOffset,
                targetAnchorOffset: draggingEnd.hoveredAnchorOffset ?? 0,
                sourceRowId,
                targetRowId: draggingEnd.hoveredRowId ?? null,
              }
            )
          }
          const sPosToUse =
            parseHandlePosition(sourceHandleId) ||
            establishedSourcePosRef.current
          const sInt = sPosToUse
            ? getHandlePointAtOffset(
                sourceNode,
                sPosToUse,
                sourceAnchorOffset,
                sourceRowId
              )
            : getBorderIntersectionPoint(sourceNode, {
                x: draggingEnd.x,
                y: draggingEnd.y,
              })
          return {
            sx: sInt.x,
            sy: sInt.y,
            tx: draggingEnd.x,
            ty: draggingEnd.y,
            sourcePos: sInt.position,
            targetPos: targetPosition,
          }
        }
      }

      if (sourceNode && targetNode) {
        const sCur = sourceNode.position
        const tCur = targetNode.position
        const prevS = prevSourcePosRef.current
        const prevT = prevTargetPosRef.current

        const sMoved = Boolean(
          prevS &&
            (Math.abs(prevS.x - sCur.x) > 0.5 ||
              Math.abs(prevS.y - sCur.y) > 0.5)
        )
        const tMoved = Boolean(
          prevT &&
            (Math.abs(prevT.x - tCur.x) > 0.5 ||
              Math.abs(prevT.y - tCur.y) > 0.5)
        )

        const isSourceShifting =
          Boolean(sourceNode.dragging) || (sMoved && !tMoved)
        const isTargetShifting =
          Boolean(targetNode.dragging) || (tMoved && !sMoved)

        let lockedTargetPos: Position | null = null
        let lockedSourcePos: Position | null = null

        if (isSourceShifting && !isTargetShifting) {
          // Source is shifting: pin the other end (target) so it never auto-shifts
          lockedTargetPos = establishedTargetPosRef.current
        } else if (isTargetShifting && !isSourceShifting) {
          // Target is shifting: pin the other end (source) so it never auto-shifts
          lockedSourcePos = establishedSourcePosRef.current
        } else if (
          establishedTargetPosRef.current &&
          establishedSourcePosRef.current
        ) {
          // Idle or both moving together: keep established handles locked
          lockedTargetPos = establishedTargetPosRef.current
          lockedSourcePos = establishedSourcePosRef.current
        }

        const params = getFloatingEdgeParams(
          sourceNode,
          targetNode,
          parallelOffset,
          sourceHandleId,
          targetHandleId,
          rawWaypoints,
          lockedTargetPos,
          lockedSourcePos,
          {
            sourceAnchorOffset,
            targetAnchorOffset,
            sourceRowId,
            targetRowId,
          }
        )

        establishedSourcePosRef.current = params.sourcePos
        establishedTargetPosRef.current = params.targetPos
        prevSourcePosRef.current = { x: sCur.x, y: sCur.y }
        prevTargetPosRef.current = { x: tCur.x, y: tCur.y }

        return params
      }

      return {
        sx: sourceX,
        sy: sourceY,
        tx: targetX,
        ty: targetY,
        sourcePos: sourcePosition,
        targetPos: targetPosition,
      }
    }, [
      draggingEnd,
      nodes,
      source,
      target,
      sourceHandleId,
      targetHandleId,
      sourceNode,
      targetNode,
      parallelOffset,
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourcePosition,
      targetPosition,
      rawWaypoints,
      sourceAnchorOffset,
      targetAnchorOffset,
      sourceRowId,
      targetRowId,
    ])

    // Compute full curve points & segments
    const curvePoints = useMemo(() => {
      if (routingStyle !== 'bezier') return []
      return getCurvePoints(
        { x: sx, y: sy },
        { x: tx, y: ty },
        rawWaypoints,
        curveOffset
      )
    }, [routingStyle, sx, sy, tx, ty, rawWaypoints, curveOffset])

    const curveSegments = useMemo(() => {
      if (routingStyle !== 'bezier' || curvePoints.length < 2) return []
      return getCurveSegments(curvePoints)
    }, [routingStyle, curvePoints])

    // Compute full orthogonal polyline points
    const orthogonalPoints = useMemo(() => {
      if (routingStyle !== 'orthogonal') return []
      return getOrthogonalPoints(
        { x: sx, y: sy },
        { x: tx, y: ty },
        sourcePos,
        targetPos,
        rawWaypoints,
        orthogonalOffset
      )
    }, [
      routingStyle,
      sx,
      sy,
      tx,
      ty,
      sourcePos,
      targetPos,
      rawWaypoints,
      orthogonalOffset,
    ])

    const orthogonalSegments = useMemo(() => {
      if (routingStyle !== 'orthogonal' || orthogonalPoints.length < 2) return []
      return getOrthogonalSegments(orthogonalPoints)
    }, [routingStyle, orthogonalPoints])

    const labelT =
      typeof data?.labelT === 'number' && data.labelT >= 0.1 && data.labelT <= 0.9
        ? data.labelT
        : 0.5
    const isLabelLocked = Boolean(data?.labelLocked)

    const [edgePath, labelX, labelY, guideLinePath] = useMemo(() => {
      const getPolylinePointAt = (
        segs: Array<{
          start: { x: number; y: number }
          end: { x: number; y: number }
          length: number
        }>,
        fraction = 0.5
      ) => {
        if (segs.length === 0) return null
        const total = segs.reduce((acc, s) => acc + s.length, 0)
        if (total === 0) return segs[0].start
        let rem = total * fraction
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i]
          if (rem <= s.length || i === segs.length - 1) {
            const t = s.length > 0 ? Math.max(0, Math.min(1, rem / s.length)) : 0.5
            return {
              x: s.start.x + (s.end.x - s.start.x) * t,
              y: s.start.y + (s.end.y - s.start.y) * t,
            }
          }
          rem -= s.length
        }
        return segs[0].start
      }

      if (routingStyle === 'orthogonal') {
        const path = pointsToSmoothSvgPath(orthogonalPoints, 8)
        const mid = getPolylinePointAt(orthogonalSegments, labelT)
        const lx = mid ? mid.x : sx + (tx - sx) * labelT
        const ly = mid ? mid.y : sy + (ty - sy) * labelT
        return [path, lx, ly, null]
      }
      if (routingStyle === 'bezier') {
        if (curvePoints.length > 2) {
          const path = pointsToSmoothCurve(curvePoints, sourcePos, targetPos)
          const guide = curvePoints
            .map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`))
            .join(' ')
          const mid = getPolylinePointAt(curveSegments, labelT)
          const midIdx = Math.floor(curvePoints.length / 2)
          const lx = mid ? mid.x : curvePoints[midIdx].x
          const ly = mid ? mid.y : curvePoints[midIdx].y
          return [path, lx, ly, guide]
        }
        const [path, lx, ly] = getBezierPath({
          sourceX: sx,
          sourceY: sy,
          sourcePosition: sourcePos,
          targetX: tx,
          targetY: ty,
          targetPosition: targetPos,
        })
        if (labelT !== 0.5) {
          const dist = Math.hypot(tx - sx, ty - sy)
          const c = Math.max(24, dist * 0.35)
          const cp1 = {
            x:
              sourcePos === Position.Right
                ? sx + c
                : sourcePos === Position.Left
                  ? sx - c
                  : sx,
            y:
              sourcePos === Position.Bottom
                ? sy + c
                : sourcePos === Position.Top
                  ? sy - c
                  : sy,
          }
          const cp2 = {
            x:
              targetPos === Position.Right
                ? tx + c
                : targetPos === Position.Left
                  ? tx - c
                  : tx,
            y:
              targetPos === Position.Bottom
                ? ty + c
                : targetPos === Position.Top
                  ? ty - c
                  : ty,
          }
          const u = 1 - labelT
          return [
            path,
            u * u * u * sx +
              3 * u * u * labelT * cp1.x +
              3 * u * labelT * labelT * cp2.x +
              labelT * labelT * labelT * tx,
            u * u * u * sy +
              3 * u * u * labelT * cp1.y +
              3 * u * labelT * labelT * cp2.y +
              labelT * labelT * labelT * ty,
            null,
          ]
        }
        return [path, lx, ly, null]
      }
      const [path, lx, ly] = getStraightPath({
        sourceX: sx,
        sourceY: sy,
        targetX: tx,
        targetY: ty,
      })
      return [
        path,
        labelT !== 0.5 ? sx + (tx - sx) * labelT : lx,
        labelT !== 0.5 ? sy + (ty - sy) * labelT : ly,
        null,
      ]
    }, [
      routingStyle,
      sx,
      sy,
      tx,
      ty,
      sourcePos,
      targetPos,
      orthogonalPoints,
      orthogonalSegments,
      curvePoints,
      curveSegments,
      labelT,
    ])

    const allowedTypes = useMemo(
      () => getAllowedRelationshipTypes(sourceNode?.type, targetNode?.type),
      [sourceNode?.type, targetNode?.type]
    )

    const relationshipType: UmlRelationshipType =
      data?.relationshipType || 'association'
    const condition = data?.condition

    // Determine styles based on UML 2.5 / ER relationship
    let strokeDasharray = 'none'
    let markerStart = ''
    let markerEnd = ''
    let stereotypeText = ''
    let subText = ''
    let textColor = 'var(--text-secondary)'

    const erSourceCard = data?.erSourceCardinality || 'one_only'
    const erTargetCard = data?.erTargetCardinality || 'zero_or_many'
    const erIdentifying = Boolean(data?.erIdentifying)

    switch (relationshipType) {
      case 'include':
        strokeDasharray = '6,4'
        markerEnd = 'url(#uml-arrowhead)'
        stereotypeText = '«include»'
        textColor = 'var(--notion-blue-text)'
        break
      case 'extend':
        strokeDasharray = '6,4'
        markerEnd = 'url(#uml-arrowhead)'
        stereotypeText = '«extend»'
        subText = condition ? `[${condition}]` : ''
        textColor = 'var(--notion-yellow-text)'
        break
      case 'generalization':
        strokeDasharray = 'none'
        markerEnd = 'url(#uml-generalization)'
        stereotypeText = data?.label || ''
        textColor = 'var(--notion-green-text)'
        break
      case 'realization':
        strokeDasharray = '6,4'
        markerEnd = 'url(#uml-generalization)'
        stereotypeText = data?.label || ''
        textColor = 'var(--notion-purple-text)'
        break
      case 'aggregation':
        strokeDasharray = 'none'
        markerEnd = 'url(#uml-aggregation)'
        stereotypeText = data?.label || ''
        textColor = 'var(--text-primary)'
        break
      case 'composition':
        strokeDasharray = 'none'
        markerEnd = 'url(#uml-composition)'
        stereotypeText = data?.label || ''
        textColor = 'var(--text-primary)'
        break
      case 'dependency':
        strokeDasharray = '6,4'
        markerEnd = 'url(#uml-arrowhead)'
        stereotypeText = data?.label || ''
        textColor = 'var(--notion-blue-text)'
        break
      case 'er':
        strokeDasharray = erIdentifying ? 'none' : '5,4'
        markerStart = `url(#er-${erSourceCard.replace(/_/g, '-')})`
        markerEnd = `url(#er-${erTargetCard.replace(/_/g, '-')})`
        stereotypeText = data?.label || ''
        textColor = 'var(--text-primary)'
        break
      case 'data_flow': {
        strokeDasharray = 'none'
        markerEnd = 'url(#dfd-arrow)'
        const flowLabel = data?.label || ''
        const medium =
          typeof data?.physicalMedium === 'string'
            ? data.physicalMedium.trim().replace(/:$/, '')
            : ''
        if (flowLabel && medium) {
          stereotypeText = `${medium}: ${flowLabel}`
        } else {
          stereotypeText = flowLabel || medium
        }
        textColor = 'var(--text-primary)'
        break
      }
      case 'association':
      default:
        strokeDasharray = 'none'
        markerEnd = ''
        stereotypeText = data?.label || ''
        textColor = 'var(--text-secondary)'
        break
    }

    const strokeColor = selected
      ? 'var(--primary-btn)'
      : isHovered
        ? 'var(--primary-btn)'
        : relationshipType === 'include' || relationshipType === 'dependency'
          ? 'var(--notion-blue-text)'
          : relationshipType === 'extend'
            ? 'var(--notion-yellow-text)'
            : relationshipType === 'generalization'
              ? 'var(--notion-green-text)'
              : relationshipType === 'realization'
                ? 'var(--notion-purple-text)'
                : 'var(--text-secondary)'

    const hasVisibleLabel = Boolean(stereotypeText)

    // Context-aware on-line label placement: keeps labels directly on the edge path,
    // away from node borders/endpoints, and with minimal overlap against nodes and other labels.
    const { resolvedX, resolvedY } = useMemo(() => {
      if (!hasVisibleLabel) {
        return { resolvedX: labelX, resolvedY: labelY }
      }
      if (isLabelLocked) {
        return { resolvedX: labelX, resolvedY: labelY }
      }

      const evalPolylineAt = (
        pts: Array<{ x: number; y: number }>,
        t: number
      ): { x: number; y: number } => {
        if (pts.length === 0) return { x: labelX, y: labelY }
        if (pts.length === 1) return pts[0]
        let total = 0
        const segLens: number[] = []
        for (let i = 0; i < pts.length - 1; i++) {
          const len = Math.hypot(
            pts[i + 1].x - pts[i].x,
            pts[i + 1].y - pts[i].y
          )
          segLens.push(len)
          total += len
        }
        if (total === 0) return pts[0]
        let rem = total * t
        for (let i = 0; i < segLens.length; i++) {
          const len = segLens[i]
          if (rem <= len || i === segLens.length - 1) {
            const f = len > 0 ? Math.max(0, Math.min(1, rem / len)) : 0.5
            return {
              x: pts[i].x + (pts[i + 1].x - pts[i].x) * f,
              y: pts[i].y + (pts[i + 1].y - pts[i].y) * f,
            }
          }
          rem -= len
        }
        return pts[0]
      }

      const pointAt = (t: number): { x: number; y: number } => {
        if (routingStyle === 'orthogonal' && orthogonalPoints.length >= 2) {
          return evalPolylineAt(orthogonalPoints, t)
        }
        if (routingStyle === 'bezier' && curvePoints.length > 2) {
          return evalPolylineAt(curvePoints, t)
        }
        if (routingStyle === 'bezier') {
          // Standard cubic bezier approximation matching React Flow getBezierPath
          const dist = Math.hypot(tx - sx, ty - sy)
          const c = Math.max(24, dist * 0.35)
          const cp1 = {
            x:
              sourcePos === Position.Right
                ? sx + c
                : sourcePos === Position.Left
                  ? sx - c
                  : sx,
            y:
              sourcePos === Position.Bottom
                ? sy + c
                : sourcePos === Position.Top
                  ? sy - c
                  : sy,
          }
          const cp2 = {
            x:
              targetPos === Position.Right
                ? tx + c
                : targetPos === Position.Left
                  ? tx - c
                  : tx,
            y:
              targetPos === Position.Bottom
                ? ty + c
                : targetPos === Position.Top
                  ? ty - c
                  : ty,
          }
          const u = 1 - t
          return {
            x:
              u * u * u * sx +
              3 * u * u * t * cp1.x +
              3 * u * t * t * cp2.x +
              t * t * t * tx,
            y:
              u * u * u * sy +
              3 * u * u * t * cp1.y +
              3 * u * t * t * cp2.y +
              t * t * t * ty,
          }
        }
        return {
          x: sx + (tx - sx) * t,
          y: sy + (ty - sy) * t,
        }
      }

      const nodeRects = nodes
        .filter((n) => n.type !== 'boundary' && !n.hidden)
        .map((n) => {
          const b = getNodeBox(n)
          return { x: b.x, y: b.y, w: b.w, h: b.h }
        })

      const myIndex = edges.findIndex((e) => e.id === id)
      const earlierLabelBoxes: Array<{
        x: number
        y: number
        w: number
        h: number
      }> = []
      if (myIndex > 0) {
        const nodeMap = new Map(nodes.map((n) => [n.id, n]))
        for (let i = 0; i < myIndex; i++) {
          const other = edges[i]
          const oData = other.data as Partial<UmlEdgeData> | undefined
          const oRel = oData?.relationshipType
          const oText =
            oData?.label ||
            (oRel === 'include'
              ? '«include»'
              : oRel === 'extend'
                ? '«extend»'
                : '')
          if (!oText) continue
          const sN = nodeMap.get(other.source)
          const tN = nodeMap.get(other.target)
          if (!sN || !tN) continue
          const fp = getFloatingEdgeParams(
            sN,
            tN,
            0,
            other.sourceHandle,
            other.targetHandle,
            oData?.waypoints,
            null,
            null,
            {
              sourceAnchorOffset:
                typeof oData?.sourceAnchorOffset === 'number'
                  ? oData.sourceAnchorOffset
                  : 0,
              targetAnchorOffset:
                typeof oData?.targetAnchorOffset === 'number'
                  ? oData.targetAnchorOffset
                  : 0,
              sourceRowId:
                typeof oData?.sourceRowId === 'string'
                  ? oData.sourceRowId
                  : null,
              targetRowId:
                typeof oData?.targetRowId === 'string'
                  ? oData.targetRowId
                  : null,
            }
          )
          const oT =
            typeof oData?.labelT === 'number' &&
            oData.labelT > 0.1 &&
            oData.labelT < 0.9
              ? oData.labelT
              : 0.5
          const oStyle = oData?.routingStyle || 'straight'
          const oPts =
            oStyle === 'orthogonal'
              ? getOrthogonalPoints(
                  { x: fp.sx, y: fp.sy },
                  { x: fp.tx, y: fp.ty },
                  fp.sourcePos,
                  fp.targetPos,
                  oData?.waypoints,
                  oData?.orthogonalOffset
                )
              : [
                  { x: fp.sx, y: fp.sy },
                  { x: fp.tx, y: fp.ty },
                ]
          const oPt = evalPolylineAt(oPts, oT)
          const ow = Math.min(156, Math.max(60, oText.length * 6.2 + 16))
          const oh =
            Math.max(1, Math.ceil((oText.length * 6.2) / 140)) * 15 + 10
          earlierLabelBoxes.push({
            x: oPt.x - ow / 2,
            y: oPt.y - oh / 2,
            w: ow,
            h: oh,
          })
        }
      }

      const rectOverlapArea = (
        a: { x: number; y: number; w: number; h: number },
        b: { x: number; y: number; w: number; h: number },
        pad: number
      ) => {
        const xo = Math.max(
          0,
          Math.min(a.x + a.w + pad, b.x + b.w + pad) -
            Math.max(a.x - pad, b.x - pad)
        )
        const yo = Math.max(
          0,
          Math.min(a.y + a.h + pad, b.y + b.h + pad) -
            Math.max(a.y - pad, b.y - pad)
        )
        return xo * yo
      }

      const estW = Math.min(
        156,
        Math.max(60, stereotypeText.length * 6.2 + 16)
      )
      const estH =
        Math.max(1, Math.ceil((stereotypeText.length * 6.2) / 140)) * 15 + 10
      const edgeLen = Math.hypot(tx - sx, ty - sy)
      const minEndDist = edgeLen >= 110 ? 38 : Math.max(16, edgeLen * 0.25)

      const tCandidates = Array.from(
        new Set([labelT, 0.5, 0.38, 0.62, 0.3, 0.7, 0.24, 0.76, 0.44, 0.56])
      )

      let bestPt = { x: labelX, y: labelY }
      let bestScore = Infinity

      for (const t of tCandidates) {
        const pt = pointAt(t)
        const candBox = {
          x: pt.x - estW / 2,
          y: pt.y - estH / 2,
          w: estW,
          h: estH,
        }

        let nodePenalty = 0
        for (const nr of nodeRects) {
          nodePenalty += rectOverlapArea(candBox, nr, 10)
        }

        let labelPenalty = 0
        for (const lb of earlierLabelBoxes) {
          labelPenalty += rectOverlapArea(candBox, lb, 8)
        }

        const dStart = Math.hypot(pt.x - sx, pt.y - sy)
        const dEnd = Math.hypot(pt.x - tx, pt.y - ty)
        const endPenalty =
          (dStart < minEndDist ? (minEndDist - dStart) * 90 : 0) +
          (dEnd < minEndDist ? (minEndDist - dEnd) * 90 : 0)

        const driftPenalty = Math.abs(t - labelT) * 35
        const score =
          nodePenalty * 10 + labelPenalty * 4 + endPenalty + driftPenalty

        if (score < bestScore) {
          bestScore = score
          bestPt = pt
          if (nodePenalty === 0 && labelPenalty === 0 && endPenalty === 0) {
            break
          }
        }
      }

      return { resolvedX: bestPt.x, resolvedY: bestPt.y }
    }, [
      hasVisibleLabel,
      stereotypeText,
      routingStyle,
      orthogonalPoints,
      curvePoints,
      sourcePos,
      targetPos,
      sx,
      sy,
      tx,
      ty,
      labelX,
      labelY,
      labelT,
      isLabelLocked,
      nodes,
      edges,
      id,
    ])

    const [activeDragSegIndex, setActiveDragSegIndex] = useState<number | null>(
      null
    )
    const [hoveredSegIndex, setHoveredSegIndex] = useState<number | null>(null)
    const [isDraggingAdjustment, setIsDraggingAdjustment] = useState(false)

    const [activeDragCurve, setActiveDragCurve] = useState<{
      type: 'curve-waypoint' | 'curve-segment'
      index: number
    } | null>(null)

    const isMultiSelectActive = useIsMultiSelectActive()
    const showActions = Boolean(
      (selected || isHovered) &&
        !isDraggingAdjustment &&
        !draggingEnd &&
        !isMultiSelectActive
    )

    const selectThisEdge = (e: React.MouseEvent) => {
      e.stopPropagation()
      if (e.shiftKey || e.metaKey || e.ctrlKey) {
        setEdges((eds) =>
          eds.map((edge) =>
            edge.id === id ? { ...edge, selected: !edge.selected } : edge
          )
        )
        return
      }
      setNodes((nds) => nds.map((n) => ({ ...n, selected: false })))
      setEdges((eds) =>
        eds.map((edge) => ({
          ...edge,
          selected: edge.id === id,
        }))
      )
    }

    const handleSetType = (newType: UmlRelationshipType) => {
      window.dispatchEvent(
        new CustomEvent('set-edge-type', {
          detail: { edgeId: id, relationshipType: newType },
        })
      )
    }

    // Interactive adjustment handles for each segment or curve bend point
    const handles = useMemo(() => {
      if (!selected) return []
      if (routingStyle === 'orthogonal') {
        return orthogonalSegments
          .filter((s) => s.length >= 14)
          .map((s) => ({
            id: `seg-${s.index}`,
            segIndex: s.index,
            x: s.mid.x,
            y: s.mid.y,
            cursor: s.isHorizontal ? 'ns-resize' : 'ew-resize',
            title: s.isHorizontal
              ? 'Drag to slide segment up/down (Shift for smooth) · Double-click to reset'
              : 'Drag to slide segment left/right (Shift for smooth) · Double-click to reset',
            type: 'orthogonal' as const,
          }))
      }
      if (routingStyle === 'bezier') {
        const result = []
        // Waypoint handles (actual bend vertices)
        for (let i = 1; i < curvePoints.length - 1; i++) {
          const pt = curvePoints[i]
          result.push({
            id: `curve-wp-${i}`,
            segIndex: i,
            x: pt.x,
            y: pt.y,
            cursor: isDraggingAdjustment ? 'grabbing' : 'grab',
            title:
              'Drag bend point (Shift for smooth) · Double-click to remove',
            type: 'curve-waypoint' as const,
          })
        }
        // Segment handles (midpoints between vertices to pull out new bends)
        for (const seg of curveSegments) {
          if (seg.length >= 18) {
            result.push({
              id: `curve-seg-${seg.index}`,
              segIndex: seg.index,
              x: seg.mid.x,
              y: seg.mid.y,
              cursor: isDraggingAdjustment ? 'grabbing' : 'grab',
              title:
                'Drag to pull out a new curve bend (Shift for smooth)',
              type: 'curve-segment' as const,
            })
          }
        }
        return result
      }
      return []
    }, [
      selected,
      routingStyle,
      orthogonalSegments,
      curvePoints,
      curveSegments,
      isDraggingAdjustment,
    ])

    const handleStartSegmentDrag = (
      segIndex: number,
      e: React.PointerEvent
    ) => {
      e.stopPropagation()
      e.preventDefault()
      setActiveDragSegIndex(segIndex)
      setIsDraggingAdjustment(true)

      // Initialize stable baseline topology once at drag start (prevents back-and-forth topology oscillation/jitter)
      const { points: baselinePoints, activeSegIndex } = prepareDragTopology(
        orthogonalPoints,
        segIndex,
        sourcePos,
        targetPos
      )

      let lastAppliedPoints = baselinePoints

      const seg = orthogonalSegments.find((s) => s.index === segIndex)
      const isH = seg ? seg.isHorizontal : false
      const activeCursor = isH ? 'ns-resize' : 'ew-resize'
      document.body.style.cursor = activeCursor

      let rafId: number | null = null
      let latestEvent: PointerEvent | null = null

      const processDrag = () => {
        rafId = null
        if (!latestEvent) return
        const flowPos = screenToFlowPosition({
          x: latestEvent.clientX,
          y: latestEvent.clientY,
        })
        const isShift = latestEvent.shiftKey
        const rawTarget = isH ? flowPos.y : flowPos.x

        const newPts = applySegmentDrag(
          baselinePoints,
          activeSegIndex,
          rawTarget,
          isShift
        )

        lastAppliedPoints = newPts

        const nextWaypoints = newPts.slice(1, -1)
        setEdges((eds) =>
          eds.map((edge) =>
            edge.id === id
              ? {
                  ...edge,
                  data: {
                    ...edge.data,
                    waypoints: nextWaypoints,
                    orthogonalOffset: undefined,
                  },
                }
              : edge
          )
        )
      }

      const onPointerMove = (moveEvt: PointerEvent) => {
        moveEvt.preventDefault()
        latestEvent = moveEvt
        if (rafId === null) {
          rafId = requestAnimationFrame(processDrag)
        }
      }

      const onPointerUp = () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId)
          rafId = null
        }
        setActiveDragSegIndex(null)
        setIsDraggingAdjustment(false)
        document.body.style.cursor = ''
        window.removeEventListener('pointermove', onPointerMove)
        window.removeEventListener('pointerup', onPointerUp)

        // Simplify redundant colinear points & merge aligned segments on release
        const simplifiedWaypoints = simplifyPoints(lastAppliedPoints).slice(1, -1)
        setEdges((eds) =>
          eds.map((edge) =>
            edge.id === id
              ? {
                  ...edge,
                  data: {
                    ...edge.data,
                    waypoints: simplifiedWaypoints,
                  },
                }
              : edge
          )
        )
      }

      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', onPointerUp)
    }

    const handleStartCurveDrag = (
      targetType: 'curve-waypoint' | 'curve-segment',
      index: number,
      e: React.PointerEvent
    ) => {
      e.stopPropagation()
      e.preventDefault()
      setActiveDragCurve({ type: targetType, index })
      setIsDraggingAdjustment(true)
      document.body.style.cursor = 'grabbing'

      const clickFlowPos = screenToFlowPosition({
        x: e.clientX,
        y: e.clientY,
      })

      const { points: baselinePoints, activePointIndex } =
        prepareCurveDragTopology(
          curvePoints,
          targetType === 'curve-waypoint' ? 'waypoint' : 'segment',
          index,
          clickFlowPos
        )

      let lastAppliedPoints = baselinePoints
      let rafId: number | null = null
      let latestEvent: PointerEvent | null = null

      const processCurveDrag = () => {
        rafId = null
        if (!latestEvent) return
        const flowPos = screenToFlowPosition({
          x: latestEvent.clientX,
          y: latestEvent.clientY,
        })
        const isShift = latestEvent.shiftKey

        const newPts = applyCurveDrag(
          baselinePoints,
          activePointIndex,
          flowPos,
          isShift
        )

        lastAppliedPoints = newPts

        const nextWaypoints = newPts.slice(1, -1)
        setEdges((eds) =>
          eds.map((edge) =>
            edge.id === id
              ? {
                  ...edge,
                  data: {
                    ...edge.data,
                    waypoints: nextWaypoints,
                    curveOffset: undefined,
                  },
                }
              : edge
          )
        )
      }

      const onPointerMove = (moveEvt: PointerEvent) => {
        moveEvt.preventDefault()
        latestEvent = moveEvt
        if (rafId === null) {
          rafId = requestAnimationFrame(processCurveDrag)
        }
      }

      const onPointerUp = () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId)
          rafId = null
        }
        setActiveDragCurve(null)
        setIsDraggingAdjustment(false)
        document.body.style.cursor = ''
        window.removeEventListener('pointermove', onPointerMove)
        window.removeEventListener('pointerup', onPointerUp)

        // Simplify colinear curve points & merge back to chord
        const simplifiedWaypoints = simplifyCurvePoints(
          lastAppliedPoints
        ).slice(1, -1)

        setEdges((eds) =>
          eds.map((edge) =>
            edge.id === id
              ? {
                  ...edge,
                  data: {
                    ...edge.data,
                    waypoints:
                      simplifiedWaypoints.length > 0
                        ? simplifiedWaypoints
                        : undefined,
                    curveOffset: undefined,
                  },
                }
              : edge
          )
        )
      }

      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', onPointerUp)
    }

    const handleRemoveCurveWaypoint = (wpIndex: number) => {
      const nextWaypoints = curvePoints
        .slice(1, -1)
        .filter((_, idx) => idx !== wpIndex - 1)
      setEdges((eds) =>
        eds.map((edge) =>
          edge.id === id
            ? {
                ...edge,
                data: {
                  ...edge.data,
                  waypoints:
                    nextWaypoints.length > 0 ? nextWaypoints : undefined,
                  curveOffset: undefined,
                },
              }
            : edge
        )
      )
    }

    const handleResetRouting = () => {
      setEdges((eds) =>
        eds.map((edge) => {
          if (edge.id !== id) return edge
          const nextData = { ...edge.data }
          delete nextData.orthogonalOffset
          delete nextData.curveOffset
          delete nextData.waypoints
          delete nextData.sourceAnchorOffset
          delete nextData.targetAnchorOffset
          delete nextData.sourceRowId
          delete nextData.targetRowId
          delete nextData.labelT
          delete nextData.labelLocked
          return {
            ...edge,
            data: nextData,
          }
        })
      )
    }

    const suppressLabelClickRef = useRef(false)

    const handleResetLabelPosition = (e: React.MouseEvent) => {
      e.stopPropagation()
      setEdges((eds) =>
        eds.map((edge) => {
          if (edge.id !== id) return edge
          const nextData = { ...edge.data }
          delete nextData.labelT
          delete nextData.labelLocked
          return { ...edge, data: nextData }
        })
      )
    }

    const handleStartLabelDrag = (e: React.PointerEvent) => {
      if (e.button !== 0 || isMultiSelectActive) return
      e.stopPropagation()

      const startX = e.clientX
      const startY = e.clientY
      let hasMoved = false

      // Build sampled polyline representing the current edge path
      const getSampledPath = (): Array<{ x: number; y: number }> => {
        if (routingStyle === 'orthogonal' && orthogonalPoints.length >= 2) {
          return orthogonalPoints
        }
        if (routingStyle === 'bezier' && curvePoints.length > 2) {
          return curvePoints
        }
        if (routingStyle === 'bezier') {
          const dist = Math.hypot(tx - sx, ty - sy)
          const c = Math.max(24, dist * 0.35)
          const cp1 = {
            x:
              sourcePos === Position.Right
                ? sx + c
                : sourcePos === Position.Left
                  ? sx - c
                  : sx,
            y:
              sourcePos === Position.Bottom
                ? sy + c
                : sourcePos === Position.Top
                  ? sy - c
                  : sy,
          }
          const cp2 = {
            x:
              targetPos === Position.Right
                ? tx + c
                : targetPos === Position.Left
                  ? tx - c
                  : tx,
            y:
              targetPos === Position.Bottom
                ? ty + c
                : targetPos === Position.Top
                  ? ty - c
                  : ty,
          }
          const pts: Array<{ x: number; y: number }> = []
          const steps = 16
          for (let i = 0; i <= steps; i++) {
            const t = i / steps
            const u = 1 - t
            pts.push({
              x:
                u * u * u * sx +
                3 * u * u * t * cp1.x +
                3 * u * t * t * cp2.x +
                t * t * t * tx,
              y:
                u * u * u * sy +
                3 * u * u * t * cp1.y +
                3 * u * t * t * cp2.y +
                t * t * t * ty,
            })
          }
          return pts
        }
        return [
          { x: sx, y: sy },
          { x: tx, y: ty },
        ]
      }

      const pathPts = getSampledPath()
      const segLens: number[] = []
      let totalLen = 0
      for (let i = 0; i < pathPts.length - 1; i++) {
        const l = Math.hypot(
          pathPts[i + 1].x - pathPts[i].x,
          pathPts[i + 1].y - pathPts[i].y
        )
        segLens.push(l)
        totalLen += l
      }

      const projectToPathT = (px: number, py: number): number => {
        if (totalLen <= 0) return 0.5
        let bestDist = Infinity
        let bestCumLen = totalLen / 2
        let cum = 0
        for (let i = 0; i < segLens.length; i++) {
          const a = pathPts[i]
          const b = pathPts[i + 1]
          const dx = b.x - a.x
          const dy = b.y - a.y
          const lenSq = dx * dx + dy * dy
          const f =
            lenSq > 0
              ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / lenSq))
              : 0
          const projX = a.x + f * dx
          const projY = a.y + f * dy
          const d = Math.hypot(px - projX, py - projY)
          if (d < bestDist) {
            bestDist = d
            bestCumLen = cum + f * segLens[i]
          }
          cum += segLens[i]
        }
        const rawT = bestCumLen / totalLen
        return Number(Math.max(0.12, Math.min(0.88, rawT)).toFixed(3))
      }

      const onPointerMove = (ev: PointerEvent) => {
        if (!hasMoved) {
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return
          hasMoved = true
          suppressLabelClickRef.current = true
          document.body.style.cursor = 'grabbing'
        }
        const flowPt = screenToFlowPosition({ x: ev.clientX, y: ev.clientY })
        const nextT = projectToPathT(flowPt.x, flowPt.y)
        setEdges((eds) =>
          eds.map((edge) =>
            edge.id === id
              ? {
                  ...edge,
                  data: {
                    ...edge.data,
                    labelT: nextT,
                    labelLocked: true,
                  },
                }
              : edge
          )
        )
      }

      const onPointerUp = () => {
        window.removeEventListener('pointermove', onPointerMove)
        window.removeEventListener('pointerup', onPointerUp)
        document.body.style.cursor = ''
        if (hasMoved) {
          setTimeout(() => {
            suppressLabelClickRef.current = false
          }, 0)
        }
      }

      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', onPointerUp)
    }

    const startEndpointDrag = (
      e: React.PointerEvent,
      end: 'source' | 'target'
    ) => {
      e.stopPropagation()
      e.preventDefault()

      // Select this edge while dragging its endpoint
      setNodes((nds) => nds.map((n) => ({ ...n, selected: false })))
      setEdges((eds) =>
        eds.map((edge) => ({
          ...edge,
          selected: edge.id === id,
        }))
      )

      const findTargetHandleAt = (
        flowX: number,
        flowY: number
      ): {
        nodeId: string
        handleId: string
        anchorOffset: number
        rowId: string | null
      } | null => {
        const fixedNodeId = end === 'source' ? target : source

        // 1. Check row-level anchors on ERD / Class nodes first
        for (const n of nodes) {
          if (
            n.hidden ||
            n.id === fixedNodeId ||
            (n.type !== 'erEntity' && n.type !== 'umlClass')
          ) {
            continue
          }
          const box = getNodeBox(n)
          if (
            flowX >= box.x - 22 &&
            flowX <= box.x + box.w + 22 &&
            flowY >= box.y &&
            flowY <= box.y + box.h
          ) {
            const nodeEl = document.querySelector(
              `.react-flow__node[data-id="${CSS.escape(n.id)}"]`
            )
            if (nodeEl) {
              const nodeRect = nodeEl.getBoundingClientRect()
              if (nodeRect.height > 0) {
                const rowEls = nodeEl.querySelectorAll('[data-row-id]')
                for (const rowEl of rowEls) {
                  const rowId = rowEl.getAttribute('data-row-id')
                  if (!rowId) continue
                  const rowRect = rowEl.getBoundingClientRect()
                  const topFlow =
                    box.y + ((rowRect.top - nodeRect.top) / nodeRect.height) * box.h
                  const bottomFlow =
                    box.y +
                    ((rowRect.bottom - nodeRect.top) / nodeRect.height) * box.h
                  if (flowY >= topFlow - 2 && flowY <= bottomFlow + 2) {
                    const side = flowX < box.cx ? Position.Left : Position.Right
                    return {
                      nodeId: n.id,
                      handleId: side,
                      anchorOffset: 0,
                      rowId,
                    }
                  }
                }
              }
            }
          }
        }

        // 2. Project onto the nearest border point of any node within snap range
        let best: {
          nodeId: string
          handleId: string
          anchorOffset: number
          dist: number
        } | null = null

        for (const n of nodes) {
          if (n.type === 'boundary' || n.hidden || n.id === fixedNodeId) {
            continue
          }
          const box = getNodeBox(n)
          const pad = 24
          const inRange =
            flowX >= box.x - pad &&
            flowX <= box.x + box.w + pad &&
            flowY >= box.y - pad &&
            flowY <= box.y + box.h + pad

          if (!inRange) continue

          if (n.type === 'actor') {
            const handles = getNodeHandles(n)
            for (const pos of [
              Position.Top,
              Position.Right,
              Position.Bottom,
              Position.Left,
            ]) {
              const h = handles[pos]
              if (!h) continue
              const dist = Math.hypot(flowX - h.x, flowY - h.y)
              if (!best || dist < best.dist) {
                best = { nodeId: n.id, handleId: pos, anchorOffset: 0, dist }
              }
            }
            continue
          }

          const clampedX = Math.max(box.x, Math.min(box.x + box.w, flowX))
          const clampedY = Math.max(box.y, Math.min(box.y + box.h, flowY))

          const candidates: Array<{
            pos: Position
            px: number
            py: number
            rawOffset: number
          }> = [
            {
              pos: Position.Top,
              px: clampedX,
              py: box.y,
              rawOffset: (clampedX - box.cx) / Math.max(box.w, 1),
            },
            {
              pos: Position.Bottom,
              px: clampedX,
              py: box.y + box.h,
              rawOffset: (clampedX - box.cx) / Math.max(box.w, 1),
            },
            {
              pos: Position.Left,
              px: box.x,
              py: clampedY,
              rawOffset: (clampedY - box.cy) / Math.max(box.h, 1),
            },
            {
              pos: Position.Right,
              px: box.x + box.w,
              py: clampedY,
              rawOffset: (clampedY - box.cy) / Math.max(box.h, 1),
            },
          ]

          for (const c of candidates) {
            const dist = Math.hypot(flowX - c.px, flowY - c.py)
            const clampedOffset = Math.max(-0.42, Math.min(0.42, c.rawOffset))
            const snappedOffset =
              Math.abs(clampedOffset) < 0.06 ? 0 : Number(clampedOffset.toFixed(3))
            if (!best || dist < best.dist) {
              best = {
                nodeId: n.id,
                handleId: c.pos,
                anchorOffset: snappedOffset,
                dist,
              }
            }
          }
        }

        if (best) {
          return {
            nodeId: best.nodeId,
            handleId: best.handleId,
            anchorOffset: best.anchorOffset,
            rowId: null,
          }
        }

        return null
      }

      const initialFlow = screenToFlowPosition({
        x: e.clientX,
        y: e.clientY,
      })

      let latestTarget = findTargetHandleAt(initialFlow.x, initialFlow.y)
      setDraggingEnd({
        end,
        x: initialFlow.x,
        y: initialFlow.y,
        hoveredNodeId: latestTarget?.nodeId ?? null,
        hoveredHandleId: latestTarget?.handleId ?? null,
        hoveredAnchorOffset: latestTarget?.anchorOffset ?? 0,
        hoveredRowId: latestTarget?.rowId ?? null,
      })

      const onPointerMove = (ev: PointerEvent) => {
        const pt = screenToFlowPosition({
          x: ev.clientX,
          y: ev.clientY,
        })
        latestTarget = findTargetHandleAt(pt.x, pt.y)
        setDraggingEnd({
          end,
          x: pt.x,
          y: pt.y,
          hoveredNodeId: latestTarget?.nodeId ?? null,
          hoveredHandleId: latestTarget?.handleId ?? null,
          hoveredAnchorOffset: latestTarget?.anchorOffset ?? 0,
          hoveredRowId: latestTarget?.rowId ?? null,
        })
      }

      const onPointerUp = () => {
        window.removeEventListener('pointermove', onPointerMove)
        window.removeEventListener('pointerup', onPointerUp)

        const previousNodeId = end === 'source' ? source : target
        const previousHandleId =
          end === 'source' ? sourceHandleId : targetHandleId
        const previousHandleClean = previousHandleId
          ? previousHandleId.replace(/-source|-target$/, '')
          : null
        const previousOffset =
          end === 'source' ? sourceAnchorOffset : targetAnchorOffset
        const previousRowId = end === 'source' ? sourceRowId : targetRowId

        if (latestTarget) {
          const hasNodeChanged = latestTarget.nodeId !== previousNodeId
          const hasHandleChanged =
            latestTarget.handleId !== previousHandleClean
          const hasOffsetChanged =
            Math.abs((latestTarget.anchorOffset ?? 0) - previousOffset) > 0.001
          const hasRowChanged =
            (latestTarget.rowId ?? null) !== (previousRowId ?? null)
          if (
            hasNodeChanged ||
            hasHandleChanged ||
            hasOffsetChanged ||
            hasRowChanged
          ) {
            const stationaryHandle =
              end === 'source'
                ? parseHandlePosition(targetHandleId) ||
                  establishedTargetPosRef.current
                : parseHandlePosition(sourceHandleId) ||
                  establishedSourcePosRef.current
            window.dispatchEvent(
              new CustomEvent('reconnect-edge-endpoint', {
                detail: {
                  edgeId: id,
                  end,
                  newNodeId: latestTarget.nodeId,
                  newHandleId: latestTarget.handleId,
                  stationaryHandle,
                  anchorOffset: latestTarget.anchorOffset ?? 0,
                  rowId: latestTarget.rowId ?? null,
                },
              })
            )
          }
        }
        // Revert visual drag state
        setDraggingEnd(null)
      }

      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', onPointerUp)
    }

    return (
      <>
        {/* Soft highlight halo along the relationship path when hovered or selected */}
        {showActions && (
          <path
            d={edgePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth={7}
            strokeOpacity={0.14}
            strokeLinecap="round"
            className="pointer-events-none transition-opacity duration-150"
          />
        )}

        {/* Faint dashed guide lines when dragging or selecting a curved bend handle */}
        {guideLinePath && selected && (
          <path
            d={guideLinePath}
            fill="none"
            stroke="var(--primary-btn)"
            strokeWidth={1}
            strokeDasharray="3 3"
            strokeOpacity={0.35}
            className="pointer-events-none"
          />
        )}

        {/* The visual edge */}
        <BaseEdge
          id={id}
          path={edgePath}
          markerStart={markerStart || undefined}
          markerEnd={markerEnd || undefined}
          style={{
            strokeWidth: selected || draggingEnd ? 2.25 : isHovered ? 2 : 1.65,
            strokeDasharray,
            stroke: strokeColor,
          }}
        />

        {/* Wide invisible hit path so hovering or clicking anywhere on the line is effortless */}
        <path
          d={edgePath}
          fill="none"
          stroke="transparent"
          strokeWidth={22}
          className="react-flow__edge-interaction cursor-pointer"
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        />

        {/* Visual glow on segments when hovering or dragging */}
        {selected &&
          !isMultiSelectActive &&
          routingStyle === 'orthogonal' &&
          orthogonalSegments.map((s) => (
            <path
              key={`glow-${s.index}`}
              d={`M ${s.start.x} ${s.start.y} L ${s.end.x} ${s.end.y}`}
              fill="none"
              stroke="var(--primary-btn)"
              strokeWidth={
                activeDragSegIndex === s.index
                  ? 4
                  : hoveredSegIndex === s.index
                    ? 3
                    : 0
              }
              strokeOpacity={activeDragSegIndex === s.index ? 0.6 : 0.3}
              strokeLinecap="round"
              className="pointer-events-none transition-opacity duration-150"
            />
          ))}

        {/* Draggable segment hit areas covering every orthogonal segment */}
        {selected &&
          !isMultiSelectActive &&
          routingStyle === 'orthogonal' &&
          orthogonalSegments.map((s) => (
            <path
              key={`hit-${s.index}`}
              d={`M ${s.start.x} ${s.start.y} L ${s.end.x} ${s.end.y}`}
              fill="none"
              stroke="transparent"
              strokeWidth={24}
              className="react-flow__edge-interaction nodrag"
              style={{
                cursor: s.isHorizontal ? 'ns-resize' : 'ew-resize',
              }}
              onMouseEnter={() => setHoveredSegIndex(s.index)}
              onMouseLeave={() => setHoveredSegIndex(null)}
              onPointerDown={(e) => handleStartSegmentDrag(s.index, e)}
              onDoubleClick={(e) => {
                e.stopPropagation()
                handleResetRouting()
              }}
            >
              <title>
                {s.isHorizontal
                  ? 'Drag to slide segment up/down (Shift for smooth) · Double-click to reset'
                  : 'Drag to slide segment left/right (Shift for smooth) · Double-click to reset'}
              </title>
            </path>
          ))}

        {/* Visual glow on the curve when hovering or dragging */}
        {selected && routingStyle === 'bezier' && (
          <path
            d={edgePath}
            fill="none"
            stroke="var(--primary-btn)"
            strokeWidth={isDraggingAdjustment ? 4 : isHovered ? 2.5 : 0}
            strokeOpacity={isDraggingAdjustment ? 0.6 : 0.25}
            strokeLinecap="round"
            className="pointer-events-none transition-opacity duration-150"
          />
        )}

        {/* Draggable curve hit area covering the entire curve when selected */}
        {selected && routingStyle === 'bezier' && (
          <path
            d={edgePath}
            fill="none"
            stroke="transparent"
            strokeWidth={24}
            className="react-flow__edge-interaction nodrag"
            style={{
              cursor: isDraggingAdjustment ? 'grabbing' : 'grab',
            }}
            onPointerDown={(e) => handleStartCurveDrag('curve-segment', 0, e)}
            onDoubleClick={(e) => {
              e.stopPropagation()
              handleResetRouting()
            }}
          >
            <title>
              Drag anywhere on this curve to bend (Hold Shift to disable snap) ·
              Double-click to reset
            </title>
          </path>
        )}

        {/* Visual snap indicator shown when hovering over a node/border/row during endpoint dragging */}
        {draggingEnd?.hoveredNodeId &&
          (() => {
            const hNode = nodes.find((n) => n.id === draggingEnd.hoveredNodeId)
            if (!hNode || !draggingEnd.hoveredHandleId) return null
            const snapPt = getHandlePointAtOffset(
              hNode,
              draggingEnd.hoveredHandleId as Position,
              draggingEnd.hoveredAnchorOffset ?? 0,
              draggingEnd.hoveredRowId ?? null
            )
            return (
              <EdgeLabelRenderer>
                <div
                  style={{
                    position: 'absolute',
                    transform: `translate(-50%, -50%) translate(${snapPt.x}px, ${snapPt.y}px)`,
                    pointerEvents: 'none',
                    zIndex: 100001,
                  }}
                >
                  <div className="w-4 h-4 rounded-full bg-[var(--primary-btn)] ring-4 ring-[var(--primary-btn)]/35 shadow-sm scale-110" />
                </div>
              </EdgeLabelRenderer>
            )
          })()}

        {/* Interactive draggable endpoint handles on both ends rendered via EdgeLabelRenderer on top of nodes */}
        {showActions && (
          <EdgeLabelRenderer>

            <div
              style={{
                position: 'absolute',
                transform: `translate(-50%, -50%) translate(${sx}px, ${sy}px)`,
                pointerEvents: 'all',
                zIndex: 100000,
              }}
              className="nodrag nopan flex items-center justify-center"
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
              onPointerDown={(e) => startEndpointDrag(e, 'source')}
            >
              <div
                className={`w-4 h-4 rounded-full border-2 border-[var(--primary-btn)] shadow-md hover:scale-125 transition-transform cursor-grab active:cursor-grabbing flex items-center justify-center ${draggingEnd?.end === 'source'
                  ? 'bg-[var(--primary-btn)] ring-2 ring-[var(--primary-btn)]/35'
                  : 'bg-[var(--bg-primary)]'
                  }`}
                title="Drag to reconnect source element"
              />
            </div>

            <div
              style={{
                position: 'absolute',
                transform: `translate(-50%, -50%) translate(${tx}px, ${ty}px)`,
                pointerEvents: 'all',
                zIndex: 100000,
              }}
              className="nodrag nopan flex items-center justify-center"
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
              onPointerDown={(e) => startEndpointDrag(e, 'target')}
            >
              <div
                className={`w-4 h-4 rounded-full border-2 border-[var(--primary-btn)] shadow-md hover:scale-125 transition-transform cursor-grab active:cursor-grabbing flex items-center justify-center ${draggingEnd?.end === 'target'
                  ? 'bg-[var(--primary-btn)] ring-2 ring-[var(--primary-btn)]/35'
                  : 'bg-[var(--bg-primary)]'
                  }`}
                title="Drag to reconnect target element"
              />
            </div>
          </EdgeLabelRenderer>
        )}

        {/* Interactive midpoint segment & curve adjustment handles */}
        {selected &&
          handles.map((h) => {
            const isSegmentActive =
              (h.type === 'orthogonal' &&
                (activeDragSegIndex === h.segIndex ||
                  hoveredSegIndex === h.segIndex)) ||
              ((h.type === 'curve-waypoint' || h.type === 'curve-segment') &&
                activeDragCurve?.type === h.type &&
                activeDragCurve?.index === h.segIndex)

            const isWaypointVertex = h.type === 'curve-waypoint'

            return (
              <EdgeLabelRenderer key={h.id}>
                <div
                  style={{
                    position: 'absolute',
                    transform: `translate(-50%, -50%) translate(${h.x}px, ${h.y}px)`,
                    pointerEvents: 'all',
                    zIndex: 100002,
                  }}
                  className="nodrag nopan flex items-center justify-center"
                  onMouseEnter={() => {
                    if (h.type === 'orthogonal') setHoveredSegIndex(h.segIndex)
                  }}
                  onMouseLeave={() => {
                    if (h.type === 'orthogonal') setHoveredSegIndex(null)
                  }}
                  onPointerDown={(e) => {
                    if (h.type === 'orthogonal') {
                      handleStartSegmentDrag(h.segIndex, e)
                    } else if (h.type === 'curve-waypoint') {
                      handleStartCurveDrag('curve-waypoint', h.segIndex, e)
                    } else {
                      handleStartCurveDrag('curve-segment', h.segIndex, e)
                    }
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    if (h.type === 'curve-waypoint') {
                      handleRemoveCurveWaypoint(h.segIndex)
                    } else {
                      handleResetRouting()
                    }
                  }}
                >
                  <div
                    style={{
                      transform: `scale(${1 / zoom})`,
                      transformOrigin: 'center center',
                      cursor: h.cursor,
                    }}
                    className={`${
                      isWaypointVertex
                        ? 'w-4 h-4 rounded-full bg-[var(--bg-primary)] border-2 border-[var(--primary-btn)] shadow-md'
                        : 'w-3.5 h-3.5 rounded-full bg-[var(--bg-primary)] border-2 border-[var(--primary-btn)] shadow-md'
                    } hover:scale-125 transition-transform flex items-center justify-center ${
                      isSegmentActive
                        ? 'ring-4 ring-[var(--primary-btn)]/35 bg-[var(--primary-btn)] scale-110'
                        : ''
                    }`}
                    title={h.title}
                  >
                    <div
                      className={`${
                        isWaypointVertex ? 'w-1.5 h-1.5' : 'w-1 h-1'
                      } rounded-full ${
                        isSegmentActive
                          ? 'bg-white'
                          : 'bg-[var(--primary-btn)]'
                      }`}
                    />
                  </div>
                </div>
              </EdgeLabelRenderer>
            )
          })}

        {/* Clean, minimal inline stereotype label & direct post-hoc type switcher */}
        {(hasVisibleLabel || showActions) && (
          <EdgeLabelRenderer>
            <div
              style={{
                position: 'absolute',
                transform: `translate(-50%, -50%) translate(${resolvedX}px,${resolvedY}px)`,
                pointerEvents: 'all',
                zIndex: showActions ? 100000 : 9999,
              }}
              className="nodrag nopan relative flex items-center justify-center select-none"
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                if (suppressLabelClickRef.current) {
                  e.stopPropagation()
                  return
                }
                selectThisEdge(e)
              }}
            >
              {/* Floating Quick Actions & Post-Hoc Relationship Type Switcher */}
              <AnimatePresence>
                {showActions && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: hasVisibleLabel ? '100%' : '0',
                      marginBottom: `${(hasVisibleLabel ? 12 : 28) * (1 / zoom)}px`,
                      left: '50%',
                      transform: `translateX(-50%) scale(${1 / zoom})`,
                      transformOrigin: 'bottom center',
                      zIndex: 20,
                    }}
                    className="nodrag nopan pointer-events-auto"
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <motion.div
                      initial={{ opacity: 0, y: 4, scale: 0.92 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 3, scale: 0.94 }}
                      transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                      style={{ transformOrigin: 'bottom center' }}
                      className="nodrag nopan flex items-center gap-0.5 bg-[var(--bg-primary)] border border-[var(--border-default)] rounded-[6px] p-0.5 shadow-md whitespace-nowrap"
                    >
                      {/* Direct relationship type pills when multiple valid types exist (e.g. UseCase <-> UseCase) */}
                      {allowedTypes.length > 1 && (
                        <>
                          {allowedTypes.map((t) => {
                            const isCurrent = relationshipType === t
                            const label =
                              t === 'include'
                                ? '«include»'
                                : t === 'extend'
                                  ? '«extend»'
                                  : t === 'generalization'
                                    ? 'Inherit'
                                    : t === 'realization'
                                      ? 'Impl'
                                      : t === 'aggregation'
                                        ? 'Aggreg'
                                        : t === 'composition'
                                          ? 'Compos'
                                          : t === 'dependency'
                                            ? 'Dep'
                                            : t === 'data_flow'
                                              ? 'Flow'
                                              : 'Assoc'
                            return (
                              <button
                                key={t}
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleSetType(t)
                                }}
                                className={`px-1.5 py-0.5 rounded-[4px] font-mono text-[10px] transition-colors cursor-pointer ${isCurrent
                                  ? 'bg-[var(--selection-bg)] text-[var(--primary-btn)] font-semibold'
                                  : 'text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]'
                                  }`}
                              >
                                {label}
                              </button>
                            )
                          })}
                          <div className="h-3.5 w-px bg-[var(--border-subtle)] mx-0.5" />
                        </>
                      )}

                      {/* Quick ER Cardinality presets when this is an ER relationship */}
                      {relationshipType === 'er' && (
                        <>
                          {(
                            [
                              {
                                label: '1:1',
                                src: 'one_only',
                                tgt: 'one_only',
                                title: 'One-to-One (1:1)',
                              },
                              {
                                label: '1:N',
                                src: 'one_only',
                                tgt: 'zero_or_many',
                                title: 'One-to-Many (1:N)',
                              },
                              {
                                label: 'N:M',
                                src: 'zero_or_many',
                                tgt: 'zero_or_many',
                                title: 'Many-to-Many (N:M)',
                              },
                            ] as const
                          ).map((preset) => {
                            const isActive =
                              erSourceCard === preset.src &&
                              erTargetCard === preset.tgt
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                title={preset.title}
                                onPointerDown={(e) => e.stopPropagation()}
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setEdges((eds) =>
                                    eds.map((edge) =>
                                      edge.id === id
                                        ? {
                                            ...edge,
                                            data: {
                                              ...edge.data,
                                              erSourceCardinality: preset.src,
                                              erTargetCardinality: preset.tgt,
                                            },
                                          }
                                        : edge
                                    )
                                  )
                                }}
                                className={`px-1.5 py-0.5 rounded-[4px] font-mono text-[10px] transition-colors cursor-pointer ${
                                  isActive
                                    ? 'bg-[var(--selection-bg)] text-[var(--primary-btn)] font-semibold'
                                    : 'text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {preset.label}
                              </button>
                            )
                          })}
                          <button
                            type="button"
                            title={
                              erIdentifying
                                ? 'Identifying (Solid) — Click for Non-Identifying (Dashed)'
                                : 'Non-Identifying (Dashed) — Click for Identifying (Solid)'
                            }
                            onPointerDown={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation()
                              setEdges((eds) =>
                                eds.map((edge) =>
                                  edge.id === id
                                    ? {
                                        ...edge,
                                        data: {
                                          ...edge.data,
                                          erIdentifying: !erIdentifying,
                                        },
                                      }
                                    : edge
                                )
                              )
                            }}
                            className={`px-1.5 py-0.5 rounded-[4px] font-mono text-[10px] transition-colors cursor-pointer ${
                              erIdentifying
                                ? 'bg-[var(--selection-bg)] text-[var(--primary-btn)] font-semibold'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {erIdentifying ? 'ID' : 'Non-ID'}
                          </button>
                          <div className="h-3.5 w-px bg-[var(--border-subtle)] mx-0.5" />
                        </>
                      )}

                      {/* Quick Class Multiplicity presets on Association / Aggregation / Composition */}
                      {(sourceNode?.type === 'umlClass' ||
                        targetNode?.type === 'umlClass') &&
                        (relationshipType === 'association' ||
                          relationshipType === 'aggregation' ||
                          relationshipType === 'composition') && (
                          <>
                            {(
                              [
                                {
                                  label: '1:1',
                                  src: '1',
                                  tgt: '1',
                                  title: 'Multiplicity 1 to 1',
                                },
                                {
                                  label: '1:0..1',
                                  src: '1',
                                  tgt: '0..1',
                                  title: 'Multiplicity 1 to 0..1',
                                },
                                {
                                  label: '1:*',
                                  src: '1',
                                  tgt: '0..*',
                                  title: 'Multiplicity 1 to 0..*',
                                },
                                {
                                  label: '1:1..*',
                                  src: '1',
                                  tgt: '1..*',
                                  title: 'Multiplicity 1 to 1..*',
                                },
                                {
                                  label: '*:*',
                                  src: '*',
                                  tgt: '*',
                                  title: 'Multiplicity * to *',
                                },
                              ] as const
                            ).map((preset) => {
                              const isActive =
                                data?.sourceMultiplicity === preset.src &&
                                data?.targetMultiplicity === preset.tgt
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  title={
                                    isActive
                                      ? `${preset.title} (click to clear)`
                                      : preset.title
                                  }
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setEdges((eds) =>
                                      eds.map((edge) =>
                                        edge.id === id
                                          ? {
                                              ...edge,
                                              data: {
                                                ...edge.data,
                                                sourceMultiplicity: isActive
                                                  ? ''
                                                  : preset.src,
                                                targetMultiplicity: isActive
                                                  ? ''
                                                  : preset.tgt,
                                              },
                                            }
                                          : edge
                                      )
                                    )
                                  }}
                                  className={`px-1.5 py-0.5 rounded-[4px] font-mono text-[10px] transition-colors cursor-pointer ${
                                    isActive
                                      ? 'bg-[var(--selection-bg)] text-[var(--primary-btn)] font-semibold'
                                      : 'text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              )
                            })}
                            <div className="h-3.5 w-px bg-[var(--border-subtle)] mx-0.5" />
                          </>
                        )}

                      <button
                        type="button"
                        title="Flip connection direction (swap source & target)"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation()
                          window.dispatchEvent(
                            new CustomEvent('flip-edge-direction', {
                              detail: { edgeId: id },
                            })
                          )
                        }}
                        className="p-1 rounded-[4px] hover:bg-[var(--hover-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                      </button>

                      {hasManualOverride && (
                        <button
                          type="button"
                          title="Reset manual routing to auto"
                          onPointerDown={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation()
                            handleResetRouting()
                          }}
                          className="p-1 rounded-[4px] hover:bg-[var(--hover-bg)] text-[var(--primary-btn)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}

                      <button
                        type="button"
                        title="Delete connection"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation()
                          window.dispatchEvent(
                            new CustomEvent('delete-edge', {
                              detail: { edgeId: id },
                            })
                          )
                        }}
                        className="p-1 rounded-[4px] hover:bg-[var(--notion-red-bg)] text-[var(--text-secondary)] hover:text-[var(--notion-red-text)] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>

              {/* Minimal inline label on the edge */}
              {hasVisibleLabel && (
                <div
                  style={{
                    color: selected ? 'var(--primary-btn)' : textColor,
                  }}
                  onPointerDown={handleStartLabelDrag}
                  onDoubleClick={handleResetLabelPosition}
                  className={`flex flex-col items-center justify-center px-2 py-0.5 rounded-[4px] bg-[var(--bg-primary)] border border-[var(--border-subtle)] font-mono text-[10px] font-medium leading-tight tracking-tight cursor-grab active:cursor-grabbing transition-all max-w-[148px] text-center whitespace-normal break-words shadow-xs ${selected
                    ? 'ring-2 ring-[var(--primary-btn)]/35 border-[var(--primary-btn)]'
                    : isHovered
                      ? 'border-[var(--border-strong)]'
                      : ''
                    }`}
                  title="Drag along line to reposition · Double-click to reset"
                >
                  <span>{stereotypeText}</span>
                  {subText && (
                    <span className="text-[8.5px] opacity-75 font-normal leading-none mt-0.5">
                      {subText}
                    </span>
                  )}
                </div>
              )}
            </div>
          </EdgeLabelRenderer>
        )}

        {/* Class Diagram Multiplicity Labels (source & target ends) */}
        {(data?.sourceMultiplicity || data?.targetMultiplicity) && (() => {
          const getEndLabelStyle = (
            x: number,
            y: number,
            pos: Position,
            extraOffset = 0
          ): React.CSSProperties => {
            const d = 10 + extraOffset
            switch (pos) {
              case Position.Right:
                return {
                  position: 'absolute',
                  transform: `translate(0%, -100%) translate(${x + d}px, ${y - 6}px)`,
                  pointerEvents: 'none',
                  zIndex: 5,
                }
              case Position.Left:
                return {
                  position: 'absolute',
                  transform: `translate(-100%, -100%) translate(${x - d}px, ${y - 6}px)`,
                  pointerEvents: 'none',
                  zIndex: 5,
                }
              case Position.Top:
                return {
                  position: 'absolute',
                  transform: `translate(0%, -100%) translate(${x + 7}px, ${y - d}px)`,
                  pointerEvents: 'none',
                  zIndex: 5,
                }
              case Position.Bottom:
              default:
                return {
                  position: 'absolute',
                  transform: `translate(0%, 0%) translate(${x + 7}px, ${y + d}px)`,
                  pointerEvents: 'none',
                  zIndex: 5,
                }
            }
          }

          const targetMarkerPad =
            data?.relationshipType === 'composition' ||
            data?.relationshipType === 'aggregation' ||
            data?.relationshipType === 'generalization' ||
            data?.relationshipType === 'realization' ||
            data?.relationshipType === 'dependency'
              ? 8
              : 0

          return (
            <EdgeLabelRenderer>
              {data?.sourceMultiplicity && (
                <div
                  style={getEndLabelStyle(sx, sy, sourcePos, 0)}
                  className="text-[10.5px] font-mono font-semibold text-[var(--text-primary)] leading-none select-none"
                >
                  {data.sourceMultiplicity}
                </div>
              )}
              {data?.targetMultiplicity && (
                <div
                  style={getEndLabelStyle(tx, ty, targetPos, targetMarkerPad)}
                  className="text-[10.5px] font-mono font-semibold text-[var(--text-primary)] leading-none select-none"
                >
                  {data.targetMultiplicity}
                </div>
              )}
            </EdgeLabelRenderer>
          )
        })()}
      </>
    )
  }
)

UmlEdge.displayName = 'UmlEdge'
