import {
  AlertCircle,
  ArrowLeftRight,
  Boxes,
  Check,
  CircleDot,
  Cpu,
  HardDrive,
  SquareUser,
  StickyNote,
  Table2,
  Trash2,
  User,
} from 'lucide-react'
import type { DiagramType } from '../../lib/diagramStorage'
import { LABEL_CASE_OPTIONS, type LabelCaseMode } from '../../lib/labelCasing'
import type { StudioElementKind } from './StudioBottomDock'

export interface StudioCommandItem {
  id: string
  category: string
  label: string
  shortcut?: string
  icon: React.ReactNode
  onSelect: () => void
}

interface BuildStudioCommandsParams {
  diagramType: DiagramType
  onAddNode: (type: StudioElementKind) => void
  onTidyLayout: () => void
  onSetRoutingStyle: (style: 'straight' | 'orthogonal' | 'bezier') => void
  onFitView: () => void
  onCopyPngClipboard: () => void
  onExportPng: () => void
  onExportSvg: () => void
  onCopyPlantUml: () => void
  onExportPlantUml: () => void
  onCopyMermaid: () => void
  onExportMermaid: () => void
  onSaveSnapshot: () => void
  onUndo: () => void
  onRedo: () => void
  onOpenShortcuts: () => void
  onChangeAllLabelsCasing?: (mode: LabelCaseMode) => void
  onClearCanvas: () => void
}

