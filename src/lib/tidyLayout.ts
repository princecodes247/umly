import dagre from '@dagrejs/dagre'
import { Position, type Node, type Edge } from '@xyflow/react'
import type { UmlNodeData, UmlEdgeData, ErAttribute } from '../types/game'
import {
  getNodeBox,
  toSourceHandleId,
  toTargetHandleId,
} from './floatingEdges'

function computeStructuredNodeSize(node: Node): { w: number; h: number } {
  const d = (node.data || {}) as Partial<UmlNodeData>
  const label = String(d.label || 'Entity')
  if (d.isMinimized) {
    const w =
      Math.ceil(Math.max(190, Math.min(340, label.length * 7.5 + 64)) / 10) *
      10
    return { w, h: 44 }
  }
  if (node.type === 'umlClass') {
    const cAttrs = Array.isArray(d.classAttributes) ? d.classAttributes : []
    const cMethods = Array.isArray(d.classMethods) ? d.classMethods : []
    const stereoExtra = d.classKind && d.classKind !== 'class' ? 16 : 0
    let maxRowW = label.length * 7.8 + 64
    for (const a of cAttrs) {
      const rw = ((a.name?.length || 0) + (a.type?.length || 0) + 5) * 6.8 + 32
      if (rw > maxRowW) maxRowW = rw
    }
    for (const m of cMethods) {
      const rw =
        ((m.name?.length || 0) +
          (m.params?.length || 0) +
          (m.returnType?.length || 0) +
          7) *
          6.8 +
        32
      if (rw > maxRowW) maxRowW = rw
    }
    const w = Math.ceil(Math.max(210, Math.min(340, maxRowW)) / 10) * 10
    const attrH = Math.max(1, cAttrs.length) * 24
    const methodH = d.classKind === 'enum' ? 0 : Math.max(1, cMethods.length) * 24
    const h = Math.ceil(Math.max(110, 44 + stereoExtra + attrH + methodH) / 10) * 10
    return { w, h }
  }
  if (node.type === 'erEntity') {
    const attrs: ErAttribute[] = Array.isArray(d.attributes) ? d.attributes : []
    const weakExtra = d.isWeakEntity ? 44 : 0
    const titleW = label.length * 7.5 + 64 + weakExtra

    let maxAttrW = 0
    for (const attr of attrs) {
      const keyBadgeW = attr.isPrimaryKey ? 38 : attr.isForeignKey ? 28 : 16
      const uqBadgeW = attr.isUnique && !attr.isPrimaryKey ? 26 : 0
      const rowW =
        (attr.name?.length || 0) * 6.8 +
        (attr.dataType?.length || 0) * 6.4 +
        keyBadgeW +
        uqBadgeW +
        36
      if (rowW > maxAttrW) maxAttrW = rowW
    }

    const w =
      Math.ceil(Math.max(210, Math.min(340, Math.max(titleW, maxAttrW))) / 10) *
      10
    const h =
      Math.ceil(
        Math.max(90, 38 + Math.max(1, attrs.length) * 26 + 6) / 10
      ) * 10

    return { w, h }
  }

  if (node.type === 'dfdProcess') {
    const w =
      typeof d.width === 'number'
        ? d.width
        : Math.max(160, Math.min(240, Math.ceil(label.length * 7.2 + 44)))
    const h = typeof d.height === 'number' ? d.height : 96
    return { w, h }
  }
  if (node.type === 'dfdDataStore') {
    const w =
      typeof d.width === 'number'
        ? d.width
        : Math.max(184, Math.min(260, Math.ceil(label.length * 7.2 + 68)))
    const h = typeof d.height === 'number' ? d.height : 54
    return { w, h }
  }
  if (node.type === 'dfdExternalEntity') {
    const w =
      typeof d.width === 'number'
        ? d.width
        : Math.max(156, Math.min(240, Math.ceil(label.length * 7.2 + 56)))
    const h = typeof d.height === 'number' ? d.height : 72
    return { w, h }
  }

  const box = getNodeBox(node)
  return { w: box.w, h: box.h }
}

