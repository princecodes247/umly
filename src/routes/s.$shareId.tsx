import { useMemo, useRef } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import type { Node, Edge } from '@xyflow/react'
import { ArrowLeft, Share2 } from 'lucide-react'
import { StudioCanvas } from '../components/studio/StudioCanvas'
import { getShareFn } from '../lib/shareServer'
import { saveDiagramDraft, type DiagramType } from '../lib/diagramStorage'

export const Route = createFileRoute('/s/$shareId')({
  loader: async ({ params }) => {
    return await getShareFn({ data: { shareId: params.shareId } })
  },
  component: SharedDiagramPage,
})

function SharedDiagramPage() {
  const shared = Route.useLoaderData()
  const navigate = useNavigate()

  const parsedPayload = useMemo(() => {
    if (!shared) return { nodes: [] as Node[], edges: [] as Edge[] }
    try {
      const p = JSON.parse(shared.payloadJson) as {
        nodes?: Node[]
        edges?: Edge[]
      }
      return {
        nodes: Array.isArray(p.nodes) ? p.nodes : [],
        edges: Array.isArray(p.edges) ? p.edges : [],
      }
    } catch {
      return { nodes: [] as Node[], edges: [] as Edge[] }
    }
  }, [shared])

  const latestNodesRef = useRef<Node[]>(parsedPayload.nodes)
  const latestEdgesRef = useRef<Edge[]>(parsedPayload.edges)

  if (!shared) {
    return (
      <main className="flex-1 w-full h-screen flex flex-col items-center justify-center bg-[var(--bg-primary)] px-6 text-center">
        <div className="max-w-md space-y-4">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-default)]">
            <Share2 className="w-5 h-5 text-[var(--text-tertiary)]" />
          </div>
          <h1 className="text-lg font-semibold text-[var(--text-primary)]">
            Shared diagram not found
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            This share link may be invalid or no longer available on this server.
          </p>
          <div className="pt-2 flex items-center justify-center gap-2">
            <Link
              to="/workspace"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium bg-[var(--bg-secondary)] hover:bg-[var(--hover-bg)] text-[var(--text-primary)] border border-[var(--border-default)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Go to Workspace</span>
            </Link>
            <Link
              to="/studio"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-gray-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-90 transition-opacity"
            >
              <span>Open Studio</span>
            </Link>
          </div>
        </div>
      </main>
    )
  }

  const diagramType = (shared.type || 'use_case') as DiagramType

  const handleSaveToWorkspace = () => {
    const newId = `draft-${Date.now()}`
    const now = new Date().toISOString()
    saveDiagramDraft({
      id: newId,
      title: shared.title,
      type: diagramType,
      createdAt: now,
      updatedAt: now,
      nodes: latestNodesRef.current,
      edges: latestEdgesRef.current,
    })
    navigate({ to: '/studio/$diagramId', params: { diagramId: newId } })
  }

  return (
    <main className="flex-1 w-full h-screen min-h-[500px] flex flex-col overflow-hidden bg-[var(--bg-primary)]">
      <StudioCanvas
        puzzle={{
          initialNodes: parsedPayload.nodes,
          initialEdges: parsedPayload.edges,
          diagramType,
          title: shared.title,
          resetKey: shared.id,
          onSaveCopyToWorkspace: handleSaveToWorkspace,
          onDiagramChange: (nds, eds) => {
            latestNodesRef.current = nds
            latestEdgesRef.current = eds
          },
        }}
      />
    </main>
  )
}
