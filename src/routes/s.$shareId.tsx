import { useMemo, useRef, useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import type { Node, Edge } from '@xyflow/react'
import { Copy, Check, FolderPlus, ArrowLeft, Share2 } from 'lucide-react'
import { StudioCanvas } from '../components/studio/StudioCanvas'
import { getShareFn } from '../lib/shareServer'
import { saveDiagramDraft, type DiagramType } from '../lib/diagramStorage'
import { DIAGRAM_TYPE_META } from '../lib/diagramMeta'
import { UmlyLogo } from '../components/ui/UmlyLogo'

export const Route = createFileRoute('/s/$shareId')({
  loader: async ({ params }) => {
    return await getShareFn({ data: { shareId: params.shareId } })
  },
  component: SharedDiagramPage,
})

function SharedDiagramPage() {
  const shared = Route.useLoaderData()
  const navigate = useNavigate()
  const [copiedLink, setCopiedLink] = useState(false)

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
  const meta =
    DIAGRAM_TYPE_META[diagramType as keyof typeof DIAGRAM_TYPE_META] ||
    DIAGRAM_TYPE_META.use_case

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

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 1800)
    } catch {
      // Ignore clipboard permission errors
    }
  }

  const customHeader = (
    <header className="h-12 px-3 sm:px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] flex items-center justify-between gap-3 shrink-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <Link
          to="/workspace"
          className="flex items-center gap-2 text-[var(--text-primary)] hover:opacity-80 transition-opacity shrink-0"
          title="Back to Workspace"
        >
          <UmlyLogo size="sm" />
        </Link>
        <div className="h-4 w-px bg-[var(--border-subtle)]" />
        <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
          {shared.title}
        </span>
        <span
          className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-medium shrink-0 ${meta.pillClass}`}
        >
          {meta.label}
        </span>
        <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono bg-[var(--bg-secondary)] text-[var(--text-tertiary)] border border-[var(--border-subtle)] shrink-0">
          Shared Snapshot
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleCopyLink}
          className="py-1.5 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 bg-[var(--bg-secondary)] hover:bg-[var(--hover-bg)] text-[var(--text-primary)] border border-[var(--border-default)] transition-colors cursor-pointer"
        >
          {copiedLink ? (
            <>
              <Check className="w-3.5 h-3.5 text-[var(--notion-green-text)]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Copy Link</span>
            </>
          )}
        </button>
        <button
          type="button"
          onClick={handleSaveToWorkspace}
          className="py-1.5 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 bg-gray-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-90 transition-opacity shadow-xs cursor-pointer"
        >
          <FolderPlus className="w-3.5 h-3.5" />
          <span>Save Copy to Workspace</span>
        </button>
      </div>
    </header>
  )

  return (
    <main className="flex-1 w-full h-screen min-h-[500px] flex flex-col overflow-hidden bg-[var(--bg-primary)]">
      <StudioCanvas
        puzzle={{
          initialNodes: parsedPayload.nodes,
          initialEdges: parsedPayload.edges,
          diagramType,
          title: shared.title,
          resetKey: shared.id,
          customHeader,
          collapseInspectorByDefault: true,
          onDiagramChange: (nds, eds) => {
            latestNodesRef.current = nds
            latestEdgesRef.current = eds
          },
        }}
      />
    </main>
  )
}
