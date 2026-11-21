import type { Node } from '@xyflow/react'

export function getNodeDimensions(n: Node): { w: number; h: number } {
  if (n.type === 'boundary') {
    return {
      w: (n.data?.width as number) || n.measured?.width || 440,
      h: (n.data?.height as number) || n.measured?.height || 380,
    }
  }
  if (n.type === 'erEntity') {
    return {
      w: (n.data?.width as number) || n.measured?.width || 230,
      h: (n.data?.height as number) || n.measured?.height || 140,
    }
  }
  if (n.type === 'umlClass') {
    return {
      w: (n.data?.width as number) || n.measured?.width || 230,
      h: (n.data?.height as number) || n.measured?.height || 160,
    }
  }
  if (n.type === 'dfdProcess') {
    return {
      w: (n.data?.width as number) || n.measured?.width || 160,
      h: (n.data?.height as number) || n.measured?.height || 84,
    }
  }
  if (n.type === 'dfdDataStore') {
    return {
      w: (n.data?.width as number) || n.measured?.width || 184,
      h: (n.data?.height as number) || n.measured?.height || 54,
    }
  }
  if (n.type === 'dfdExternalEntity') {
    return {
      w: (n.data?.width as number) || n.measured?.width || 148,
      h: (n.data?.height as number) || n.measured?.height || 68,
    }
  }
  return {
    w:
      n.measured?.width ??
      (n.type === 'actor' ? 92 : n.type === 'useCase' ? 148 : 150),
    h:
      n.measured?.height ??
      (n.type === 'actor' ? 112 : n.type === 'useCase' ? 68 : 80),
  }
}

export function expandIdsWithBoundaryChildren(
  initialIds: Set<string>,
  allNodes: Node[]
): Set<string> {
  const result = new Set(initialIds)
  let changed = true
  while (changed) {
    changed = false
    for (const b of allNodes) {
      if (!result.has(b.id) || b.type !== 'boundary') continue
      const { w: bw, h: bh } = getNodeDimensions(b)
      const bx1 = b.position.x
      const by1 = b.position.y
      const bx2 = bx1 + bw
      const by2 = by1 + bh

      for (const n of allNodes) {
        if (result.has(n.id)) continue
        const { w: nw, h: nh } = getNodeDimensions(n)
        const cx = n.position.x + nw / 2
        const cy = n.position.y + nh / 2
        if (cx >= bx1 && cx <= bx2 && cy >= by1 && cy <= by2) {
          result.add(n.id)
          changed = true
        }
      }
    }
  }
  return result
}