export function buildStudioCommands({
  diagramType,
  onAddNode,
  onTidyLayout,
  onSetRoutingStyle,
  onFitView,
  onCopyPngClipboard,
  onExportPng,
  onExportSvg,
  onCopyPlantUml,
  onExportPlantUml,
  onCopyMermaid,
  onExportMermaid,
  onSaveSnapshot,
  onUndo,
  onRedo,
  onOpenShortcuts,
  onChangeAllLabelsCasing,
  onClearCanvas,
}: BuildStudioCommandsParams): StudioCommandItem[] {
  const createItems: StudioCommandItem[] =
    diagramType === 'er'
      ? [
          {
            id: 'add-entity',
            category: 'Create',
            label: 'New Entity Table',
            shortcut: 'E',
            icon: <Table2 className="w-3.5 h-3.5 text-[#2383e2]" />,
            onSelect: () => onAddNode('erEntity'),
          },
          {
            id: 'add-boundary',
            category: 'Create',
            label: 'New Schema Group',
            shortcut: 'B',
            icon: <CircleDot className="w-3.5 h-3.5 text-[#9065b0]" />,
            onSelect: () => onAddNode('boundary'),
          },
        ]
      : diagramType === 'class'
        ? [
            {
              id: 'add-class',
              category: 'Create',
              label: 'New Class',
              shortcut: 'C',
              icon: <Boxes className="w-3.5 h-3.5 text-[#2383e2]" />,
              onSelect: () => onAddNode('umlClass'),
            },
            {
              id: 'add-boundary',
              category: 'Create',
              label: 'New Package',
              shortcut: 'B',
              icon: <CircleDot className="w-3.5 h-3.5 text-[#9065b0]" />,
              onSelect: () => onAddNode('boundary'),
            },
          ]
        : diagramType === 'dfd'
          ? [
              {
                id: 'add-dfd-process',
                category: 'Create',
                label: 'New Process',
                shortcut: 'P',
                icon: <Cpu className="w-3.5 h-3.5 text-[#2383e2]" />,
                onSelect: () => onAddNode('dfdProcess'),
              },
              {
                id: 'add-dfd-store',
                category: 'Create',
                label: 'New Data Store',
                shortcut: 'D',
                icon: <HardDrive className="w-3.5 h-3.5 text-[#448361]" />,
                onSelect: () => onAddNode('dfdDataStore'),
              },
              {
                id: 'add-dfd-external',
                category: 'Create',
                label: 'New External Entity',
                shortcut: 'E',
                icon: <SquareUser className="w-3.5 h-3.5 text-[#9065b0]" />,
                onSelect: () => onAddNode('dfdExternalEntity'),
              },
            ]
          : [
              {
                id: 'add-usecase',
                category: 'Create',
                label: 'New Use Case',
                shortcut: 'U',
                icon: <CircleDot className="w-3.5 h-3.5 text-[#2383e2]" />,
                onSelect: () => onAddNode('useCase'),
              },
              {
                id: 'add-actor',
                category: 'Create',
                label: 'New Actor',
                shortcut: 'A',
                icon: <User className="w-3.5 h-3.5 text-[var(--primary-btn)]" />,
                onSelect: () => onAddNode('actor'),
              },
              {
                id: 'add-boundary',
                category: 'Create',
                label: 'New System Boundary',
                shortcut: 'B',
                icon: <CircleDot className="w-3.5 h-3.5 text-[#9065b0]" />,
                onSelect: () => onAddNode('boundary'),
              },
            ]

  return [
    ...createItems,
    {
      id: 'add-note',
      category: 'Create',
      label: 'New Note / Constraint',
      shortcut: 'N',
      icon: <StickyNote className="w-3.5 h-3.5 text-[#cb912f]" />,
      onSelect: () => onAddNode('note'),
    },
    {
      id: 'tidy-layout',
      category: 'Layout & Routing',
      label: 'Tidy Up Layout (Auto-Arrange)',
      icon: <Check className="w-3.5 h-3.5 text-[#448361]" />,
      onSelect: onTidyLayout,
    },
    {
      id: 'route-straight',
      category: 'Layout & Routing',
      label: 'Set Edge Routing: Straight Lines',
      icon: <ArrowLeftRight className="w-3.5 h-3.5" />,
      onSelect: () => onSetRoutingStyle('straight'),
    },
    {
      id: 'route-orthogonal',
      category: 'Layout & Routing',
      label: 'Set Edge Routing: Orthogonal Step',
      icon: <ArrowLeftRight className="w-3.5 h-3.5" />,
      onSelect: () => onSetRoutingStyle('orthogonal'),
    },
    {
      id: 'fit-view',
      category: 'Canvas',
      label: 'Fit Diagram to Screen',
      icon: <CircleDot className="w-3.5 h-3.5" />,
      onSelect: onFitView,
    },
    {
      id: 'copy-image',
      category: 'Export & Share',
      label: 'Copy Diagram as PNG to Clipboard',
      shortcut: '⌘⇧C',
      icon: <Check className="w-3.5 h-3.5" />,
      onSelect: onCopyPngClipboard,
    },
    {
      id: 'export-png',
      category: 'Export & Share',
      label: 'Export PNG Image',
      icon: <Check className="w-3.5 h-3.5" />,
      onSelect: onExportPng,
    },
    {
      id: 'export-svg',
      category: 'Export & Share',
      label: 'Export SVG Vector',
      icon: <Check className="w-3.5 h-3.5" />,
      onSelect: onExportSvg,
    },
    {
      id: 'copy-puml',
      category: 'Export & Share',
      label: 'Copy PlantUML to Clipboard',
      icon: <Check className="w-3.5 h-3.5" />,
      onSelect: onCopyPlantUml,
    },
    {
      id: 'export-puml',
      category: 'Export & Share',
      label: 'Export PlantUML (.puml)',
      icon: <Check className="w-3.5 h-3.5" />,
      onSelect: onExportPlantUml,
    },
    {
      id: 'copy-mermaid',
      category: 'Export & Share',
      label: 'Copy Mermaid to Clipboard',
      icon: <Check className="w-3.5 h-3.5" />,
      onSelect: onCopyMermaid,
    },
    {
      id: 'export-mermaid',
      category: 'Export & Share',
      label: 'Export Mermaid (.mmd)',
      icon: <Check className="w-3.5 h-3.5" />,
      onSelect: onExportMermaid,
    },
    {
      id: 'save-snapshot',
      category: 'History',
      label: 'Save Version Snapshot',
      icon: <Check className="w-3.5 h-3.5" />,
      onSelect: onSaveSnapshot,
    },
    {
      id: 'undo',
      category: 'History',
      label: 'Undo',
      shortcut: '⌘Z',
      icon: <ArrowLeftRight className="w-3.5 h-3.5" />,
      onSelect: onUndo,
    },
    {
      id: 'redo',
      category: 'History',
      label: 'Redo',
      shortcut: '⌘⇧Z',
      icon: <ArrowLeftRight className="w-3.5 h-3.5" />,
      onSelect: onRedo,
    },
    ...(onChangeAllLabelsCasing
      ? LABEL_CASE_OPTIONS.map((opt) => ({
          id: `label-case-${opt.id}`,
          category: 'Formatting',
          label: `Convert All Labels to ${opt.label}`,
          icon: <span className="text-[10px] font-mono font-bold">{opt.example}</span>,
          onSelect: () => onChangeAllLabelsCasing(opt.id),
        }))
      : []),
    {
      id: 'shortcuts',
      category: 'Help',
      label: 'Show Keyboard Shortcuts',
      shortcut: '?',
      icon: <AlertCircle className="w-3.5 h-3.5" />,
      onSelect: onOpenShortcuts,
    },
    {
      id: 'clear-canvas',
      category: 'Danger Zone',
      label: 'Clear Entire Canvas',
      icon: <Trash2 className="w-3.5 h-3.5 text-[var(--notion-red-text)]" />,
      onSelect: onClearCanvas,
    },
  ]
}

