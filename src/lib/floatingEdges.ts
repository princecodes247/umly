import { Position, type Node } from '@xyflow/react'

export type EdgeRoutingStyle = 'straight' | 'orthogonal' | 'bezier'

interface BoxMetrics {
  x: number
  y: number
  w: number
  h: number
  cx: number
  cy: number
}

export function getNodeBox(node: Node): BoxMetrics {
  const customW =
    typeof node.data?.width === 'number' ? node.data.width : undefined
  const customH =
    (node.type === 'erEntity' || node.type === 'umlClass') &&
    node.data?.isMinimized
      ? 44
      : typeof node.data?.height === 'number'
        ? node.data.height
        : undefined

  const w =
    node.measured?.width ??
    customW ??
    (node.type === 'actor'
      ? 88
      : node.type === 'useCase'
        ? 148
        : node.type === 'boundary'
          ? 440
          : node.type === 'erEntity' || node.type === 'umlClass'
            ? 230
            : node.type === 'dfdProcess'
              ? 160
              : node.type === 'dfdDataStore'
                ? 184
                : node.type === 'dfdExternalEntity'
                  ? 148
                  : 150)
  const h =
    node.measured?.height ??
    customH ??
    (node.type === 'actor'
      ? 108
      : node.type === 'useCase'
        ? 64
        : node.type === 'boundary'
          ? 380
          : node.type === 'erEntity'
            ? 140
            : node.type === 'umlClass'
              ? 160
              : node.type === 'dfdProcess'
                ? 84
                : node.type === 'dfdDataStore'
                  ? 54
                  : node.type === 'dfdExternalEntity'
                    ? 68
                    : 76)

  const x = node.position.x
  const y = node.position.y
  return {
    x,
    y,
    w,
    h,
    cx: x + w / 2,
    cy: y + h / 2,
  }
}

/**
 * Computes the intersection point on the perimeter of `sourceNode` toward the center of `targetNode`.
 * Uses exact ellipse intersection for `useCase` nodes and padded rectangle intersection for `actor` / `note` nodes.
 */
/**
 * Returns the 4 handle coordinates `(top, right, bottom, left)` for a node.
 * For `actor` nodes, the handles sit directly on the stick figure body:
 * - top: head `(cx, y + 12)`
 * - left: left hand `(cx - 12, y + 30)`
 * - right: right hand `(cx + 12, y + 30)`
 * - bottom: feet `(cx, y + 53)`
 */
export function getNodeHandles(
  node: Node
): Record<Position, { x: number; y: number; position: Position }> {
  const box = getNodeBox(node)

  if (node.type === 'actor') {
    const isSystemActor = node.data?.actorType === 'system'
    const customW =
      typeof node.data?.width === 'number' ? node.data.width : undefined
    const customH =
      typeof node.data?.height === 'number' ? node.data.height : undefined
    const scale = Math.max(
      0.65,
      Math.min((customW ?? 88) / 88, (customH ?? 108) / 108)
    )
    const armHalfSpan = (isSystemActor ? 18 : 12) * scale
    const figureCenterY = box.y + 10 + 23 * scale
    return {
      [Position.Top]: {
        x: box.cx,
        y: figureCenterY - 21 * scale,
        position: Position.Top,
      },
      [Position.Left]: {
        x: box.cx - armHalfSpan,
        y: figureCenterY - 3 * scale,
        position: Position.Left,
      },
      [Position.Right]: {
        x: box.cx + armHalfSpan,
        y: figureCenterY - 3 * scale,
        position: Position.Right,
      },
      [Position.Bottom]: {
        x: box.cx,
        y: figureCenterY + 20 * scale,
        position: Position.Bottom,
      },
    }
  }

  return {
    [Position.Top]: {
      x: box.cx,
      y: box.y,
      position: Position.Top,
    },
    [Position.Right]: {
      x: box.x + box.w,
      y: box.cy,
      position: Position.Right,
    },
    [Position.Bottom]: {
      x: box.cx,
      y: box.y + box.h,
      position: Position.Bottom,
    },
    [Position.Left]: {
      x: box.x,
      y: box.cy,
      position: Position.Left,
    },
  }
}

/**
 * Selects the handle on `node` that best faces `targetPoint`, so relationships always
 * originate and terminate directly at a node handle.
 */
