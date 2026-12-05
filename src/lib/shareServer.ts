import { createServerFn } from '@tanstack/react-start'
import type { Node, Edge } from '@xyflow/react'
import type { DiagramType } from './diagramStorage'

export interface SharedDiagramRecord {
  id: string
  title: string
  type: DiagramType
  nodes: Node[]
  edges: Edge[]
  createdAt: string
}

export interface SharedDiagramResponse {
  id: string
  title: string
  type: string
  payloadJson: string
  createdAt: string
}

const VALID_DIAGRAM_TYPES = new Set<DiagramType>([
  'use_case',
  'er',
  'class',
  'dfd',
  'sequence',
  'activity',
  'state_machine',
])

const MAX_SHARE_BYTES = 512 * 1024 // 512 KB
const SHARE_ID_RE = /^[a-zA-Z0-9_-]{6,24}$/

function sanitizeNodes(nodes: Node[]): Node[] {
  return nodes.map((n) => {
    const cleanData =
      n.data && typeof n.data === 'object'
        ? { ...(n.data as Record<string, unknown>) }
        : {}
    delete cleanData.autoFocusEdit
    delete cleanData.isHoveredByDrag
    return {
      id: String(n.id),
      type: n.type,
      position: {
        x: Number(n.position?.x) || 0,
        y: Number(n.position?.y) || 0,
      },
      data: cleanData,
      ...(n.parentId ? { parentId: n.parentId } : {}),
      ...(n.extent ? { extent: n.extent } : {}),
      ...(typeof n.zIndex === 'number' ? { zIndex: n.zIndex } : {}),
    }
  })
}

function sanitizeEdges(edges: Edge[]): Edge[] {
  return edges.map((e) => ({
    id: String(e.id),
    source: String(e.source),
    target: String(e.target),
    type: e.type || 'umlEdge',
    ...(e.sourceHandle ? { sourceHandle: e.sourceHandle } : {}),
    ...(e.targetHandle ? { targetHandle: e.targetHandle } : {}),
    ...(e.data ? { data: { ...e.data } } : {}),
  }))
}

async function getSharesDir(): Promise<string> {
  const path = await import('node:path')
  return (
    process.env.UMLY_SHARES_DIR ||
    path.resolve(process.cwd(), '.data', 'shares')
  )
}

export const createShareFn = createServerFn({ method: 'POST' })
  .validator(
    (input: { title: string; type: string; payloadJson: string }) => input
  )
  .handler(async ({ data }) => {
    const fs = await import('node:fs/promises')
    const path = await import('node:path')
    const crypto = await import('node:crypto')

    const title =
      typeof data.title === 'string' && data.title.trim()
        ? data.title.trim().slice(0, 120)
        : 'Untitled Diagram'

    const type: DiagramType = VALID_DIAGRAM_TYPES.has(data.type as DiagramType)
      ? (data.type as DiagramType)
      : 'use_case'

    if (
      typeof data.payloadJson !== 'string' ||
      Buffer.byteLength(data.payloadJson, 'utf8') > MAX_SHARE_BYTES
    ) {
      throw new Error('Diagram exceeds maximum share size (512 KB)')
    }

    const parsed = JSON.parse(data.payloadJson) as {
      nodes?: Node[]
      edges?: Edge[]
    }
    if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
      throw new Error('Invalid diagram payload')
    }

    const id = crypto.randomBytes(8).toString('base64url').slice(0, 10)
    const record: SharedDiagramRecord = {
      id,
      title,
      type,
      nodes: sanitizeNodes(parsed.nodes),
      edges: sanitizeEdges(parsed.edges),
      createdAt: new Date().toISOString(),
    }

    const serialized = JSON.stringify(record)
    if (Buffer.byteLength(serialized, 'utf8') > MAX_SHARE_BYTES) {
      throw new Error('Diagram exceeds maximum share size (512 KB)')
    }

    const dir = await getSharesDir()
    await fs.mkdir(dir, { recursive: true })

    const targetPath = path.join(dir, `${id}.json`)
    const tempPath = path.join(dir, `${id}.${process.pid}.tmp`)
    await fs.writeFile(tempPath, serialized, 'utf8')
    await fs.rename(tempPath, targetPath)

    return { id, createdAt: record.createdAt }
  })

export const getShareFn = createServerFn({ method: 'GET' })
  .validator((input: { shareId: string }) => input)
  .handler(async ({ data }): Promise<SharedDiagramResponse | null> => {
    if (!data?.shareId || !SHARE_ID_RE.test(data.shareId)) {
      return null
    }
    const fs = await import('node:fs/promises')
    const path = await import('node:path')
    const dir = await getSharesDir()
    const filePath = path.join(dir, `${data.shareId}.json`)
    try {
      const raw = await fs.readFile(filePath, 'utf8')
      const parsed = JSON.parse(raw) as SharedDiagramRecord
      if (
        !parsed ||
        !Array.isArray(parsed.nodes) ||
        !Array.isArray(parsed.edges)
      ) {
        return null
      }
      return {
        id: parsed.id,
        title: parsed.title,
        type: parsed.type,
        payloadJson: JSON.stringify({
          nodes: parsed.nodes,
          edges: parsed.edges,
        }),
        createdAt: parsed.createdAt,
      }
    } catch {
      return null
    }
  })
