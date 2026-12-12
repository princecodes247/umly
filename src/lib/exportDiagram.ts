import { toPng, toJpeg, toSvg, toBlob } from 'html-to-image'
import { getNodesBounds, type Node, type Edge } from '@xyflow/react'
import type { UmlNodeData, UmlEdgeData } from '../types/game'

export type ExportFormat = 'png' | 'jpeg' | 'svg'
export type ExportBoundary = 'all' | 'selection' | 'viewport' | 'custom'
export type ExportResolution = 1 | 2 | 3 | 4
export type ExportBackground = 'theme' | 'white' | 'transparent'

export interface ExportCustomRect {
  x: number
  y: number
  width: number
  height: number
}

export interface ExportImageOptions {
  format: ExportFormat
  pixelRatio?: ExportResolution
  quality?: number
  boundary?: ExportBoundary
  padding?: number
  background?: ExportBackground
  customBounds?: ExportCustomRect | null
  nodes?: Node[]
  edges?: Edge[]
  selectedNodeIds?: string[]
  fileName?: string
}

export interface DiagramProject {
  title: string
  version: string
  updatedAt: string
  nodes: Node[]
  edges: Edge[]
}

const THEME_CSS_VARS = [
  '--bg-primary',
  '--bg-secondary',
  '--bg-tertiary',
  '--bg-sidebar',
  '--bg-modal',
  '--text-primary',
  '--text-secondary',
  '--text-tertiary',
  '--border-subtle',
  '--border-default',
  '--border-strong',
  '--hover-bg',
  '--hover-bg-strong',
  '--active-bg',
  '--selection-bg',
  '--notion-default-bg',
  '--notion-default-text',
  '--notion-gray-bg',
  '--notion-gray-text',
  '--notion-brown-bg',
  '--notion-brown-text',
  '--notion-orange-bg',
  '--notion-orange-text',
  '--notion-yellow-bg',
  '--notion-yellow-text',
  '--notion-green-bg',
  '--notion-green-text',
  '--notion-blue-bg',
  '--notion-blue-text',
  '--notion-purple-bg',
  '--notion-purple-text',
  '--notion-pink-bg',
  '--notion-pink-text',
  '--notion-red-bg',
  '--notion-red-text',
  '--primary-btn',
  '--primary-btn-hover',
  '--primary-btn-text',
]

function prepareCanvasForExport(canvasElement: HTMLElement) {
  const rootStyle = getComputedStyle(document.documentElement)
  const previousInlineVars = new Map<string, string>()

  for (const varName of THEME_CSS_VARS) {
    previousInlineVars.set(
      varName,
      canvasElement.style.getPropertyValue(varName)
    )
    const resolved = rootStyle.getPropertyValue(varName).trim()
    if (resolved) {
      canvasElement.style.setProperty(varName, resolved)
    }
  }

  const bgPrimary = rootStyle.getPropertyValue('--bg-primary').trim()
  const bgSecondary = rootStyle.getPropertyValue('--bg-secondary').trim()
  const isDark =
    document.documentElement.getAttribute('data-theme') === 'dark' ||
    document.documentElement.classList.contains('dark') ||
    (document.documentElement.getAttribute('data-theme') !== 'light' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)

  const backgroundColor =
    bgSecondary || bgPrimary || (isDark ? '#191919' : '#ffffff')

  const prevBg = canvasElement.style.backgroundColor
  const prevColor = canvasElement.style.color
  canvasElement.style.backgroundColor = backgroundColor
  canvasElement.style.color =
    rootStyle.getPropertyValue('--text-primary').trim() ||
    (isDark ? '#e6e6e6' : '#37352f')

  const controls = canvasElement.querySelectorAll(
    '.react-flow__controls, .react-flow__minimap, .react-flow__panel, .react-flow__node-toolbar, .studio-bottom-dock'
  )
  controls.forEach((el) => {
    ;(el as HTMLElement).style.display = 'none'
  })

  const restore = () => {
    for (const [varName, prevVal] of previousInlineVars.entries()) {
      if (prevVal) {
        canvasElement.style.setProperty(varName, prevVal)
      } else {
        canvasElement.style.removeProperty(varName)
      }
    }
    canvasElement.style.backgroundColor = prevBg
    canvasElement.style.color = prevColor
    controls.forEach((el) => {
      ;(el as HTMLElement).style.display = ''
    })
  }

  return { backgroundColor, restore }
}