export function getBorderIntersectionPoint(
  node: Node,
  targetPoint: { x: number; y: number }
): { x: number; y: number; position: Position } {
  const box = getNodeBox(node)
  const handles = getNodeHandles(node)

  const anchorCx = box.cx
  const anchorCy = node.type === 'actor' ? box.y + 30 : box.cy

  const dx = targetPoint.x - anchorCx
  const dy = targetPoint.y - anchorCy

  // For wide oval nodes, weight horizontal vs vertical distance by aspect ratio so top/bottom handles are chosen naturally when above/below
  const aspect =
    node.type === 'useCase' || node.type === 'dfdExternalEntity'
      ? (box.w / Math.max(box.h, 1)) * 0.75
      : 1.15

  if (Math.abs(dx) >= Math.abs(dy) * aspect) {
    return dx >= 0 ? handles[Position.Right] : handles[Position.Left]
  }
  return dy >= 0 ? handles[Position.Bottom] : handles[Position.Top]
}

export function parseRowIdFromHandle(handleId?: string | null): string | null {
  if (!handleId || !handleId.startsWith('row:')) return null
  const parts = handleId.split(':')
  return parts.length >= 3 && parts[1] ? parts[1] : null
}

export function parseHandlePosition(
  handleId?: string | null
): Position | null {
  if (!handleId || handleId === 'auto') return null
  if (handleId.startsWith('row:')) {
    const side = (handleId.split(':')[2] || '').replace(/-source|-target$/, '')
    if (side === 'left') return Position.Left
    if (side === 'right') return Position.Right
    return null
  }
  const clean = handleId.replace(/-source|-target$/, '')
  if (clean === 'top') return Position.Top
  if (clean === 'right') return Position.Right
  if (clean === 'bottom') return Position.Bottom
  if (clean === 'left') return Position.Left
  return null
}

/**
 * Measures the flow-space Y coordinate of an attribute/method row inside a node.
 * Uses relative DOM ratios so it stays accurate at any canvas zoom level.
 */
export function getRowAnchorY(node: Node, rowId: string): number | null {
  if (typeof document === 'undefined') return null
  const nodeEl = document.querySelector(
    `.react-flow__node[data-id="${CSS.escape(node.id)}"]`
  )
  if (!nodeEl) return null
  const rowEl = nodeEl.querySelector(
    `[data-row-id="${CSS.escape(rowId)}"]`
  )
  if (!rowEl) return null
  const nodeRect = nodeEl.getBoundingClientRect()
  const rowRect = rowEl.getBoundingClientRect()
  if (nodeRect.height <= 0 || rowRect.height <= 0) return null
  const box = getNodeBox(node)
  const relY = (rowRect.top + rowRect.height / 2 - nodeRect.top) / nodeRect.height
  const rawY = box.y + relY * box.h
  return Math.max(box.y + 8, Math.min(box.y + box.h - 8, rawY))
}

/**
 * Computes a handle coordinate on `node` at `pos`, shifted by a normalized
 * `anchorOffset` in `[-0.42, 0.42]` along that side, or pinned to `rowId`.
 */
export function getHandlePointAtOffset(
  node: Node,
  pos: Position,
  anchorOffset = 0,
  rowId?: string | null
): { x: number; y: number; position: Position } {
  const handles = getNodeHandles(node)
  const base = handles[pos]
  if (!base) return handles[Position.Top]

  const box = getNodeBox(node)

  if (rowId && (pos === Position.Left || pos === Position.Right)) {
    const rowY = getRowAnchorY(node, rowId)
    if (rowY !== null) {
      return { x: base.x, y: rowY, position: pos }
    }
  }

  if (
    node.type !== 'actor' &&
    Number.isFinite(anchorOffset) &&
    anchorOffset !== 0
  ) {
    const clamped = Math.max(-0.42, Math.min(0.42, anchorOffset))
    const isOval =
      node.type === 'useCase' || node.type === 'dfdExternalEntity'

    if (pos === Position.Top || pos === Position.Bottom) {
      const x = box.cx + clamped * box.w
      if (isOval) {
        const u = Math.min(0.95, Math.abs(clamped * 2))
        const ry = box.h / 2
        const yOffset = ry * Math.sqrt(Math.max(0, 1 - u * u))
        return {
          x,
          y: pos === Position.Top ? box.cy - yOffset : box.cy + yOffset,
          position: pos,
        }
      }
      return { x, y: base.y, position: pos }
    }
    if (pos === Position.Left || pos === Position.Right) {
      const y = box.cy + clamped * box.h
      if (isOval) {
        const v = Math.min(0.95, Math.abs(clamped * 2))
        const rx = box.w / 2
        const xOffset = rx * Math.sqrt(Math.max(0, 1 - v * v))
        return {
          x: pos === Position.Left ? box.cx - xOffset : box.cx + xOffset,
          y,
          position: pos,
        }
      }
      return { x: base.x, y, position: pos }
    }
  }

  return base
}

/**
 * Returns floating edge endpoints `(sx, sy, tx, ty, sourcePos, targetPos)` between two nodes.
 * Applies a small parallel offset if multiple edges connect the same pair of nodes.
 * When waypoints exist, endpoints face the nearest waypoint.
 * When shifting one node, lockedTargetPos or lockedSourcePos prevents the other end from auto-shifting.
 */