/**
 * Recomputes optimal sourceHandle / targetHandle connections for edges after nodes
 * have been repositioned/resized, distributing multiple connections cleanly along
 * each side via anchor offsets, and separating parallel/bidirectional edges.
 */
export function computeTidyEdges(tidiedNodes: Node[], edges: Edge[]): Edge[] {
  const nodeMap = new Map(tidiedNodes.map((n) => [n.id, n]))

  // 1. Pick natural facing ports (no weird port-rotation loops)
  const resolved = edges.map((edge) => {
    const sNode = nodeMap.get(edge.source)
    const tNode = nodeMap.get(edge.target)
    if (!sNode || !tNode) {
      return {
        edge,
        sourcePos: Position.Right,
        targetPos: Position.Left,
      }
    }
    const sBox = getNodeBox(sNode)
    const tBox = getNodeBox(tNode)
    const dx = tBox.cx - sBox.cx
    const dy = tBox.cy - sBox.cy
    const sourcePos =
      Math.abs(dx) >= Math.abs(dy) * 1.1
        ? dx >= 0
          ? Position.Right
          : Position.Left
        : dy >= 0
          ? Position.Bottom
          : Position.Top
    const targetPos =
      Math.abs(dx) >= Math.abs(dy) * 1.1
        ? dx >= 0
          ? Position.Left
          : Position.Right
        : dy >= 0
          ? Position.Top
          : Position.Bottom
    return { edge, sourcePos, targetPos }
  })

  // 2. Group attachments per (nodeId, side) and sort by opposite node's perpendicular coord
  const sideBuckets = new Map<
    string,
    Array<{ edgeId: string; isSource: boolean; otherCoord: number }>
  >()
  for (const item of resolved) {
    const sNode = nodeMap.get(item.edge.source)
    const tNode = nodeMap.get(item.edge.target)
    if (!sNode || !tNode) continue
    const sBox = getNodeBox(sNode)
    const tBox = getNodeBox(tNode)

    const sKey = `${item.edge.source}::${item.sourcePos}`
    const sList = sideBuckets.get(sKey) || []
    sList.push({
      edgeId: item.edge.id,
      isSource: true,
      otherCoord:
        item.sourcePos === Position.Top || item.sourcePos === Position.Bottom
          ? tBox.cx
          : tBox.cy,
    })
    sideBuckets.set(sKey, sList)

    const tKey = `${item.edge.target}::${item.targetPos}`
    const tList = sideBuckets.get(tKey) || []
    tList.push({
      edgeId: item.edge.id,
      isSource: false,
      otherCoord:
        item.targetPos === Position.Top || item.targetPos === Position.Bottom
          ? sBox.cx
          : sBox.cy,
    })
    sideBuckets.set(tKey, tList)
  }

  const sourceOffsets = new Map<string, number>()
  const targetOffsets = new Map<string, number>()
  for (const list of sideBuckets.values()) {
    if (list.length <= 1) continue
    list.sort((a, b) => a.otherCoord - b.otherCoord)
    const span = Math.min(0.72, (list.length - 1) * 0.22)
    list.forEach((entry, idx) => {
      const offset = Number(
        (-span / 2 + (idx / Math.max(1, list.length - 1)) * span).toFixed(3)
      )
      if (entry.isSource) sourceOffsets.set(entry.edgeId, offset)
      else targetOffsets.set(entry.edgeId, offset)
    })
  }

  // 3. Group parallel/bidirectional edges between the same pair
  const pairGroups = new Map<string, string[]>()
  for (const edge of edges) {
    const key =
      edge.source <= edge.target
        ? `${edge.source}::${edge.target}`
        : `${edge.target}::${edge.source}`
    const list = pairGroups.get(key) || []
    list.push(edge.id)
    pairGroups.set(key, list)
  }

  return resolved.map(({ edge, sourcePos, targetPos }) => {
    const sNode = nodeMap.get(edge.source)
    const tNode = nodeMap.get(edge.target)
    if (!sNode || !tNode) return edge

    const nextData = { ...(edge.data || {}) } as Record<string, unknown>
    delete nextData.orthogonalOffset
    delete nextData.curveOffset
    delete nextData.waypoints
    delete nextData.sourceAnchorOffset
    delete nextData.targetAnchorOffset
    delete nextData.labelT

    const sOff = sourceOffsets.get(edge.id)
    const tOff = targetOffsets.get(edge.id)
    if (sOff) nextData.sourceAnchorOffset = sOff
    if (tOff) nextData.targetAnchorOffset = tOff

    const pairKey =
      edge.source <= edge.target
        ? `${edge.source}::${edge.target}`
        : `${edge.target}::${edge.source}`
    const group = pairGroups.get(pairKey) || []

    const sBox = getNodeBox(sNode)
    const tBox = getNodeBox(tNode)
    const absDx = Math.abs(tBox.cx - sBox.cx)
    const absDy = Math.abs(tBox.cy - sBox.cy)

    if (group.length > 1) {
      const idx = group.indexOf(edge.id)
      const [aId, bId] =
        edge.source <= edge.target
          ? [edge.source, edge.target]
          : [edge.target, edge.source]
      const aBox = getNodeBox(nodeMap.get(aId)!)
      const bBox = getNodeBox(nodeMap.get(bId)!)
      const cdx = bBox.cx - aBox.cx
      const cdy = bBox.cy - aBox.cy
      const clen = Math.hypot(cdx, cdy) || 1
      const spread = (idx - (group.length - 1) / 2) * 34
      const nx = -cdy / clen
      const ny = cdx / clen
      nextData.routingStyle = 'bezier'
      nextData.curveOffset = {
        x: Math.round(nx * spread),
        y: Math.round(ny * spread),
      }
      // Stagger labels along parallel/bidirectional curves so they never collide
      const labelSlots = [0.34, 0.66, 0.5]
      nextData.labelT = labelSlots[idx % labelSlots.length]
    } else if (
      nextData.relationshipType === 'data_flow' &&
      absDx > 340 &&
      absDy > 120
    ) {
      // Long cross-tier DFD flows route cleanly along orthogonal channels
      nextData.routingStyle = 'orthogonal'
      const bucketIdx = Array.from(sideBuckets.values()).findIndex((b) =>
        b.some((x) => x.edgeId === edge.id)
      )
      const slots = [0.32, 0.68, 0.5, 0.38, 0.62]
      nextData.labelT = slots[Math.abs(bucketIdx) % slots.length]
      nextData.orthogonalOffset = ((Math.abs(bucketIdx) % 5) - 2) * 18
    } else {
      nextData.routingStyle = 'straight'
      if (sOff !== undefined || tOff !== undefined) {
        const bucket =
          sideBuckets.get(`${edge.source}::${sourcePos}`) ||
          sideBuckets.get(`${edge.target}::${targetPos}`) ||
          []
        const bIdx = bucket.findIndex((x) => x.edgeId === edge.id)
        if (bucket.length > 1 && bIdx >= 0) {
          const slots = [0.34, 0.66, 0.44, 0.58, 0.3]
          nextData.labelT = slots[bIdx % slots.length]
        }
      }
    }

    return {
      ...edge,
      sourceHandle: toSourceHandleId(sourcePos),
      targetHandle: toTargetHandleId(targetPos),
      data: nextData,
    }
  })
}