function shouldIncludeExportNode(node: Node | HTMLElement): boolean {
  if (node instanceof HTMLElement) {
    if (
      node.classList.contains('react-flow__controls') ||
      node.classList.contains('react-flow__minimap') ||
      node.classList.contains('react-flow__panel') ||
      node.classList.contains('react-flow__node-toolbar') ||
      node.classList.contains('studio-bottom-dock')
    ) {
      return false
    }
  }
  return true
}

export async function exportDiagramAsPng(
  canvasElement: HTMLElement,
  fileName = 'use-case-diagram.png'
): Promise<void> {
  await exportDiagramImage(canvasElement, {
    format: 'png',
    pixelRatio: 2,
    quality: 0.98,
    boundary: 'viewport',
    background: 'theme',
    fileName,
  })
}

function getViewportZoom(viewportEl: HTMLElement): number {
  const tr = getComputedStyle(viewportEl).transform
  if (!tr || tr === 'none') return 1
  try {
    const matrix = new DOMMatrix(tr)
    return matrix.a > 0 ? matrix.a : 1
  } catch {
    return 1
  }
}

function getRenderedFlowBounds(
  viewportEl: HTMLElement,
  baseBounds: { x: number; y: number; width: number; height: number },
  selectedSet?: Set<string>,
  includedEdgeIds?: Set<string> | null
): { x: number; y: number; width: number; height: number } {
  const zoom = getViewportZoom(viewportEl)
  const vpRect = viewportEl.getBoundingClientRect()

  let minX = baseBounds.x
  let minY = baseBounds.y
  let maxX = baseBounds.x + baseBounds.width
  let maxY = baseBounds.y + baseBounds.height

  const expandFromRect = (r: DOMRect) => {
    if (r.width === 0 && r.height === 0) return
    const fx1 = (r.left - vpRect.left) / zoom
    const fy1 = (r.top - vpRect.top) / zoom
    const fx2 = (r.right - vpRect.left) / zoom
    const fy2 = (r.bottom - vpRect.top) / zoom
    if (fx1 < minX) minX = fx1
    if (fy1 < minY) minY = fy1
    if (fx2 > maxX) maxX = fx2
    if (fy2 > maxY) maxY = fy2
  }

  viewportEl.querySelectorAll('.react-flow__node').forEach((el) => {
    const id = el.getAttribute('data-id')
    if (selectedSet && id && !selectedSet.has(id)) return
    expandFromRect(el.getBoundingClientRect())
    // Include any overflowing child labels (e.g. Actor / UseCase external captions)
    el.querySelectorAll('span, p, div').forEach((child) => {
      const cr = child.getBoundingClientRect()
      if (cr.width > 0 && cr.height > 0) {
        expandFromRect(cr)
      }
    })
  })

  viewportEl.querySelectorAll('.react-flow__edge').forEach((el) => {
    const id = el.getAttribute('data-id')
    if (includedEdgeIds && id && !includedEdgeIds.has(id)) return
    const path = el.querySelector('path.react-flow__edge-path')
    if (path) {
      expandFromRect(path.getBoundingClientRect())
    }
  })

  if (!selectedSet) {
    viewportEl
      .querySelectorAll('.react-flow__edgelabel-renderer > *')
      .forEach((el) => {
        expandFromRect(el.getBoundingClientRect())
      })
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  }
}

