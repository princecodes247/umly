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

export interface ImportedPlantUml {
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
    (t.startsWith("'") && t.endsWith("'")) ||
    (t.startsWith(':') && t.endsWith(':')) ||
    (t.startsWith('(') && t.endsWith(')'))
  ) {
    return t.slice(1, -1).trim()
  }
  return t
}

function normalizeVisibility(ch: string, fallback: ClassVisibility): {
  visibility: ClassVisibility
  rest: string
} {
  if (VISIBILITIES.has(ch as ClassVisibility)) {
    return { visibility: ch as ClassVisibility, rest: '' }
  }
  return { visibility: fallback, rest: '' }
}

function parseErCardinalitySide(token: string, isLeft: boolean): ErCardinality {
  const t = token.trim()
  if (t.includes('}o') || t.includes('o{')) return 'zero_or_many'
  if (t.includes('}|') || t.includes('|{') || t.includes('{') || t.includes('}')) {
    return 'one_or_many'
  }
  if (t.includes('|o') || t.includes('o|')) return 'zero_or_one'
  if (t.includes('||')) return 'one'
  if (t.includes('o')) return 'zero_or_one'
  if (t.includes('*')) return isLeft ? 'many' : 'many'
  return 'one'
}

/**
 * Parses PlantUML text (Class, ER, or Use Case diagrams) into Umly nodes and edges
 * and runs Dagre auto-layout so the imported diagram is immediately readable.
 */