interface BoxRect {
  x: number
  y: number
  w: number
  h: number
}

function rectsOverlap(a: BoxRect, b: BoxRect, pad = 20): boolean {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w + pad > b.x &&
    a.y < b.y + b.h + pad &&
    a.y + a.h + pad > b.y
  )
}

/**
 * Places notes beside the nodes they are connected to when possible, falling back
 * to a tidy right-hand column without overlapping any placed nodes.
 */
function placeNotesNearTargets(
  notes: Node[],
  placedBoxes: Map<string, BoxRect>,
  edges: Edge[],
  fallbackX: number,
  fallbackY: number
): Map<string, { x: number; y: number }> {
  const notePositions = new Map<string, { x: number; y: number }>()
  const occupied: BoxRect[] = Array.from(placedBoxes.values())
  let fallbackOffsetY = 0

  for (const note of notes) {
    const noteBox = getNodeBox(note)
    const connectedEdge = edges.find(
      (e) =>
        (e.source === note.id && placedBoxes.has(e.target)) ||
        (e.target === note.id && placedBoxes.has(e.source))
    )
    const anchorId = connectedEdge
      ? connectedEdge.source === note.id
        ? connectedEdge.target
        : connectedEdge.source
      : null
    const anchor = anchorId ? placedBoxes.get(anchorId) : undefined

    let chosen: BoxRect | null = null
    if (anchor) {
      const candidates: BoxRect[] = [
        { x: anchor.x + anchor.w + 48, y: anchor.y, w: noteBox.w, h: noteBox.h },
        { x: anchor.x, y: anchor.y + anchor.h + 44, w: noteBox.w, h: noteBox.h },
        { x: anchor.x - noteBox.w - 48, y: anchor.y, w: noteBox.w, h: noteBox.h },
        { x: anchor.x, y: anchor.y - noteBox.h - 44, w: noteBox.w, h: noteBox.h },
      ]
      chosen =
        candidates.find((c) => !occupied.some((o) => rectsOverlap(c, o))) ?? null
    }

    if (!chosen) {
      let y = fallbackY + fallbackOffsetY
      while (
        occupied.some((o) =>
          rectsOverlap({ x: fallbackX, y, w: noteBox.w, h: noteBox.h }, o)
        )
      ) {
        y += noteBox.h + 32
      }
      chosen = { x: fallbackX, y, w: noteBox.w, h: noteBox.h }
      fallbackOffsetY = y - fallbackY + noteBox.h + 32
    }

    occupied.push(chosen)
    notePositions.set(note.id, {
      x: Math.round(chosen.x),
      y: Math.round(chosen.y),
    })
  }

  return notePositions
}