export function computeExportDimensions(
  canvasElement: HTMLElement | null,
  options: Pick<
    ExportImageOptions,
    'boundary' | 'padding' | 'pixelRatio' | 'customBounds' | 'nodes' | 'selectedNodeIds' | 'format'
  >
): { width: number; height: number; pixelWidth: number; pixelHeight: number } | null {
  if (!canvasElement) return null
  const boundary = options.boundary ?? 'all'
  const padding = options.padding ?? 40
  const pixelRatio = options.format === 'svg' ? 1 : (options.pixelRatio ?? 2)

  let width = canvasElement.clientWidth || 800
  let height = canvasElement.clientHeight || 600

  const viewportEl = canvasElement.querySelector(
    '.react-flow__viewport'
  ) as HTMLElement | null

  if (boundary === 'custom' && options.customBounds) {
    width = Math.max(80, Math.ceil(options.customBounds.width))
    height = Math.max(80, Math.ceil(options.customBounds.height))
  } else if (boundary === 'selection' && options.nodes && options.selectedNodeIds?.length) {
    const selectedSet = new Set(options.selectedNodeIds)
    const selected = options.nodes.filter((n) => selectedSet.has(n.id))
    if (selected.length > 0) {
      let bounds = getNodesBounds(selected)
      if (viewportEl) {
        bounds = getRenderedFlowBounds(viewportEl, bounds, selectedSet)
      }
      width = Math.max(120, Math.ceil(bounds.width + padding * 2))
      height = Math.max(120, Math.ceil(bounds.height + padding * 2))
    }
  } else if (boundary === 'all' && options.nodes && options.nodes.length > 0) {
    let bounds = getNodesBounds(options.nodes)
    if (viewportEl) {
      bounds = getRenderedFlowBounds(viewportEl, bounds)
    }
    width = Math.max(120, Math.ceil(bounds.width + padding * 2))
    height = Math.max(120, Math.ceil(bounds.height + padding * 2))
  }

  return {
    width,
    height,
    pixelWidth: Math.round(width * pixelRatio),
    pixelHeight: Math.round(height * pixelRatio),
  }
}