export function parsePlantUml(
  rawText: string,
  fallbackTitle?: string
): ImportedPlantUml | null {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\/'[\s\S]*?'\//g, '') // strip block comments /' ... '/
    .split('\n')

  let title = fallbackTitle?.trim() || ''
  let hasErSyntax = false
  let hasClassSyntax = false

  interface PendingNode {
    key: string
    node: Node
    boundaryKey?: string
  }

  const nodeMap = new Map<string, PendingNode>()
  const edges: Edge[] = []
  let activeBlock:
    | {
        kind: 'class' | 'entity' | 'boundary'
        key: string
      }
    | null = null
  let boundaryCounter = 0

  const ensureNode = (
    rawKey: string,
    defaultType: 'umlClass' | 'erEntity' | 'useCase' | 'actor',
    labelOverride?: string
  ): PendingNode => {
    const key = stripQuotes(rawKey)
    const existing = nodeMap.get(key)
    if (existing) return existing

    const label = labelOverride || key
    const id = `puml-${defaultType}-${nodeMap.size + 1}`
    const data: UmlNodeData =
      defaultType === 'umlClass'
        ? {
            nodeType: 'umlClass',
            label,
            classKind: 'class',
            classAttributes: [],
            classMethods: [],
          }
        : defaultType === 'erEntity'
          ? {
              nodeType: 'erEntity',
              label,
              attributes: [],
            }
          : defaultType === 'actor'
            ? {
                nodeType: 'actor',
                label,
                actorType: 'primary',
              }
            : {
                nodeType: 'useCase',
                label,
              }

    const pending: PendingNode = {
      key,
      node: {
        id,
        type: defaultType,
        position: { x: 0, y: 0 },
        data,
      },
    }
    nodeMap.set(key, pending)
    return pending
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line || line.startsWith("'") || line.startsWith('@startuml') || line.startsWith('@enduml')) {
      continue
    }
    if (
      line.startsWith('skinparam ') ||
      line.startsWith('left to right') ||
      line.startsWith('top to bottom') ||
      line.startsWith('hide ') ||
      line.startsWith('show ')
    ) {
      continue
    }

    if (line.toLowerCase().startsWith('title ')) {
      title = stripQuotes(line.slice(6))
      continue
    }

    // Closing brace of class / entity / boundary block
    if (line === '}') {
      activeBlock = null
      continue
    }

    // Inside class or entity body
    if (activeBlock && (activeBlock.kind === 'class' || activeBlock.kind === 'entity')) {
      const target = nodeMap.get(activeBlock.key)
      if (!target) continue
      const nd = target.node.data as unknown as UmlNodeData

      if (line === '--' || line === '==' || line === '..' || line === '__') {
        continue
      }

      if (activeBlock.kind === 'entity') {
        const isPk = /<<\s*PK\s*>>/i.test(line) || line.startsWith('*')
        const isFk = /<<\s*FK\s*>>/i.test(line)
        const cleaned = line
          .replace(/<<\s*(PK|FK)\s*>>/gi, '')
          .replace(/^\*\s*/, '')
          .trim()
        if (!cleaned) continue
        const colonIdx = cleaned.indexOf(':')
        const attrName =
          colonIdx >= 0 ? cleaned.slice(0, colonIdx).trim() : cleaned
        const attrType =
          colonIdx >= 0 ? cleaned.slice(colonIdx + 1).trim() : 'varchar'
        const attrs = (nd.attributes || []) as ErAttribute[]
        attrs.push({
          id: `attr-${target.node.id}-${attrs.length + 1}`,
          name: attrName,
          dataType: attrType || 'varchar',
          isPrimaryKey: isPk,
          isForeignKey: isFk,
          isNullable: !isPk,
        })
        nd.attributes = attrs
        continue
      }

      // Class member line
      const firstChar = line[0]
      const visInfo = normalizeVisibility(firstChar, '+')
      const hasVis = VISIBILITIES.has(firstChar as ClassVisibility)
      const body = (hasVis ? line.slice(1) : line).trim()
      if (!body) continue

      const parenIdx = body.indexOf('(')
      const closeParenIdx = body.lastIndexOf(')')
      if (parenIdx > 0 && closeParenIdx > parenIdx) {
        const methodName = body.slice(0, parenIdx).trim()
        const params = body.slice(parenIdx + 1, closeParenIdx).trim()
        const afterParen = body.slice(closeParenIdx + 1).trim()
        const returnType = afterParen.startsWith(':')
          ? afterParen.slice(1).trim()
          : ''
        const methods = (nd.classMethods || []) as ClassMethod[]
        methods.push({
          id: `m-${target.node.id}-${methods.length + 1}`,
          visibility: hasVis ? visInfo.visibility : '+',
          name: methodName,
          params,
          returnType,
        })
        nd.classMethods = methods
      } else {
        const colonIdx = body.indexOf(':')
        const attrName =
          colonIdx >= 0 ? body.slice(0, colonIdx).trim() : body
        const attrType =
          colonIdx >= 0 ? body.slice(colonIdx + 1).trim() : ''
        const attrs = (nd.classAttributes || []) as ClassAttribute[]
        attrs.push({
          id: `a-${target.node.id}-${attrs.length + 1}`,
          visibility: hasVis ? visInfo.visibility : '-',
          name: attrName,
          type: attrType,
        })
        nd.classAttributes = attrs
      }
      continue
    }

    // Entity declaration: entity "User" as user { ... }
    const entityMatch = line.match(
      /^entity\s+("[^"]+"|\S+)(?:\s+as\s+(\S+))?(?:\s*<<([^>]+)>>)?\s*(\{)?$/i
    )
    if (entityMatch) {
      hasErSyntax = true
      const rawLabel = stripQuotes(entityMatch[1])
      const key = entityMatch[2] ? stripQuotes(entityMatch[2]) : rawLabel
      const pending = ensureNode(key, 'erEntity', rawLabel)
      pending.node.type = 'erEntity'
      pending.node.data = {
        nodeType: 'erEntity',
        label: rawLabel,
        attributes: (pending.node.data as UmlNodeData).attributes || [],
      }
      if (entityMatch[4]) {
        activeBlock = { kind: 'entity', key }
      }
      continue
    }

    // Class / Interface / Abstract Class / Enum declaration
    const classMatch = line.match(
      /^(abstract\s+class|class|interface|enum)\s+("[^"]+"|\S+)(?:\s+as\s+(\S+))?(?:\s*<<([^>]+)>>)?\s*(\{)?$/i
    )
    if (classMatch) {
      hasClassSyntax = true
      const kw = classMatch[1].toLowerCase()
      const classKind: ClassKind = kw.includes('interface')
        ? 'interface'
        : kw.includes('abstract')
          ? 'abstract'
          : kw.includes('enum')
            ? 'enum'
            : 'class'
      const rawLabel = stripQuotes(classMatch[2])
      const key = classMatch[3] ? stripQuotes(classMatch[3]) : rawLabel
      const pending = ensureNode(key, 'umlClass', rawLabel)
      pending.node.type = 'umlClass'
      pending.node.data = {
        nodeType: 'umlClass',
        label: rawLabel,
        classKind,
        classAttributes: (pending.node.data as UmlNodeData).classAttributes || [],
        classMethods: (pending.node.data as UmlNodeData).classMethods || [],
      }
      if (classMatch[5]) {
        activeBlock = { kind: 'class', key }
      }
      continue
    }

    // Boundary block: rectangle "System" { or package "System" {
    const boundaryMatch = line.match(
      /^(?:rectangle|package)\s+("[^"]+"|\S+)(?:\s+as\s+(\S+))?\s*\{$/i
    )
    if (boundaryMatch) {
      boundaryCounter++
      const bLabel = stripQuotes(boundaryMatch[1])
      const key = boundaryMatch[2]
        ? stripQuotes(boundaryMatch[2])
        : `boundary-${boundaryCounter}`
      nodeMap.set(key, {
        key,
        node: {
          id: `puml-boundary-${boundaryCounter}`,
          type: 'boundary',
          position: { x: 0, y: 0 },
          zIndex: -10,
          data: {
            nodeType: 'boundary',
            label: bLabel,
            boundaryTitle: bLabel,
            width: 460,
            height: 360,
          },
        },
      })
      activeBlock = { kind: 'boundary', key }
      continue
    }

    // Actor declaration: actor "Customer" as cust <<system>> or :Customer: as cust
    const actorMatch = line.match(
      /^(?:actor\s+("[^"]+"|:[^:]+:|\S+)|(:[^:]+:))(?:\s+as\s+(\S+))?(?:\s*<<([^>]+)>>)?$/i
    )
    if (actorMatch) {
      const rawLabel = stripQuotes(actorMatch[1] || actorMatch[2])
      const key = actorMatch[3] ? stripQuotes(actorMatch[3]) : rawLabel
      const st = actorMatch[4]?.trim().toLowerCase()
      const actorType =
        st === 'system' ? 'system' : st === 'secondary' ? 'secondary' : 'primary'
      const pending = ensureNode(key, 'actor', rawLabel)
      pending.node.type = 'actor'
      pending.node.data = {
        nodeType: 'actor',
        label: rawLabel,
        actorType,
        ...(actorMatch[4] ? { stereotype: actorMatch[4].trim() } : {}),
      }
      continue
    }

    // UseCase declaration: usecase "Login" as uc1 or (Login) as uc1
    const ucMatch = line.match(
      /^(?:usecase\s+("[^"]+"|\([^)]+\)|\S+)|(\([^)]+\)))(?:\s+as\s+(\S+))?(?:\s*<<([^>]+)>>)?$/i
    )
    if (ucMatch) {
      const rawLabel = stripQuotes(ucMatch[1] || ucMatch[2])
      const key = ucMatch[3] ? stripQuotes(ucMatch[3]) : rawLabel
      const pending = ensureNode(key, 'useCase', rawLabel)
      pending.node.type = 'useCase'
      pending.node.data = {
        nodeType: 'useCase',
        label: rawLabel,
        ...(ucMatch[4] ? { stereotype: ucMatch[4].trim() } : {}),
      }
      if (activeBlock?.kind === 'boundary') {
        const bNode = nodeMap.get(activeBlock.key)
        if (bNode) {
          pending.boundaryKey = activeBlock.key
        }
      }
      continue
    }

    // Note declaration: note "text" as n1
    const noteMatch = line.match(/^note\s+"([^"]+)"\s+as\s+(\S+)$/i)
    if (noteMatch) {
      const key = stripQuotes(noteMatch[2])
      nodeMap.set(key, {
        key,
        node: {
          id: `puml-note-${nodeMap.size + 1}`,
          type: 'note',
          position: { x: 0, y: 0 },
          data: {
            nodeType: 'note',
            label: noteMatch[1],
            noteText: noteMatch[1],
          },
        },
      })
      continue
    }

    // Relationship / Arrow line:
    // e.g. A "1" --> "0..*" B : label  OR  A ||--o{ B : places  OR  cust --> (Login)
    const relMatch = line.match(
      /^("[^"]+"|:[^:]+:|\([^)]+\)|[^\s"':()]+)(?:\s+"([^"]*)")?\s+([<|o}*0|.{}\-\>]+)\s+(?:"([^"]*)"\s+)?("[^"]+"|:[^:]+:|\([^)]+\)|[^\s"':()]+)(?:\s*:\s*(.+))?$/
    )
    if (relMatch) {
      const rawLeft = relMatch[1]
      const leftMult = relMatch[2]?.trim()
      const arrow = relMatch[3].trim()
      const rightMult = relMatch[4]?.trim()
      const rawRight = relMatch[5]
      const rawLabel = relMatch[6]?.trim() || ''

      // Skip invalid short tokens like '--' alone
      if (!/[->.<o|*{}]/.test(arrow) || arrow.length < 2) continue

      const isErArrow = /[{}]/.test(arrow) || arrow.includes('||')
      if (isErArrow) hasErSyntax = true

      const inferDefaultNodeType = (tok: string) => {
        if (tok.startsWith(':')) return 'actor' as const
        if (tok.startsWith('(')) return 'useCase' as const
        if (hasErSyntax) return 'erEntity' as const
        if (hasClassSyntax) return 'umlClass' as const
        return 'useCase' as const
      }

      const leftNode = ensureNode(rawLeft, inferDefaultNodeType(rawLeft))
      const rightNode = ensureNode(rawRight, inferDefaultNodeType(rawRight))

      let sourceId = leftNode.node.id
      let targetId = rightNode.node.id
      let sourceMultiplicity = leftMult
      let targetMultiplicity = rightMult
      let relationshipType: UmlRelationshipType = 'association'
      let edgeLabel = rawLabel
      let erSourceCard: ErCardinality | undefined
      let erTargetCard: ErCardinality | undefined

      if (isErArrow) {
        hasErSyntax = true
        relationshipType = 'er'
        const parts = arrow.split(/--|\.\./)
        erSourceCard = parseErCardinalitySide(parts[0] || arrow, true)
        erTargetCard = parseErCardinalitySide(
          parts[parts.length - 1] || arrow,
          false
        )
      } else if (arrow.includes('<|--')) {
        hasClassSyntax = true
        relationshipType = 'generalization'
        sourceId = rightNode.node.id
        targetId = leftNode.node.id
      } else if (arrow.includes('--|>')) {
        relationshipType = 'generalization'
      } else if (arrow.includes('<|..')) {
        hasClassSyntax = true
        relationshipType = 'realization'
        sourceId = rightNode.node.id
        targetId = leftNode.node.id
      } else if (arrow.includes('..|>')) {
        hasClassSyntax = true
        relationshipType = 'realization'
      } else if (arrow.includes('*--')) {
        hasClassSyntax = true
        relationshipType = 'composition'
      } else if (arrow.includes('--*')) {
        hasClassSyntax = true
        relationshipType = 'composition'
        sourceId = rightNode.node.id
        targetId = leftNode.node.id
      } else if (arrow.includes('o--')) {
        hasClassSyntax = true
        relationshipType = 'aggregation'
      } else if (arrow.includes('--o')) {
        hasClassSyntax = true
        relationshipType = 'aggregation'
        sourceId = rightNode.node.id
        targetId = leftNode.node.id
      } else if (arrow.includes('<..')) {
        sourceId = rightNode.node.id
        targetId = leftNode.node.id
        relationshipType = 'dependency'
      } else if (arrow.includes('..>') || arrow.includes('.>')) {
        if (/<<\s*include\s*>>/i.test(rawLabel)) {
          relationshipType = 'include'
          edgeLabel = rawLabel.replace(/<<\s*include\s*>>/i, '').trim()
        } else if (/<<\s*extend\s*>>/i.test(rawLabel)) {
          relationshipType = 'extend'
          edgeLabel = rawLabel.replace(/<<\s*extend\s*>>/i, '').trim()
        } else {
          relationshipType = 'dependency'
        }
      } else if (arrow.startsWith('<--') || arrow.startsWith('<-')) {
        sourceId = rightNode.node.id
        targetId = leftNode.node.id
        sourceMultiplicity = rightMult
        targetMultiplicity = leftMult
      }

      const edgeData: UmlEdgeData = {
        relationshipType,
        ...(edgeLabel ? { label: edgeLabel } : {}),
        ...(sourceMultiplicity ? { sourceMultiplicity } : {}),
        ...(targetMultiplicity ? { targetMultiplicity } : {}),
        ...(erSourceCard ? { erSourceCardinality: erSourceCard } : {}),
        ...(erTargetCard ? { erTargetCardinality: erTargetCard } : {}),
      }

      edges.push({
        id: `puml-edge-${edges.length + 1}`,
        source: sourceId,
        target: targetId,
        type: 'umlEdge',
        data: edgeData,
      })
    }
  }

  const allNodes = Array.from(nodeMap.values()).map((p) => p.node)
  if (allNodes.length === 0) return null

  const diagramType: DiagramType = hasErSyntax
    ? 'er'
    : hasClassSyntax || allNodes.some((n) => n.type === 'umlClass')
      ? 'class'
      : 'use_case'

  const laidOutNodes = computeTidyLayout(allNodes, edges)
  const laidOutEdges = computeTidyEdges(laidOutNodes, edges)

  return {
    title:
      title ||
      (diagramType === 'er'
        ? 'Imported ER Diagram'
        : diagramType === 'class'
          ? 'Imported Class Diagram'
          : 'Imported Use Case Diagram'),
    diagramType,
    nodes: laidOutNodes,
    edges: laidOutEdges,
  }
}
