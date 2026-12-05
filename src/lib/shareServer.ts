import { createServerFn } from '@tanstack/react-start'
import type { Node, Edge } from '@xyflow/react'
import type { Pool } from 'pg'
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

let poolInstance: Pool | null = null
let schemaReadyPromise: Promise<void> | null = null

async function getPool(): Promise<Pool> {
  if (!poolInstance) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is not configured')
    }
    const { Pool: PgPool } = await import('pg')
    poolInstance = new PgPool({
      connectionString,
      max: 10,
    })
  }

  if (!schemaReadyPromise) {
    schemaReadyPromise = poolInstance
      .query(`
        CREATE TABLE IF NOT EXISTS shared_diagrams (
          id TEXT PRIMARY KEY,
          content_hash TEXT NOT NULL UNIQUE,
          title TEXT NOT NULL,
          diagram_type TEXT NOT NULL,
          nodes JSONB NOT NULL,
          edges JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `)
      .then(() => undefined)
      .catch((err) => {
        schemaReadyPromise = null
        throw err
      })
  }

  await schemaReadyPromise
  return poolInstance
}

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

export const createShareFn = createServerFn({ method: 'POST' })
  .validator(
    (input: { title: string; type: string; payloadJson: string }) => input
  )
  .handler(async ({ data }) => {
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

    const cleanNodes = sanitizeNodes(parsed.nodes)
    const cleanEdges = sanitizeEdges(parsed.edges)
    const nodesJson = JSON.stringify(cleanNodes)
    const edgesJson = JSON.stringify(cleanEdges)

    const canonical = JSON.stringify({
      title,
      type,
      nodes: cleanNodes,
      edges: cleanEdges,
    })
    if (Buffer.byteLength(canonical, 'utf8') > MAX_SHARE_BYTES) {
      throw new Error('Diagram exceeds maximum share size (512 KB)')
    }

    const contentHash = crypto
      .createHash('sha256')
      .update(canonical)
      .digest('hex')
    const candidateId = crypto.randomBytes(8).toString('base64url').slice(0, 10)

    const pool = await getPool()
    const result = await pool.query<{ id: string; created_at: Date }>(
      `
        INSERT INTO shared_diagrams (id, content_hash, title, diagram_type, nodes, edges)
        VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)
        ON CONFLICT (content_hash) DO UPDATE
          SET content_hash = EXCLUDED.content_hash
        RETURNING id, created_at
      `,
      [candidateId, contentHash, title, type, nodesJson, edgesJson]
    )

    const row = result.rows[0]
    return {
      id: row.id,
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
    }
  })

export const getShareFn = createServerFn({ method: 'GET' })
  .validator((input: { shareId: string }) => input)
  .handler(async ({ data }): Promise<SharedDiagramResponse | null> => {
    if (!data?.shareId || !SHARE_ID_RE.test(data.shareId)) {
      return null
    }

    const pool = await getPool()
    const result = await pool.query<{
      id: string
      title: string
      diagram_type: string
      nodes: Node[]
      edges: Edge[]
      created_at: Date
    }>(
      `
        SELECT id, title, diagram_type, nodes, edges, created_at
        FROM shared_diagrams
        WHERE id = $1
        LIMIT 1
      `,
      [data.shareId]
    )

    const row = result.rows[0]
    if (!row || !Array.isArray(row.nodes) || !Array.isArray(row.edges)) {
      return null
    }

    return {
      id: row.id,
      title: row.title,
      type: row.diagram_type,
      payloadJson: JSON.stringify({
        nodes: row.nodes,
        edges: row.edges,
      }),
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
    }
  })