export async function exportDiagramImage(
  canvasElement: HTMLElement,
  options: ExportImageOptions
): Promise<void> {
  const {
    format,
    pixelRatio = 2,
    quality = 0.95,
    boundary = 'all',
    padding = 40,
    background = 'theme',
    customBounds,
    nodes = [],
    edges = [],
    selectedNodeIds = [],
    fileName,
  } = options

  const { backgroundColor: themeBg, restore } = prepareCanvasForExport(canvasElement)

  const resolvedBg =
    background === 'transparent'
      ? format === 'jpeg'
        ? '#ffffff'
        : undefined
      : background === 'white'
        ? '#ffffff'
        : themeBg

  const selectedSet = new Set(selectedNodeIds)
  const isSelectionFilter = boundary === 'selection' && selectedSet.size > 0
  const includedEdgeIds = isSelectionFilter
    ? new Set(
        edges
          .filter((e) => selectedSet.has(e.source) && selectedSet.has(e.target))
          .map((e) => e.id)
      )
    : null

  const filterFn = (domNode: HTMLElement) => {
    if (!shouldIncludeExportNode(domNode)) return false
    if (isSelectionFilter && domNode instanceof HTMLElement) {
      if (domNode.classList.contains('react-flow__node')) {
        const id = domNode.getAttribute('data-id')
        if (id && !selectedSet.has(id)) return false
      }
      if (domNode.classList.contains('react-flow__edge')) {
        const id = domNode.getAttribute('data-id')
        if (id && includedEdgeIds && !includedEdgeIds.has(id)) return false
      }
    }
    return true
  }

  const tempClonedMarkerSvgs: SVGSVGElement[] = []

  try {
    let targetEl: HTMLElement = canvasElement
    let exportWidth: number | undefined
    let exportHeight: number | undefined
    let customStyle: Partial<CSSStyleDeclaration> | undefined

    const viewportEl = canvasElement.querySelector(
      '.react-flow__viewport'
    ) as HTMLElement | null

    if (viewportEl && boundary !== 'viewport') {
      let bounds: { x: number; y: number; width: number; height: number } | null = null
      let pad = padding

      if (boundary === 'custom' && customBounds) {
        bounds = customBounds
        pad = 0
      } else if (boundary === 'selection' && selectedSet.size > 0) {
        const selected = nodes.filter((n) => selectedSet.has(n.id))
        if (selected.length > 0) {
          bounds = getRenderedFlowBounds(
            viewportEl,
            getNodesBounds(selected),
            selectedSet,
            includedEdgeIds
          )
        }
      } else if (boundary === 'all' && nodes.length > 0) {
        bounds = getRenderedFlowBounds(viewportEl, getNodesBounds(nodes))
      }

      if (bounds) {
        targetEl = viewportEl
        exportWidth = Math.max(120, Math.ceil(bounds.width + pad * 2))
        exportHeight = Math.max(120, Math.ceil(bounds.height + pad * 2))
        customStyle = {
          width: `${exportWidth}px`,
          height: `${exportHeight}px`,
          transform: `translate(${-bounds.x + pad}px, ${-bounds.y + pad}px) scale(1)`,
          transformOrigin: '0 0',
          color: canvasElement.style.color,
        }

        // React Flow and UmlMarkers render <svg><defs><marker>...</marker></defs></svg>
        // as siblings of .react-flow__viewport. Clone them into viewportEl for export so
        // url(#...) markerStart / markerEnd arrowheads resolve in the exported image.
        const allSvgs = canvasElement.querySelectorAll('svg')
        allSvgs.forEach((svg) => {
          if (!viewportEl.contains(svg) && svg.querySelector('marker')) {
            const clone = svg.cloneNode(true) as SVGSVGElement
            viewportEl.appendChild(clone)
            tempClonedMarkerSvgs.push(clone)
          }
        })
      }
    }

    const commonOpts = {
      quality,
      pixelRatio: format === 'svg' ? 1 : pixelRatio,
      backgroundColor: resolvedBg,
      filter: (node: HTMLElement) => filterFn(node),
      ...(exportWidth ? { width: exportWidth } : {}),
      ...(exportHeight ? { height: exportHeight } : {}),
      ...(customStyle ? { style: customStyle } : {}),
    }

    let dataUrl: string
    if (format === 'svg') {
      dataUrl = await toSvg(targetEl, commonOpts)
    } else if (format === 'jpeg') {
      dataUrl = await toJpeg(targetEl, commonOpts)
    } else {
      dataUrl = await toPng(targetEl, commonOpts)
    }

    const ext = format === 'jpeg' ? 'jpg' : format
    const link = document.createElement('a')
    link.download = fileName || `diagram.${ext}`
    link.href = dataUrl
    link.click()
  } finally {
    tempClonedMarkerSvgs.forEach((clone) => clone.remove())
    restore()
  }
}

export async function copyDiagramAsPngToClipboard(
  canvasElement: HTMLElement
): Promise<boolean> {
  const { backgroundColor, restore } = prepareCanvasForExport(canvasElement)

  try {
    const blob = await toBlob(canvasElement, {
      quality: 0.98,
      pixelRatio: 2,
      backgroundColor,
      filter: (node) => shouldIncludeExportNode(node as HTMLElement),
    })

    if (!blob || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
      return false
    }

    await navigator.clipboard.write([
      new ClipboardItem({
        'image/png': blob,
      }),
    ])
    return true
  } catch (err) {
    console.error('Failed to copy diagram image to clipboard', err)
    return false
  } finally {
    restore()
  }
}

export async function exportDiagramAsSvg(
  canvasElement: HTMLElement,
  fileName = 'use-case-diagram.svg'
): Promise<void> {
  await exportDiagramImage(canvasElement, {
    format: 'svg',
    boundary: 'viewport',
    background: 'theme',
    fileName,
  })
}

