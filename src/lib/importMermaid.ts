import type { Node, Edge } from '@xyflow/react'
import type {
  ClassAttribute,
  ClassKind,
  ClassMethod,
  ClassVisibility,
  ErAttribute,
  ErCardinality,
  UmlEdgeData,
  UmlNodeData,
  UmlRelationshipType,
} from '../types/game'
import type { DiagramType } from './diagramStorage'
import { computeTidyLayout, computeTidyEdges } from './tidyLayout'

export interface ImportedMermaid {
  title: string
  diagramType: DiagramType
  nodes: Node[]
  edges: Edge[]
}

const VISIBILITIES = new Set<ClassVisibility>(['+', '-', '#', '~'])

function stripQuotes(s: string): string {
  const t = s.trim()
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    return t.slice(1, -1).trim()
  }
  return t
}

function cleanMermaidLabel(s: string): string {
  return stripQuotes(s)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseErSide(token: string): ErCardinality {
  const t = token.trim()
  if (t.includes('}o') || t.includes('o{')) return 'zero_or_many'
  if (t.includes('}|') || t.includes('|{') || t.includes('{') || t.includes('}')) {
    return 'one_or_many'
  }
  if (t.includes('|o') || t.includes('o|')) return 'zero_or_one'
  if (t.includes('||')) return 'one'
  return 'one'
}

interface ParsedFlowNodeToken {
  id: string
  kind?: 'dfdProcess' | 'dfdDataStore' | 'dfdExternalEntity'
  label?: string
  processNumber?: string
  physicalImpl?: string
  dataStoreId?: string
}

function parseProcessInner(inner: string): {
  processNumber?: string
  label: string
  physicalImpl?: string
} {
  // Support Physical DFD separator like "1 Set Up Event ----- Web App"
  const parts = inner.split(/\s*-{3,}\s*/)
  const mainPart = parts[0]?.trim() || inner
  const physicalImpl =
    parts.length > 1 ? parts.slice(1).join(' - ').trim() || undefined : undefined
  const numMatch = mainPart.match(/^(\d+(?:\.\d+)*)\s+(.+)$/)
  return {
    processNumber: numMatch ? numMatch[1] : undefined,
    label: numMatch ? numMatch[2].trim() : mainPart,
    physicalImpl,
  }
}

function parseFlowchartNodeToken(raw: string): ParsedFlowNodeToken | null {
  const s = raw.trim()
  if (!s) return null

  // Data Store: id[(label)] or id[("label")]
  let m = s.match(/^([a-zA-Z0-9_-]+)\s*\[\(([\s\S]+)\)\]$/)
  if (m) {
    const inner = cleanMermaidLabel(m[2])
    const idMatch = inner.match(/^(D\d+)\s*(?:\||:|-|\s)\s*(.+)$/i)
    return {
      id: m[1],
      kind: 'dfdDataStore',
      dataStoreId: idMatch ? idMatch[1].toUpperCase() : undefined,
      label: idMatch ? idMatch[2].trim() : inner,
    }
  }

  // Stadium: id([label])
  // Numbered stadium (e.g. "1.0 Validate Order") -> dfdProcess;
  // Unnumbered stadium/oval (e.g. "Attendee") -> dfdExternalEntity.
  m = s.match(/^([a-zA-Z0-9_-]+)\s*\(\[([\s\S]+)\]\)$/)
  if (m) {
    const inner = cleanMermaidLabel(m[2])
    const parsed = parseProcessInner(inner)
    if (parsed.processNumber) {
      return {
        id: m[1],
        kind: 'dfdProcess',
        processNumber: parsed.processNumber,
        label: parsed.label,
        physicalImpl: parsed.physicalImpl,
      }
    }
    return {
      id: m[1],
      kind: 'dfdExternalEntity',
      label: inner,
    }
  }

  // Process (circle): id((label)) or id(((label)))
  m = s.match(/^([a-zA-Z0-9_-]+)\s*\(\(\(?([\s\S]+?)\)\)?\)$/)
  if (m) {
    const inner = cleanMermaidLabel(m[2])
    const parsed = parseProcessInner(inner)
    return {
      id: m[1],
      kind: 'dfdProcess',
      processNumber: parsed.processNumber,
      label: parsed.label,
      physicalImpl: parsed.physicalImpl,
    }
  }

  // Process (rounded): id(label)
  m = s.match(/^([a-zA-Z0-9_-]+)\s*\(([\s\S]+)\)$/)
  if (m) {
    const inner = cleanMermaidLabel(m[2])
    const parsed = parseProcessInner(inner)
    return {
      id: m[1],
      kind: 'dfdProcess',
      processNumber: parsed.processNumber,
      label: parsed.label,
      physicalImpl: parsed.physicalImpl,
    }
  }

  // External Entity (rectangle / double-bracket): id[label] or id[[label]]
  m = s.match(/^([a-zA-Z0-9_-]+)\s*\[\[?([\s\S]+?)\]?\]$/)
  if (m) {
    const inner = cleanMermaidLabel(m[2])
    return {
      id: m[1],
      kind: 'dfdExternalEntity',
      label: inner,
    }
  }

  // Plain ID reference
  m = s.match(/^([a-zA-Z0-9_-]+)$/)
  if (m) {
    return { id: m[1] }
  }

  return null
}

/**
 * Parses Mermaid text (`flowchart`/`graph` for DFD, `erDiagram`, `classDiagram`)
 * into Umly nodes and edges and runs Dagre auto-layout.
 */
export function parseMermaid(
  rawText: string,
  fallbackTitle?: string
): ImportedMermaid | null {
  let text = rawText.replace(/\r\n/g, '\n').trim()
  if (!text) return null

  let title = fallbackTitle?.trim() || ''

  // Extract YAML frontmatter if present
  const fmMatch = text.match(/^---\s*\n([\s\S]*?)\n---\s*\n/)
  if (fmMatch) {
    const titleLine = fmMatch[1]
      .split('\n')
      .find((l) => l.trim().toLowerCase().startsWith('title:'))
    if (titleLine) {
      title = stripQuotes(titleLine.slice(titleLine.indexOf(':') + 1))
    }
    text = text.slice(fmMatch[0].length)
  }

  const lines = text
    .split('\n')
    .map((l) => l.replace(/%%.*$/, '').trim())
    .filter(Boolean)

  if (lines.length === 0) return null

  const headerLine = lines[0].toLowerCase()
  const mode: 'er' | 'class' | 'dfd' | null = headerLine.startsWith('erdiagram')
    ? 'er'
    : headerLine.startsWith('classdiagram')
      ? 'class'
      : headerLine.startsWith('flowchart') || headerLine.startsWith('graph')
        ? 'dfd'
        : null

  if (!mode) return null

  const nodeMap = new Map<string, Node>()
  const edges: Edge[] = []

  if (mode === 'er') {
    let activeEntity: string | null = null

    const ensureEntity = (name: string): Node => {
      const clean = stripQuotes(name)
      const existing = nodeMap.get(clean)
      if (existing) return existing
      const node: Node = {
        id: `mmd-er-${nodeMap.size + 1}`,
        type: 'erEntity',
        position: { x: 0, y: 0 },
        data: {
          nodeType: 'erEntity',
          label: clean,
          attributes: [],
        } satisfies UmlNodeData,
      }
      nodeMap.set(clean, node)
      return node
    }

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i]
      if (line === '}') {
        activeEntity = null
        continue
      }
      if (activeEntity) {
        const node = nodeMap.get(activeEntity)
        if (!node) continue
        const nd = node.data as unknown as UmlNodeData
        const attrs = (nd.attributes || []) as ErAttribute[]
        const parts = line.split(/\s+/)
        if (parts.length >= 2) {
          const dataType = parts[0]
          const attrName = parts[1]
          const keyToken = parts.slice(2).join(' ').toUpperCase()
          attrs.push({
            id: `attr-${node.id}-${attrs.length + 1}`,
            name: attrName,
            dataType,
            isPrimaryKey: keyToken.includes('PK'),
            isForeignKey: keyToken.includes('FK'),
            isUnique: keyToken.includes('UK'),
            isNullable: !keyToken.includes('PK'),
          })
          nd.attributes = attrs
        }
        continue
      }

      const emptyBlock = line.match(/^([a-zA-Z0-9_"'-]+)\s*\{\s*\}$/)
      if (emptyBlock) {
        ensureEntity(emptyBlock[1])
        continue
      }

      const openBlock = line.match(/^([a-zA-Z0-9_"'-]+)\s*\{$/)
      if (openBlock) {
        const key = stripQuotes(openBlock[1])
        ensureEntity(key)
        activeEntity = key
        continue
      }

      const relMatch = line.match(
        /^([a-zA-Z0-9_"'-]+)\s+([|o}{]+(?:--|\.\.)[|o}{]+)\s+([a-zA-Z0-9_"'-]+)(?:\s*:\s*(.+))?$/
      )
      if (relMatch) {
        const sNode = ensureEntity(relMatch[1])
        const tNode = ensureEntity(relMatch[3])
        const arrow = relMatch[2]
        const [leftCard, rightCard] = arrow.split(/--|\.\./)
        const label = relMatch[4] ? stripQuotes(relMatch[4]) : ''
        edges.push({
          id: `mmd-edge-${edges.length + 1}`,
          source: sNode.id,
          target: tNode.id,
          type: 'umlEdge',
          data: {
            relationshipType: 'er',
            erSourceCardinality: parseErSide(leftCard || arrow),
            erTargetCardinality: parseErSide(rightCard || arrow),
            ...(label ? { label } : {}),
          } satisfies UmlEdgeData,
        })
      }
    }
  } else if (mode === 'class') {
    let activeClass: string | null = null

    const ensureClass = (name: string): Node => {
      const clean = stripQuotes(name)
      const existing = nodeMap.get(clean)
      if (existing) return existing
      const node: Node = {
        id: `mmd-class-${nodeMap.size + 1}`,
        type: 'umlClass',
        position: { x: 0, y: 0 },
        data: {
          nodeType: 'umlClass',
          label: clean,
          classKind: 'class',
          classAttributes: [],
          classMethods: [],
        } satisfies UmlNodeData,
      }
      nodeMap.set(clean, node)
      return node
    }

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i]
      if (line === '}') {
        activeClass = null
        continue
      }
      if (activeClass) {
        const node = nodeMap.get(activeClass)
        if (!node) continue
        const nd = node.data as unknown as UmlNodeData
        const stMatch = line.match(/^<<\s*(interface|abstract|enumeration|enum)\s*>>$/i)
        if (stMatch) {
          const k = stMatch[1].toLowerCase()
          nd.classKind = (
            k === 'enumeration' ? 'enum' : k
          ) as ClassKind
          continue
        }
        const firstChar = line[0]
        const hasVis = VISIBILITIES.has(firstChar as ClassVisibility)
        const vis = (hasVis ? firstChar : '+') as ClassVisibility
        const body = (hasVis ? line.slice(1) : line).trim()
        if (!body) continue

        const parenIdx = body.indexOf('(')
        const closeParenIdx = body.lastIndexOf(')')
        if (parenIdx > 0 && closeParenIdx > parenIdx) {
          const methods = (nd.classMethods || []) as ClassMethod[]
          methods.push({
            id: `m-${node.id}-${methods.length + 1}`,
            visibility: vis,
            name: body.slice(0, parenIdx).trim(),
            params: body.slice(parenIdx + 1, closeParenIdx).trim(),
            returnType: body.slice(closeParenIdx + 1).replace(/^:\s*/, '').trim(),
          })
          nd.classMethods = methods
        } else {
          const attrs = (nd.classAttributes || []) as ClassAttribute[]
          const parts = body.split(/\s+/)
          const name = parts.length >= 2 ? parts[parts.length - 1] : body
          const type = parts.length >= 2 ? parts.slice(0, -1).join(' ') : ''
          attrs.push({
            id: `a-${node.id}-${attrs.length + 1}`,
            visibility: hasVis ? vis : '-',
            name,
            type,
          })
          nd.classAttributes = attrs
        }
        continue
      }

      const classOpen = line.match(/^class\s+([a-zA-Z0-9_"'-]+)(?:\s*\{)?$/i)
      if (classOpen) {
        const key = stripQuotes(classOpen[1])
        ensureClass(key)
        if (line.endsWith('{')) activeClass = key
        continue
      }

      const relMatch = line.match(
        /^([a-zA-Z0-9_"'-]+)(?:\s+"([^"]*)")?\s+([<|o}*.\-\>]+)\s+(?:"([^"]*)"\s+)?([a-zA-Z0-9_"'-]+)(?:\s*:\s*(.+))?$/
      )
      if (relMatch) {
        const left = ensureClass(relMatch[1])
        const right = ensureClass(relMatch[5])
        const arrow = relMatch[3]
        let source = left.id
        let target = right.id
        let relationshipType: UmlRelationshipType = 'association'

        if (arrow.includes('<|--')) {
          relationshipType = 'generalization'
          source = right.id
          target = left.id
        } else if (arrow.includes('--|>')) {
          relationshipType = 'generalization'
        } else if (arrow.includes('<|..')) {
          relationshipType = 'realization'
          source = right.id
          target = left.id
        } else if (arrow.includes('..|>')) {
          relationshipType = 'realization'
        } else if (arrow.includes('*--')) {
          relationshipType = 'composition'
        } else if (arrow.includes('--*')) {
          relationshipType = 'composition'
          source = right.id
          target = left.id
        } else if (arrow.includes('o--')) {
          relationshipType = 'aggregation'
        } else if (arrow.includes('--o')) {
          relationshipType = 'aggregation'
          source = right.id
          target = left.id
        } else if (arrow.includes('<..')) {
          relationshipType = 'dependency'
          source = right.id
          target = left.id
        } else if (arrow.includes('..>')) {
          relationshipType = 'dependency'
        } else if (arrow.startsWith('<-')) {
          source = right.id
          target = left.id
        }

        const label = relMatch[6] ? stripQuotes(relMatch[6]) : ''
        edges.push({
          id: `mmd-edge-${edges.length + 1}`,
          source,
          target,
          type: 'umlEdge',
          data: {
            relationshipType,
            ...(label ? { label } : {}),
            ...(relMatch[2] ? { sourceMultiplicity: relMatch[2] } : {}),
            ...(relMatch[4] ? { targetMultiplicity: relMatch[4] } : {}),
          } satisfies UmlEdgeData,
        })
      }
    }
  } else {
    // Flowchart -> DFD
    let procCount = 0
    let storeCount = 0

    const upsertFlowNode = (tok: ParsedFlowNodeToken): Node => {
      const existing = nodeMap.get(tok.id)
      if (existing) {
        if (tok.kind) {
          existing.type = tok.kind
          const d = existing.data as unknown as UmlNodeData
          d.nodeType = tok.kind
          if (tok.label) d.label = tok.label
          if (tok.processNumber) d.processNumber = tok.processNumber
          if (tok.physicalImpl) d.physicalImpl = tok.physicalImpl
          if (tok.dataStoreId) d.dataStoreId = tok.dataStoreId
        }
        return existing
      }

      const kind = tok.kind || 'dfdProcess'
      const data: UmlNodeData =
        kind === 'dfdProcess'
          ? {
              nodeType: 'dfdProcess',
              label: tok.label || tok.id,
              processNumber: tok.processNumber || `${++procCount}.0`,
              ...(tok.physicalImpl ? { physicalImpl: tok.physicalImpl } : {}),
            }
          : kind === 'dfdDataStore'
            ? {
                nodeType: 'dfdDataStore',
                label: tok.label || tok.id,
                dataStoreId: tok.dataStoreId || `D${++storeCount}`,
              }
            : {
                nodeType: 'dfdExternalEntity',
                label: tok.label || tok.id,
              }

      const node: Node = {
        id: `mmd-dfd-${tok.id}`,
        type: kind,
        position: { x: 0, y: 0 },
        data,
      }
      nodeMap.set(tok.id, node)
      return node
    }

    const edgeOpRe =
      /\s+(--+>|-\.+->|==+>|---)\s*(?:\|([^|]+)\|)?\s*|\s+--\s+([^-]+?)\s+--+>\s+/

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i]
      if (
        line.startsWith('subgraph ') ||
        line === 'end' ||
        line.startsWith('direction ') ||
        line.startsWith('style ') ||
        line.startsWith('classDef ') ||
        line.startsWith('class ')
      ) {
        continue
      }

      const edgeMatch = line.match(edgeOpRe)
      if (edgeMatch && edgeMatch.index !== undefined) {
        const leftPart = line.slice(0, edgeMatch.index).trim()
        const rightPart = line.slice(edgeMatch.index + edgeMatch[0].length).trim()
        const rawLabel = edgeMatch[2] || edgeMatch[3] || ''
        const label = cleanMermaidLabel(rawLabel)

        const leftTok = parseFlowchartNodeToken(leftPart)
        const rightTok = parseFlowchartNodeToken(rightPart)
        if (leftTok && rightTok) {
          const sNode = upsertFlowNode(leftTok)
          const tNode = upsertFlowNode(rightTok)
          edges.push({
            id: `mmd-edge-${edges.length + 1}`,
            source: sNode.id,
            target: tNode.id,
            type: 'umlEdge',
            data: {
              relationshipType: 'data_flow',
              ...(label ? { label } : {}),
            } satisfies UmlEdgeData,
          })
          continue
        }
      }

      const standalone = parseFlowchartNodeToken(line)
      if (standalone && standalone.kind) {
        upsertFlowNode(standalone)
      }
    }
  }

  const allNodes = Array.from(nodeMap.values())
  if (allNodes.length === 0) return null

  const diagramType: DiagramType =
    mode === 'er' ? 'er' : mode === 'class' ? 'class' : 'dfd'

  const laidOutNodes = computeTidyLayout(allNodes, edges)
  const laidOutEdges = computeTidyEdges(laidOutNodes, edges)

  return {
    title:
      title ||
      (diagramType === 'er'
        ? 'Imported ER Diagram'
        : diagramType === 'class'
          ? 'Imported Class Diagram'
          : 'Imported Data Flow Diagram'),
    diagramType,
    nodes: laidOutNodes,
    edges: laidOutEdges,
  }
}

