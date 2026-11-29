import React from 'react'
import {
  CircleDot,
  User,
  StickyNote,
  Table2,
  Boxes,
  Cpu,
  HardDrive,
  SquareUser,
} from 'lucide-react'
import type { UmlRelationshipType } from '../../types/game'
import {
  CanvasContextMenu,
  ContextMenuItem,
  ContextMenuHeader,
  ContextMenuDivider,
} from './CanvasContextMenu'

export type DropCreateTargetType =
  | 'useCase'
  | 'actor'
  | 'note'
  | 'erEntity'
  | 'umlClass'
  | 'dfdProcess'
  | 'dfdDataStore'
  | 'dfdExternalEntity'

export interface DropCreateMenuData {
  sourceNodeId: string
  sourceNodeType: string
  clientX: number
  clientY: number
  flowX: number
  flowY: number
}

interface DropTargetOption {
  key: string
  targetType: DropCreateTargetType
  rel: UmlRelationshipType
  label: string
  hint: string
  icon: React.ReactNode
}

function getDropTargetOptions(sourceNodeType: string): DropTargetOption[] {
  if (sourceNodeType === 'erEntity') {
    return [
      {
        key: 'er-entity',
        targetType: 'erEntity',
        rel: 'er',
        label: 'Entity',
        hint: '1 : N',
        icon: <Table2 className="w-4 h-4 text-[#2383e2]" />,
      },
    ]
  }

  if (sourceNodeType === 'umlClass') {
    return [
      {
        key: 'uml-assoc',
        targetType: 'umlClass',
        rel: 'association',
        label: 'Class (Association)',
        hint: '──',
        icon: <Boxes className="w-4 h-4 text-[#2383e2]" />,
      },
      {
        key: 'uml-gen',
        targetType: 'umlClass',
        rel: 'generalization',
        label: 'Class (Inherits)',
        hint: '──▷',
        icon: <Boxes className="w-4 h-4 text-[#2383e2]" />,
      },
      {
        key: 'uml-real',
        targetType: 'umlClass',
        rel: 'realization',
        label: 'Interface (Impl)',
        hint: '- -▷',
        icon: <Boxes className="w-4 h-4 text-[#2383e2]" />,
      },
      {
        key: 'uml-agg',
        targetType: 'umlClass',
        rel: 'aggregation',
        label: 'Class (Aggregation)',
        hint: '◇──',
        icon: <Boxes className="w-4 h-4 text-[#2383e2]" />,
      },
      {
        key: 'uml-comp',
        targetType: 'umlClass',
        rel: 'composition',
        label: 'Class (Composition)',
        hint: '◆──',
        icon: <Boxes className="w-4 h-4 text-[#2383e2]" />,
      },
      {
        key: 'uml-dep',
        targetType: 'umlClass',
        rel: 'dependency',
        label: 'Class (Dependency)',
        hint: '- - >',
        icon: <Boxes className="w-4 h-4 text-[#2383e2]" />,
      },
    ]
  }

  if (
    sourceNodeType === 'dfdProcess' ||
    sourceNodeType === 'dfdDataStore' ||
    sourceNodeType === 'dfdExternalEntity'
  ) {
    return [
      {
        key: 'dfd-process',
        targetType: 'dfdProcess',
        rel: 'data_flow',
        label: 'Process',
        hint: 'flow',
        icon: <Cpu className="w-4 h-4 text-[#2383e2]" />,
      },
      ...(sourceNodeType === 'dfdProcess'
        ? [
            {
              key: 'dfd-store',
              targetType: 'dfdDataStore' as const,
              rel: 'data_flow' as const,
              label: 'Data Store',
              hint: 'flow',
              icon: <HardDrive className="w-4 h-4 text-[#448361]" />,
            },
            {
              key: 'dfd-ext',
              targetType: 'dfdExternalEntity' as const,
              rel: 'data_flow' as const,
              label: 'External Entity',
              hint: 'flow',
              icon: <SquareUser className="w-4 h-4 text-[#9065b0]" />,
            },
          ]
        : []),
    ]
  }

  if (sourceNodeType === 'actor') {
    return [
      {
        key: 'uc-usecase',
        targetType: 'useCase',
        rel: 'association',
        label: 'Use Case',
        hint: 'Association',
        icon: <CircleDot className="w-4 h-4 text-[#2383e2]" />,
      },
      {
        key: 'uc-parent-actor',
        targetType: 'actor',
        rel: 'generalization',
        label: 'Parent Actor',
        hint: 'Inherit —▷',
        icon: <User className="w-4 h-4 text-[#9065b0]" />,
      },
    ]
  }

  return [
    {
      key: 'uc-include',
      targetType: 'useCase',
      rel: 'include',
      label: 'Use Case',
      hint: '«include»',
      icon: <CircleDot className="w-4 h-4 text-[#2383e2]" />,
    },
    {
      key: 'uc-extend',
      targetType: 'useCase',
      rel: 'extend',
      label: 'Use Case',
      hint: '«extend»',
      icon: <CircleDot className="w-4 h-4 text-[#cb912f]" />,
    },
    {
      key: 'uc-actor',
      targetType: 'actor',
      rel: 'association',
      label: 'Actor',
      hint: 'Association',
      icon: <User className="w-4 h-4 text-[var(--text-secondary)]" />,
    },
  ]
}

interface DropCreateMenuProps {
  menu: DropCreateMenuData
  onSelect: (
    sourceNodeId: string,
    targetType: DropCreateTargetType,
    rel: UmlRelationshipType,
    position: { x: number; y: number }
  ) => void
  onClose: () => void
}

export function DropCreateMenu({ menu, onSelect, onClose }: DropCreateMenuProps) {
  const targetOptions = getDropTargetOptions(menu.sourceNodeType)
  const position = { x: menu.flowX, y: menu.flowY }

  return (
    <CanvasContextMenu
      x={menu.clientX}
      y={menu.clientY}
      estimatedHeight={targetOptions.length * 36 + 80}
    >
      <ContextMenuHeader label="Connect to new" />
      {targetOptions.map((opt) => (
        <ContextMenuItem
          key={opt.key}
          label={opt.label}
          icon={opt.icon}
          shortcut={opt.hint}
          onClick={() => {
            onSelect(menu.sourceNodeId, opt.targetType, opt.rel, position)
            onClose()
          }}
        />
      ))}
      <ContextMenuDivider />
      <ContextMenuItem
        label="Note"
        icon={<StickyNote className="w-4 h-4 text-[#cb912f]" />}
        shortcut="Link"
        onClick={() => {
          onSelect(menu.sourceNodeId, 'note', 'association', position)
          onClose()
        }}
      />
    </CanvasContextMenu>
  )
}