export function generatePlantUml(
  title: string,
  nodes: Node[],
  edges: Edge[]
): string {
  const classNodes = nodes.filter((n) => n.type === 'umlClass')
  if (classNodes.length > 0) {
    const safeName = (s: string) =>
      (s || 'Class').replace(/[^a-zA-Z0-9_]/g, '_')
    const classMap = new Map(
      classNodes.map((n) => {
        const d = n.data as unknown as UmlNodeData
        return [n.id, safeName(d.label || n.id)]
      })
    )
    const lines: string[] = [
      '@startuml',
      `title ${title || 'Class Diagram'}`,
      '',
    ]

    classNodes.forEach((n) => {
      const d = n.data as unknown as UmlNodeData
      const name = classMap.get(n.id) || 'Class'
      const keyword =
        d.classKind === 'interface'
          ? 'interface'
          : d.classKind === 'abstract'
            ? 'abstract class'
            : d.classKind === 'enum'
              ? 'enum'
              : 'class'
      lines.push(`${keyword} ${name} {`)
      ;(d.classAttributes || []).forEach((a) => {
        lines.push(`  ${a.visibility}${a.name}: ${a.type}`)
      })
      ;(d.classMethods || []).forEach((m) => {
        const ret = m.returnType ? `: ${m.returnType}` : ''
        lines.push(`  ${m.visibility}${m.name}(${m.params})${ret}`)
      })
      lines.push('}')
      lines.push('')
    })

    edges.forEach((e) => {
      const s = classMap.get(e.source)
      const t = classMap.get(e.target)
      if (!s || !t) return
      const ed = e.data as unknown as UmlEdgeData
      const rel = ed?.relationshipType || 'association'
      const arrow =
        rel === 'generalization'
          ? '--|>'
          : rel === 'realization'
            ? '..|>'
            : rel === 'aggregation'
              ? 'o--'
              : rel === 'composition'
                ? '*--'
                : rel === 'dependency'
                  ? '..>'
                  : '--'
      const lbl = ed?.label ? ` : ${ed.label}` : ''
      lines.push(`${s} ${arrow} ${t}${lbl}`)
    })

    lines.push('@enduml')
    return lines.join('\n')
  }

  const dfdNodes = nodes.filter(
    (n) =>
      n.type === 'dfdProcess' ||
      n.type === 'dfdDataStore' ||
      n.type === 'dfdExternalEntity'
  )
  if (dfdNodes.length > 0) {
    const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_]/g, '_')
    const lines: string[] = [
      '@startuml',
      `title ${title || 'Data Flow Diagram'}`,
      'left to right direction',
      '',
    ]
    dfdNodes.forEach((n) => {
      const d = n.data as unknown as UmlNodeData
      const id = safeId(n.id)
      const label = (d.label || 'Node').replace(/"/g, "'")
      if (n.type === 'dfdProcess') {
        const num = d.processNumber ? `${d.processNumber} ` : ''
        lines.push(`usecase "${num}${label}" as ${id}`)
      } else if (n.type === 'dfdDataStore') {
        const storeId = d.dataStoreId ? `${d.dataStoreId}: ` : ''
        lines.push(`database "${storeId}${label}" as ${id}`)
      } else {
        lines.push(`rectangle "${label}" as ${id}`)
      }
    })
    lines.push('')
    edges.forEach((e) => {
      const ed = e.data as unknown as UmlEdgeData
      const lbl = ed?.label ? ` : ${ed.label}` : ''
      lines.push(`${safeId(e.source)} --> ${safeId(e.target)}${lbl}`)
    })
    lines.push('@enduml')
    return lines.join('\n')
  }

  const lines: string[] = [
    '@startuml',
    `title ${title || 'Use Case Diagram'}`,
    'left to right direction',
    'skinparam packageStyle rectangle',
    '',
  ]

  const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_]/g, '_')

  const boundaries = nodes.filter((n) => n.type === 'boundary')
  const actors = nodes.filter((n) => n.type === 'actor')
  const useCases = nodes.filter((n) => n.type === 'useCase')
  const notes = nodes.filter((n) => n.type === 'note')

  actors.forEach((a) => {
    const d = a.data as unknown as UmlNodeData
    const st = d.stereotype
      ? ` <<${d.stereotype}>>`
      : d.actorType === 'system'
        ? ' <<system>>'
        : d.actorType === 'secondary'
          ? ' <<secondary>>'
          : ''
    lines.push(`actor "${d.label || 'Actor'}" as ${safeId(a.id)}${st}`)
  })

  if (actors.length > 0) lines.push('')

  if (boundaries.length > 0) {
    const b = boundaries[0]
    const bd = b.data as unknown as UmlNodeData
    lines.push(`rectangle "${bd.boundaryTitle || bd.label || 'System'}" {`)
    useCases.forEach((u) => {
      const ud = u.data as unknown as UmlNodeData
      const st = ud.stereotype ? ` <<${ud.stereotype}>>` : ''
      lines.push(`  usecase "${ud.label || 'Use Case'}" as ${safeId(u.id)}${st}`)
    })
    lines.push('}')
  } else {
    useCases.forEach((u) => {
      const ud = u.data as unknown as UmlNodeData
      const st = ud.stereotype ? ` <<${ud.stereotype}>>` : ''
      lines.push(`usecase "${ud.label || 'Use Case'}" as ${safeId(u.id)}${st}`)
    })
  }

  if (notes.length > 0) {
    lines.push('')
    notes.forEach((n) => {
      const nd = n.data as unknown as UmlNodeData
      const text = (nd.description || nd.label || 'Note').replace(/\n/g, '\\n')
      lines.push(`note "${text}" as ${safeId(n.id)}`)
    })
  }

  if (edges.length > 0) {
    lines.push('')
    edges.forEach((e) => {
      const ed = e.data as unknown as UmlEdgeData
      const rel = ed?.relationshipType || 'association'
      const s = safeId(e.source)
      const t = safeId(e.target)
      if (rel === 'include') {
        lines.push(`${s} ..> ${t} : <<include>>`)
      } else if (rel === 'extend') {
        const cond = ed?.condition ? ` (${ed.condition})` : ''
        lines.push(`${s} ..> ${t} : <<extend>>${cond}`)
      } else if (rel === 'generalization') {
        lines.push(`${s} --|> ${t}`)
      } else {
        const lbl = ed?.label ? ` : ${ed.label}` : ''
        lines.push(`${s} --> ${t}${lbl}`)
      }
    })
  }

  lines.push('@enduml')
  return lines.join('\n')
}