/**
 * Runs a Sugiyama layered layout via `@dagrejs/dagre` for Class, ER, and DFD diagrams.
 */
function runDagreDiagramLayout(
  allNodes: Node[],
  coreNodes: Node[],
  edges: Edge[],
  options: {
    rankdir: 'TB' | 'LR'
    nodesep: number
    ranksep: number
    flipInheritance: boolean
  }
): Node[] {
  const g = new dagre.graphlib.Graph({ multigraph: true })
  g.setGraph({
    rankdir: options.rankdir,
    nodesep: options.nodesep,
    ranksep: options.ranksep,
    edgesep: 36,
    marginx: 80,
    marginy: 80,
  })
  g.setDefaultEdgeLabel(() => ({}))

  const coreIds = new Set(coreNodes.map((n) => n.id))
  const sizeMap = new Map<string, { w: number; h: number }>()

  coreNodes.forEach((n) => {
    const size = computeStructuredNodeSize(n)
    sizeMap.set(n.id, size)
    g.setNode(n.id, { width: size.w, height: size.h })
  })

  edges.forEach((edge, idx) => {
    if (!coreIds.has(edge.source) || !coreIds.has(edge.target)) return
    if (edge.source === edge.target) return
    const rel = (edge.data as Partial<UmlEdgeData> | undefined)?.relationshipType
    // Flip Child -> Parent inheritance edges so superclasses/interfaces sit above subclasses
    const shouldFlip =
      options.flipInheritance &&
      (rel === 'generalization' || rel === 'realization')
    const from = shouldFlip ? edge.target : edge.source
    const to = shouldFlip ? edge.source : edge.target
    g.setEdge(from, to, {}, edge.id || `e-${idx}`)
  })

  dagre.layout(g)

  const placedBoxes = new Map<string, BoxRect>()
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  coreNodes.forEach((n) => {
    const layoutNode = g.node(n.id)
    const size = sizeMap.get(n.id)!
    const x = Math.round(layoutNode.x - size.w / 2)
    const y = Math.round(layoutNode.y - size.h / 2)
    placedBoxes.set(n.id, { x, y, w: size.w, h: size.h })
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x + size.w > maxX) maxX = x + size.w
    if (y + size.h > maxY) maxY = y + size.h
  })

  if (!Number.isFinite(minX)) {
    minX = 120
    minY = 120
    maxX = 520
    maxY = 360
  }

  const boundaries = allNodes.filter((n) => n.type === 'boundary')
  const notes = allNodes.filter((n) => n.type === 'note')

  const notePositions = placeNotesNearTargets(
    notes,
    placedBoxes,
    edges,
    Math.round(maxX + 80),
    Math.round(minY)
  )

  const boundaryWidth = Math.max(440, maxX - minX + 100)
  const boundaryHeight = Math.max(320, maxY - minY + 110)

  const boundaryMap = new Map<
    string,
    { x: number; y: number; width: number; height: number }
  >()
  boundaries.forEach((b, idx) => {
    boundaryMap.set(b.id, {
      x: Math.round(minX - 50 + idx * 20),
      y: Math.round(minY - 60 + idx * 20),
      width: Math.round(boundaryWidth),
      height: Math.round(boundaryHeight),
    })
  })

  return allNodes.map((n) => {
    const coreBox = placedBoxes.get(n.id)
    if (coreBox) {
      const isSizedNode =
        n.type === 'umlClass' ||
        n.type === 'erEntity' ||
        n.type === 'dfdProcess' ||
        n.type === 'dfdDataStore' ||
        n.type === 'dfdExternalEntity'
      return {
        ...n,
        position: { x: coreBox.x, y: coreBox.y },
        data: isSizedNode
          ? {
              ...n.data,
              width: coreBox.w,
              ...(n.data?.isMinimized ? {} : { height: coreBox.h }),
            }
          : n.data,
      }
    }

    const notePos = notePositions.get(n.id)
    if (notePos) {
      return { ...n, position: notePos }
    }

    const bLayout = boundaryMap.get(n.id)
    if (bLayout) {
      return {
        ...n,
        position: { x: bLayout.x, y: bLayout.y },
        data: {
          ...n.data,
          width: bLayout.width,
          height: bLayout.height,
        },
      }
    }

    return n
  })
}

