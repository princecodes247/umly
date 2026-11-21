import type { Node } from '@xyflow/react'
import type { DiagramType } from '../../lib/diagramStorage'
import type { UmlNodeData } from '../../types/game'
import type { StudioElementKind } from './StudioBottomDock'

export function getDefaultNodeBox(type: StudioElementKind): { w: number; h: number } {
  const w =
    type === 'boundary'
      ? 440
      : type === 'erEntity' || type === 'umlClass'
        ? 230
        : type === 'dfdDataStore'
          ? 184
          : type === 'dfdProcess'
            ? 160
            : type === 'dfdExternalEntity' || type === 'useCase'
              ? 148
              : type === 'actor'
                ? 88
                : 150
  const h =
    type === 'boundary'
      ? 380
      : type === 'erEntity'
        ? 140
        : type === 'umlClass'
          ? 160
          : type === 'dfdProcess'
            ? 84
            : type === 'dfdExternalEntity'
              ? 68
              : type === 'dfdDataStore'
                ? 54
                : type === 'useCase'
                  ? 64
                  : type === 'actor'
                    ? 108
                    : 76
  return { w, h }
}

export function buildInitialNodeData(
  type: StudioElementKind,
  diagramType: DiagramType,
  existingNodes: Node[],
  options?: {
    actorType?: 'primary' | 'secondary' | 'system'
    autoFocusEdit?: boolean
    label?: string
  }
): UmlNodeData {
  const autoFocusEdit = options?.label ? false : (options?.autoFocusEdit ?? true)
  const now = Date.now()
  let initialData: UmlNodeData

  switch (type) {
    case 'actor':
      initialData = {
        nodeType: 'actor',
        label:
          options?.actorType === 'secondary'
            ? 'External Service'
            : options?.actorType === 'system'
              ? 'System Actor'
              : 'Actor',
        actorType: options?.actorType || 'primary',
        autoFocusEdit,
      }
      break
    case 'useCase':
      initialData = {
        nodeType: 'useCase',
        label: 'New Use Case',
        autoFocusEdit,
      }
      break
    case 'erEntity':
      initialData = {
        nodeType: 'erEntity',
        label: 'NewEntity',
        width: 230,
        attributes: [
          { id: `attr-${now}-1`, name: 'id', dataType: 'uuid', isPrimaryKey: true },
          { id: `attr-${now}-2`, name: 'name', dataType: 'varchar' },
          { id: `attr-${now}-3`, name: 'created_at', dataType: 'timestamp' },
        ],
        autoFocusEdit,
      }
      break
    case 'umlClass':
      initialData = {
        nodeType: 'umlClass',
        label: 'NewClass',
        width: 230,
        classKind: 'class',
        classAttributes: [
          { id: `ca-${now}-1`, visibility: '-', name: 'id', type: 'string' },
        ],
        classMethods: [
          {
            id: `cm-${now}-1`,
            visibility: '+',
            name: 'execute',
            params: '',
            returnType: 'void',
          },
        ],
        autoFocusEdit,
      }
      break
    case 'dfdProcess': {
      const procCount =
        existingNodes.filter((n) => n.type === 'dfdProcess').length + 1
      initialData = {
        nodeType: 'dfdProcess',
        label: 'Process',
        processNumber: `${procCount}.0`,
        autoFocusEdit,
      }
      break
    }
    case 'dfdDataStore': {
      const storeCount =
        existingNodes.filter((n) => n.type === 'dfdDataStore').length + 1
      initialData = {
        nodeType: 'dfdDataStore',
        label: 'Data Store',
        dataStoreId: `D${storeCount}`,
        autoFocusEdit,
      }
      break
    }
    case 'dfdExternalEntity':
      initialData = {
        nodeType: 'dfdExternalEntity',
        label: 'External Entity',
        autoFocusEdit,
      }
      break
    case 'boundary': {
      const title =
        diagramType === 'er'
          ? 'Schema Group'
          : diagramType === 'class'
            ? 'Package'
            : 'System Boundary'
      initialData = {
        nodeType: 'boundary',
        boundaryTitle: title,
        label: title,
        width: 440,
        height: 380,
        autoFocusEdit,
      }
      break
    }
    case 'note':
      initialData = {
        nodeType: 'note',
        label: 'Note',
        description: 'Note / Constraint',
        autoFocusEdit,
      }
      break
  }

  if (options?.label) {
    initialData.label = options.label
  }

  return initialData
}