export function generateMermaid(
  title: string,
  nodes: Node[],
  edges: Edge[]
): string {
  const erEntities = nodes.filter((n) => n.type === 'erEntity')
  if (erEntities.length > 0) {
    const safeName = (s: string) =>
      (s || 'Entity').replace(/[^a-zA-Z0-9_]/g, '_')
    const entityNameMap = new Map(
      erEntities.map((n) => {
        const d = n.data as unknown as UmlNodeData
        return [n.id, safeName(d.label || n.id)]
      })
    )
    const lines: string[] = [
      `---`,
      `title: ${title || 'ER Diagram'}`,
      `---`,
      `erDiagram`,
    ]

    erEntities.forEach((n) => {
      const d = n.data as unknown as UmlNodeData
      const name = entityNameMap.get(n.id) || 'Entity'
      const attrs = Array.isArray(d.attributes) ? d.attributes : []
      if (attrs.length === 0) {
        lines.push(`  ${name} { }`)
      } else {
        lines.push(`  ${name} {`)
        attrs.forEach((a) => {
          const keys = [
            a.isPrimaryKey ? 'PK' : '',
            a.isForeignKey ? 'FK' : '',
            a.isUnique && !a.isPrimaryKey ? 'UK' : '',
          ]
            .filter(Boolean)
            .join(',')
          lines.push(
            `    ${safeName(a.dataType || 'varchar')} ${safeName(a.name)}${keys ? ` ${keys}` : ''}`
          )
        })
        lines.push(`  }`)
      }
    })

    const leftCard = (c?: string) => {
      switch (c) {
        case 'zero_or_one':
          return '|o'
        case 'many':
        case 'zero_or_many':
          return '}o'
        case 'one_or_many':
          return '}|'
        case 'one':
        case 'one_only':
        default:
          return '||'
      }
    }
    const rightCard = (c?: string) => {
      switch (c) {
        case 'zero_or_one':
          return 'o|'
        case 'many':
        case 'zero_or_many':
          return 'o{'
        case 'one_or_many':
          return '|{'
        case 'one':
        case 'one_only':
        default:
          return '||'
      }
    }

    edges.forEach((e) => {
      const sName = entityNameMap.get(e.source)
      const tName = entityNameMap.get(e.target)
      if (!sName || !tName) return
      const ed = e.data as unknown as UmlEdgeData
      const link = ed?.erIdentifying ? '--' : '..'
      const lbl = (ed?.label || 'relates').replace(/"/g, "'")
      lines.push(
        `  ${sName} ${leftCard(ed?.erSourceCardinality)}${link}${rightCard(ed?.erTargetCardinality)} ${tName} : "${lbl}"`
      )
    })

    return lines.join('\n')
  }

  const classNodes = nodes.filter((n) => n.type === 'umlClass')
  if (classNodes.length > 0) {
    const safeName = (s: string) =>
      (s || 'Class').replace(/[^a-zA-Z0-9_]/g, '_')
    const classMap = new Map(
      classNodes.map((n) => {
        const d = n.data as unknown as UmlNodeData
        return [n.id, safeName(d.label || n.id)]
      })
    )
    const lines: string[] = [
      '---',
      `title: ${title || 'Class Diagram'}`,
      '---',
      'classDiagram',
    ]

    classNodes.forEach((n) => {
      const d = n.data as unknown as UmlNodeData
      const name = classMap.get(n.id) || 'Class'
      lines.push(`  class ${name} {`)
      if (d.classKind === 'interface') lines.push('    <<interface>>')
      if (d.classKind === 'abstract') lines.push('    <<abstract>>')
      if (d.classKind === 'enum') lines.push('    <<enumeration>>')
      ;(d.classAttributes || []).forEach((a) => {
        lines.push(`    ${a.visibility}${a.type} ${a.name}`)
      })
      ;(d.classMethods || []).forEach((m) => {
        const ret = m.returnType ? ` ${m.returnType}` : ''
        lines.push(`    ${m.visibility}${m.name}(${m.params})${ret}`)
      })
      lines.push('  }')
    })

    edges.forEach((e) => {
      const s = classMap.get(e.source)
      const t = classMap.get(e.target)
      if (!s || !t) return
      const ed = e.data as unknown as UmlEdgeData
      const rel = ed?.relationshipType || 'association'
      const arrow =
        rel === 'generalization'
          ? '--|>'
          : rel === 'realization'
            ? '..|>'
            : rel === 'aggregation'
              ? 'o--'
              : rel === 'composition'
                ? '*--'
                : rel === 'dependency'
                  ? '..>'
                  : '--'
      const lbl = ed?.label ? ` : ${ed.label}` : ''
      lines.push(`  ${s} ${arrow} ${t}${lbl}`)
    })

    return lines.join('\n')
  }

  const dfdNodes = nodes.filter(
    (n) =>
      n.type === 'dfdProcess' ||
      n.type === 'dfdDataStore' ||
      n.type === 'dfdExternalEntity'
  )
  if (dfdNodes.length > 0) {
    const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_]/g, '_')
    const lines: string[] = [
      '---',
      `title: ${title || 'Data Flow Diagram'}`,
      '---',
      'flowchart LR',
    ]
    dfdNodes.forEach((n) => {
      const d = n.data as unknown as UmlNodeData
      const id = safeId(n.id)
      const label = (d.label || 'Node').replace(/"/g, "'")
      if (n.type === 'dfdProcess') {
        const num = d.processNumber ? `${d.processNumber} ` : ''
        lines.push(`  ${id}(["${num}${label}"])`)
      } else if (n.type === 'dfdDataStore') {
        const storeId = d.dataStoreId ? `${d.dataStoreId} | ` : ''
        lines.push(`  ${id}[("${storeId}${label}")]`)
      } else {
        lines.push(`  ${id}["${label}"]`)
      }
    })
    edges.forEach((e) => {
      const ed = e.data as unknown as UmlEdgeData
      const lbl = ed?.label ? `|"${ed.label.replace(/"/g, "'")}"|` : ''
      lines.push(`  ${safeId(e.source)} -->${lbl} ${safeId(e.target)}`)
    })
    return lines.join('\n')
  }

  const lines: string[] = [
    `---`,
    `title: ${title || 'Use Case Diagram'}`,
    `---`,
    `flowchart LR`,
  ]

  const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_]/g, '_')

  const boundaries = nodes.filter((n) => n.type === 'boundary')
  const actors = nodes.filter((n) => n.type === 'actor')
  const useCases = nodes.filter((n) => n.type === 'useCase')
  const notes = nodes.filter((n) => n.type === 'note')

  actors.forEach((a) => {
    const d = a.data as unknown as UmlNodeData
    const prefix = d.actorType === 'system' ? '⚙️ ' : '👤 '
    lines.push(`  ${safeId(a.id)}["${prefix}${d.label || 'Actor'}"]`)
  })

  if (boundaries.length > 0) {
    const b = boundaries[0]
    const bd = b.data as unknown as UmlNodeData
    lines.push(
      `  subgraph ${safeId(b.id)}["${bd.boundaryTitle || bd.label || 'System Boundary'}"]`
    )
    useCases.forEach((u) => {
      const ud = u.data as unknown as UmlNodeData
      lines.push(`    ${safeId(u.id)}(["${ud.label || 'Use Case'}"])`)
    })
    lines.push(`  end`)
  } else {
    useCases.forEach((u) => {
      const ud = u.data as unknown as UmlNodeData
      lines.push(`  ${safeId(u.id)}(["${ud.label || 'Use Case'}"])`)
    })
  }

  notes.forEach((n) => {
    const nd = n.data as unknown as UmlNodeData
    lines.push(
      `  ${safeId(n.id)}["📝 ${(nd.description || nd.label || 'Note').replace(/"/g, "'")}"]`
    )
  })

  edges.forEach((e) => {
    const ed = e.data as unknown as UmlEdgeData
    const rel = ed?.relationshipType || 'association'
    const s = safeId(e.source)
    const t = safeId(e.target)
    if (rel === 'include') {
      lines.push(`  ${s} -. "«include»" .-> ${t}`)
    } else if (rel === 'extend') {
      const lbl = ed?.condition ? `«extend» [${ed.condition}]` : '«extend»'
      lines.push(`  ${s} -. "${lbl}" .-> ${t}`)
    } else if (rel === 'generalization') {
      lines.push(`  ${s} --|> ${t}`)
    } else {
      const lbl = ed?.label ? `|${ed.label}|` : ''
      lines.push(`  ${s} ---${lbl} ${t}`)
    }
  })

  return lines.join('\n')
}

export function downloadTextFile(
  content: string,
  fileName: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.download = fileName
  link.href = url
  link.click()
  URL.revokeObjectURL(url)
}

export function exportDiagramAsJson(
  project: DiagramProject,
  fileName = 'diagram.umly.json'
): void {
  const jsonStr = JSON.stringify(project, null, 2)
  downloadTextFile(jsonStr, fileName, 'application/json')
}

export function parseDiagramJson(jsonString: string): DiagramProject | null {
  try {
    const parsed = JSON.parse(jsonString)
    if (Array.isArray(parsed.nodes) && Array.isArray(parsed.edges)) {
      return parsed as DiagramProject
    }
    return null
  } catch (err) {
    console.error('Failed to parse diagram JSON', err)
    return null
  }
}