export function getFloatingEdgeParams(
  sourceNode: Node,
  targetNode: Node,
  parallelOffset = 0,
  sourceHandle?: string | null,
  targetHandle?: string | null,
  waypoints?: Array<{ x: number; y: number }>,
  lockedTargetPos?: Position | null,
  lockedSourcePos?: Position | null,
  anchorOptions?: {
    sourceAnchorOffset?: number
    targetAnchorOffset?: number
    sourceRowId?: string | null
    targetRowId?: string | null
  }
): {
  sx: number
  sy: number
  tx: number
  ty: number
  sourcePos: Position
  targetPos: Position
} {
  const sBox = getNodeBox(sourceNode)
  const tBox = getNodeBox(targetNode)

  const sAnchorX = sBox.cx
  const sAnchorY = sourceNode.type === 'actor' ? sBox.y + 33 : sBox.cy
  const tAnchorX = tBox.cx
  const tAnchorY = targetNode.type === 'actor' ? tBox.y + 33 : tBox.cy

  const dx = tAnchorX - sAnchorX
  const dy = tAnchorY - sAnchorY
  const len = Math.hypot(dx, dy) || 1
  const nx = (-dy / len) * parallelOffset
  const ny = (dx / len) * parallelOffset

  const sPos = parseHandlePosition(sourceHandle) || lockedSourcePos || null
  const tPos = parseHandlePosition(targetHandle) || lockedTargetPos || null
  const sRowId = anchorOptions?.sourceRowId ?? parseRowIdFromHandle(sourceHandle)
  const tRowId = anchorOptions?.targetRowId ?? parseRowIdFromHandle(targetHandle)

  const sTargetPt =
    waypoints && waypoints.length > 0
      ? waypoints[0]
      : { x: tAnchorX + nx, y: tAnchorY + ny }

  const tSourcePt =
    waypoints && waypoints.length > 0
      ? waypoints[waypoints.length - 1]
      : { x: sAnchorX + nx, y: sAnchorY + ny }

  const sBasePos =
    sPos ?? getBorderIntersectionPoint(sourceNode, sTargetPt).position
  const tBasePos =
    tPos ?? getBorderIntersectionPoint(targetNode, tSourcePt).position

  const sIntersect = getHandlePointAtOffset(
    sourceNode,
    sBasePos,
    anchorOptions?.sourceAnchorOffset ?? 0,
    sRowId
  )
  const tIntersect = getHandlePointAtOffset(
    targetNode,
    tBasePos,
    anchorOptions?.targetAnchorOffset ?? 0,
    tRowId
  )

  return {
    sx: sIntersect.x,
    sy: sIntersect.y,
    tx: tIntersect.x,
    ty: tIntersect.y,
    sourcePos: sIntersect.position,
    targetPos: tIntersect.position,
  }
}

/**
 * Converts any handle ID on a node to its valid `type="source"` handle counterpart,
 * or `undefined` so React Flow never fails to render an edge due to a source/target handle mismatch.
 */
export function toSourceHandleId(handleId?: string | null): string | undefined {
  if (!handleId) return undefined
  if (handleId.startsWith('row:')) {
    const parts = handleId.split(':')
    const rowId = parts[1]
    const side = (parts[2] || '').replace(/-source|-target$/, '')
    if (side === 'left') return `row:${rowId}:left-source`
    if (side === 'right') return `row:${rowId}:right`
    return undefined
  }
  switch (handleId) {
    case 'top':
    case 'top-source':
      return 'top-source'
    case 'bottom':
    case 'bottom-target':
      return 'bottom'
    case 'left':
    case 'left-source':
      return 'left-source'
    case 'right':
    case 'right-target':
      return 'right'
    default:
      return undefined
  }
}

/**
 * Converts any handle ID on a node to its valid `type="target"` handle counterpart,
 * or `undefined` so React Flow never fails to render an edge due to a source/target handle mismatch.
 */
export function toTargetHandleId(handleId?: string | null): string | undefined {
  if (!handleId) return undefined
  if (handleId.startsWith('row:')) {
    const parts = handleId.split(':')
    const rowId = parts[1]
    const side = (parts[2] || '').replace(/-source|-target$/, '')
    if (side === 'left') return `row:${rowId}:left`
    if (side === 'right') return `row:${rowId}:right-target`
    return undefined
  }
  switch (handleId) {
    case 'top':
    case 'top-source':
      return 'top'
    case 'bottom':
    case 'bottom-target':
      return 'bottom-target'
    case 'left':
    case 'left-source':
      return 'left'
    case 'right':
    case 'right-target':
      return 'right-target'
    default:
      return undefined
  }
}