/**
 * Diagram-aware auto-layout ("Tidy Up"):
 * - Class & ER diagrams: Dagre top-to-bottom layered layout (with parent-on-top inheritance)
 * - DFD diagrams: Dagre left-to-right flow layout
 * - Use Case diagrams: 3-zone layout (Primary Actors | System Boundary | Secondary Actors)
 */
export function computeTidyLayout(nodes: Node[], edges: Edge[]): Node[] {
  if (nodes.length === 0) return nodes

  const classOrErNodes = nodes.filter(
    (n) => n.type === 'erEntity' || n.type === 'umlClass'
  )
  if (classOrErNodes.length > 0) {
    const isClass = classOrErNodes.some((n) => n.type === 'umlClass')
    return runDagreDiagramLayout(nodes, classOrErNodes, edges, {
      rankdir: 'TB',
      nodesep: 80,
      ranksep: 100,
      flipInheritance: isClass,
    })
  }

  const dfdNodes = nodes.filter(
    (n) =>
      n.type === 'dfdProcess' ||
      n.type === 'dfdDataStore' ||
      n.type === 'dfdExternalEntity'
  )
  if (dfdNodes.length > 0) {
    const processes = dfdNodes
      .filter((n) => n.type === 'dfdProcess')
      .sort((a, b) => {
        const na = parseFloat(
          String((a.data as Partial<UmlNodeData>)?.processNumber || '999')
        )
        const nb = parseFloat(
          String((b.data as Partial<UmlNodeData>)?.processNumber || '999')
        )
        return na - nb
      })
    const stores = dfdNodes
      .filter((n) => n.type === 'dfdDataStore')
      .sort((a, b) => {
        const sa = String((a.data as Partial<UmlNodeData>)?.dataStoreId || a.id)
        const sb = String((b.data as Partial<UmlNodeData>)?.dataStoreId || b.id)
        return sa.localeCompare(sb, undefined, { numeric: true })
      })
    const externals = dfdNodes.filter((n) => n.type === 'dfdExternalEntity')

    const sizeMap = new Map<string, { w: number; h: number }>()
    dfdNodes.forEach((n) => sizeMap.set(n.id, computeStructuredNodeSize(n)))

    const posMap = new Map<string, { x: number; y: number }>()
    const placedBoxes = new Map<string, BoxRect>()

    // 3-Tier Sandwich DFD Layout with generous label channels:
    // Top Row    (y = 60)  : External Entities (ordered by primary connected Process X)
    // Middle Row (y = 380) : Processes 1.0 .. N.0 in a clean horizontal band
    // Bottom Row (y = 680) : Data Stores D1 .. DN (ordered by primary connected Process X)
    const procGap = 150
    const procY = 380
    let procCursorX = 120

    processes.forEach((p) => {
      const sz = sizeMap.get(p.id)!
      const x = Math.round(procCursorX)
      const y = Math.round(procY - sz.h / 2)
      procCursorX += sz.w + procGap
      posMap.set(p.id, { x, y })
      placedBoxes.set(p.id, { x, y, w: sz.w, h: sz.h })
    })

    const primaryConnectedX = (nodeId: string, fallback: number): number => {
      const xs: number[] = []
      for (const e of edges) {
        const otherId =
          e.source === nodeId
            ? e.target
            : e.target === nodeId
              ? e.source
              : null
        if (!otherId) continue
        const box = placedBoxes.get(otherId)
        if (box) {
          xs.push(box.x + box.w / 2)
        }
      }
      if (xs.length === 0) return fallback
      xs.sort((a, b) => a - b)
      const minX = xs[0]
      const avgX = xs.reduce((s, v) => s + v, 0) / xs.length
      return minX * 0.7 + avgX * 0.3
    }

    // Top Row: External Entities
    const extsOrdered = externals
      .map((ext, idx) => ({
        ext,
        desiredCx: primaryConnectedX(ext.id, 160 + idx * 240),
      }))
      .sort((a, b) => a.desiredCx - b.desiredCx)

    let extCursorX = 80
    extsOrdered.forEach(({ ext, desiredCx }) => {
      const sz = sizeMap.get(ext.id)!
      const x = Math.round(Math.max(extCursorX, desiredCx - sz.w / 2))
      const y = 60
      extCursorX = x + sz.w + 90
      posMap.set(ext.id, { x, y })
      placedBoxes.set(ext.id, { x, y, w: sz.w, h: sz.h })
    })

    // Bottom Row: Data Stores
    const storesOrdered = stores
      .map((st, idx) => ({
        st,
        desiredCx: primaryConnectedX(st.id, 160 + idx * 240),
        storeId: String((st.data as Partial<UmlNodeData>)?.dataStoreId || st.id),
      }))
      .sort((a, b) =>
        Math.abs(a.desiredCx - b.desiredCx) > 20
          ? a.desiredCx - b.desiredCx
          : a.storeId.localeCompare(b.storeId, undefined, { numeric: true })
      )

    let storeCursorX = 80
    storesOrdered.forEach(({ st, desiredCx }) => {
      const sz = sizeMap.get(st.id)!
      const x = Math.round(Math.max(storeCursorX, desiredCx - sz.w / 2))
      const y = 680
      storeCursorX = x + sz.w + 90
      posMap.set(st.id, { x, y })
      placedBoxes.set(st.id, { x, y, w: sz.w, h: sz.h })
    })

    const notes = nodes.filter((n) => n.type === 'note')
    const maxRight = Math.max(procCursorX, extCursorX, storeCursorX) + 60
    const notePos = placeNotesNearTargets(
      notes,
      placedBoxes,
      edges,
      Math.round(maxRight),
      procY
    )

    return nodes.map((n) => {
      const p = posMap.get(n.id)
      const sz = sizeMap.get(n.id)
      if (p && sz) {
        return {
          ...n,
          position: p,
          data: {
            ...n.data,
            width: sz.w,
            height: sz.h,
          },
        }
      }
      const np = notePos.get(n.id)
      if (np) return { ...n, position: np }
      return n
    })
  }

  const boundaries = nodes.filter((n) => n.type === 'boundary')
  const useCases = nodes.filter((n) => n.type === 'useCase')
  const actors = nodes.filter((n) => n.type === 'actor')
  const notes = nodes.filter((n) => n.type === 'note')

  const primaryActors = actors.filter((a) => {
    const d = a.data as unknown as UmlNodeData
    return !d.actorType || d.actorType === 'primary'
  })
  const rightActors = actors.filter((a) => {
    const d = a.data as unknown as UmlNodeData
    return d.actorType === 'secondary' || d.actorType === 'system'
  })

  // Build adjacency lookups
  const ucIds = new Set(useCases.map((u) => u.id))
  const rightActorIds = new Set(rightActors.map((a) => a.id))

  // Determine Use Case column rank:
  // Rank 0 = base use cases (connected to primary actors, or not strictly secondary)
  // Rank 1 = included / extending / secondary-actor-only use cases
  const ucRank = new Map<string, number>()
  useCases.forEach((u) => ucRank.set(u.id, 0))

  edges.forEach((e) => {
    const rel = (e.data as unknown as UmlEdgeData)?.relationshipType || 'association'
    if (ucIds.has(e.source) && ucIds.has(e.target)) {
      if (rel === 'include') {
        // source includes target -> target goes to rank 1
        ucRank.set(e.target, 1)
      } else if (rel === 'extend') {
        // source extends target -> source (extending uc) goes to rank 1
        ucRank.set(e.source, 1)
      }
    }
  })

  // If a use case is ONLY connected to secondary/system actors and no primary actors, prefer rank 1 if rank 0 is non-empty
  const hasRank0 = Array.from(ucRank.values()).some((r) => r === 0)
  if (hasRank0 && useCases.length > 3) {
    useCases.forEach((u) => {
      const connectedEdges = edges.filter(
        (e) => e.source === u.id || e.target === u.id
      )
      const touchesRightOnly =
        connectedEdges.length > 0 &&
        connectedEdges.every(
          (e) => rightActorIds.has(e.source) || rightActorIds.has(e.target)
        )
      if (touchesRightOnly) {
        ucRank.set(u.id, 1)
      }
    })
  }

  let col0 = useCases.filter((u) => (ucRank.get(u.id) ?? 0) === 0)
  let col1 = useCases.filter((u) => (ucRank.get(u.id) ?? 0) === 1)

  if (col0.length === 0 && col1.length > 0) {
    col0 = col1
    col1 = []
  }

  // Initial Y ordering by current vertical position
  col0.sort((a, b) => a.position.y - b.position.y)
  col1.sort((a, b) => a.position.y - b.position.y)
  primaryActors.sort((a, b) => a.position.y - b.position.y)
  rightActors.sort((a, b) => a.position.y - b.position.y)

  const tempY = new Map<string, number>()
  col0.forEach((u, i) => tempY.set(u.id, i * 100))
  col1.forEach((u, i) => tempY.set(u.id, i * 100))
  primaryActors.forEach((a, i) => tempY.set(a.id, i * 130))
  rightActors.forEach((a, i) => tempY.set(a.id, i * 130))

  const getNeighbors = (id: string) => {
    const res: string[] = []
    edges.forEach((e) => {
      if (e.source === id) res.push(e.target)
      else if (e.target === id) res.push(e.source)
    })
    return res
  }

  // 4 passes of barycenter sorting to untangle crossing edges
  for (let pass = 0; pass < 4; pass++) {
    const sortCol = (col: Node[], step: number) => {
      col.sort((a, b) => {
        const na = getNeighbors(a.id).filter((id) => tempY.has(id))
        const nb = getNeighbors(b.id).filter((id) => tempY.has(id))
        const ba =
          na.length > 0
            ? na.reduce((s, id) => s + (tempY.get(id) ?? 0), 0) / na.length
            : (tempY.get(a.id) ?? 0)
        const bb =
          nb.length > 0
            ? nb.reduce((s, id) => s + (tempY.get(id) ?? 0), 0) / nb.length
            : (tempY.get(b.id) ?? 0)
        return ba - bb
      })
      col.forEach((item, i) => tempY.set(item.id, i * step))
    }

    sortCol(col0, 100)
    sortCol(col1, 100)
    sortCol(primaryActors, 130)
    sortCol(rightActors, 130)
  }

  // Compute coordinates
  const boundaryLeft = 260
  const boundaryTop = 60
  const ucRowGap = 96
  const ucCol0X = boundaryLeft + 60
  const ucCol1X = boundaryLeft + 300

  const maxUcRows = Math.max(col0.length, col1.length, 1)
  const boundaryPaddingTop = 68
  const boundaryPaddingBottom = 48
  const computedBoundaryWidth = col1.length > 0 ? 510 : 280
  const computedBoundaryHeight = Math.max(
    320,
    boundaryPaddingTop + maxUcRows * ucRowGap + boundaryPaddingBottom - 24
  )

  const newPositions = new Map<string, { x: number; y: number }>()
  const newSizes = new Map<string, { width: number; height: number }>()
  const placedBoxes = new Map<string, BoxRect>()

  // Place primary boundary (and any extra boundaries)
  boundaries.forEach((b, idx) => {
    const bx = boundaryLeft + idx * (computedBoundaryWidth + 60)
    const by = boundaryTop
    newPositions.set(b.id, { x: bx, y: by })
    newSizes.set(b.id, {
      width: computedBoundaryWidth,
      height: computedBoundaryHeight,
    })
  })

  // Center col0 vertically inside boundary
  const col0Height = (col0.length - 1) * ucRowGap + 60
  const col0StartY =
    boundaryTop +
    boundaryPaddingTop +
    Math.max(
      0,
      (computedBoundaryHeight -
        boundaryPaddingTop -
        boundaryPaddingBottom -
        col0Height) /
        2
    )
  col0.forEach((u, idx) => {
    const pos = {
      x: Math.round(ucCol0X),
      y: Math.round(col0StartY + idx * ucRowGap),
    }
    const box = getNodeBox(u)
    newPositions.set(u.id, pos)
    placedBoxes.set(u.id, { ...pos, w: box.w, h: box.h })
  })

  // Center col1 vertically inside boundary
  const col1Height = (col1.length - 1) * ucRowGap + 60
  const col1StartY =
    boundaryTop +
    boundaryPaddingTop +
    Math.max(
      0,
      (computedBoundaryHeight -
        boundaryPaddingTop -
        boundaryPaddingBottom -
        col1Height) /
        2
    )
  col1.forEach((u, idx) => {
    const pos = {
      x: Math.round(ucCol1X),
      y: Math.round(col1StartY + idx * ucRowGap),
    }
    const box = getNodeBox(u)
    newPositions.set(u.id, pos)
    placedBoxes.set(u.id, { ...pos, w: box.w, h: box.h })
  })

  // Place primary actors on the left
  const actorRowGap = 150
  const pActorsHeight = (primaryActors.length - 1) * actorRowGap + 110
  const pActorsStartY =
    boundaryTop + Math.max(20, (computedBoundaryHeight - pActorsHeight) / 2)
  primaryActors.forEach((a, idx) => {
    const pos = {
      x: 60,
      y: Math.round(pActorsStartY + idx * actorRowGap),
    }
    const box = getNodeBox(a)
    newPositions.set(a.id, pos)
    placedBoxes.set(a.id, { ...pos, w: box.w, h: box.h })
  })

  // Place secondary / system actors on the right
  const rightActorX = boundaryLeft + computedBoundaryWidth + 100
  const rActorsHeight = (rightActors.length - 1) * actorRowGap + 110
  const rActorsStartY =
    boundaryTop + Math.max(20, (computedBoundaryHeight - rActorsHeight) / 2)
  rightActors.forEach((a, idx) => {
    const pos = {
      x: Math.round(rightActorX),
      y: Math.round(rActorsStartY + idx * actorRowGap),
    }
    const box = getNodeBox(a)
    newPositions.set(a.id, pos)
    placedBoxes.set(a.id, { ...pos, w: box.w, h: box.h })
  })

  // Place notes near their connected nodes (or neatly below the boundary if unattached)
  const notePositions = placeNotesNearTargets(
    notes,
    placedBoxes,
    edges,
    Math.round(boundaryLeft),
    Math.round(boundaryTop + computedBoundaryHeight + 36)
  )
  notePositions.forEach((pos, id) => newPositions.set(id, pos))

  return nodes.map((n) => {
    const pos = newPositions.get(n.id)
    const size = newSizes.get(n.id)
    if (!pos && !size) return n
    return {
      ...n,
      position: pos ?? n.position,
      data: size
        ? {
            ...n.data,
            width: size.width,
            height: size.height,
          }
        : n.data,
    }
  })
}
