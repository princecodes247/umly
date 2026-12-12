import React from 'react'
import {
  Download,
  X,
  Maximize2,
  BoxSelect,
  Monitor,
  Crop,
  Image as ImageIcon,
  FileCode,
} from 'lucide-react'
import type {
  ExportBackground,
  ExportBoundary,
  ExportCustomRect,
  ExportFormat,
  ExportResolution,
} from '../../lib/exportDiagram'

interface ExportDiagramModalProps {
  isOpen: boolean
  onClose: () => void
  format: ExportFormat
  onFormatChange: (format: ExportFormat) => void
  pixelRatio: ExportResolution
  onPixelRatioChange: (ratio: ExportResolution) => void
  quality: number
  onQualityChange: (quality: number) => void
  boundary: ExportBoundary
  onBoundaryChange: (boundary: ExportBoundary) => void
  padding: number
  onPaddingChange: (padding: number) => void
  background: ExportBackground
  onBackgroundChange: (bg: ExportBackground) => void
  hasSelection: boolean
  hasNodes: boolean
  customBounds: ExportCustomRect | null
  onStartCustomRegionSelect: () => void
  previewDimensions: {
    width: number
    height: number
    pixelWidth: number
    pixelHeight: number
  } | null
  isExporting: boolean
  onExport: () => void
}

const QUALITY_PRESETS: { label: string; value: number }[] = [
  { label: 'Draft (70%)', value: 0.7 },
  { label: 'Standard (85%)', value: 0.85 },
  { label: 'High (95%)', value: 0.95 },
  { label: 'Max (100%)', value: 1.0 },
]

const RESOLUTION_OPTIONS: { value: ExportResolution; label: string; hint: string }[] = [
  { value: 1, label: '1×', hint: 'Standard' },
  { value: 2, label: '2×', hint: 'Retina' },
  { value: 3, label: '3×', hint: 'Print' },
  { value: 4, label: '4×', hint: 'Ultra HD' },
]

export const ExportDiagramModal: React.FC<ExportDiagramModalProps> = ({
  isOpen,
  onClose,
  format,
  onFormatChange,
  pixelRatio,
  onPixelRatioChange,
  quality,
  onQualityChange,
  boundary,
  onBoundaryChange,
  padding,
  onPaddingChange,
  background,
  onBackgroundChange,
  hasSelection,
  hasNodes,
  customBounds,
  onStartCustomRegionSelect,
  previewDimensions,
  isExporting,
  onExport,
}) => {
  if (!isOpen) return null

  const isRaster = format === 'png' || format === 'jpeg'
  const needsCustomDraw = boundary === 'custom' && !customBounds

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px] animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-primary)]">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Export Diagram
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Configure format, resolution, quality, and export boundary.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Format */}
          <div className="space-y-1.5">
            <label className="font-semibold text-[var(--text-secondary)] block">
              Format
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'png', label: 'PNG (.png)', icon: ImageIcon },
                  { id: 'jpeg', label: 'JPEG (.jpg)', icon: ImageIcon },
                  { id: 'svg', label: 'SVG (.svg)', icon: FileCode },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = format === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onFormatChange(id)}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                        : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Export Boundary */}
          <div className="space-y-1.5">
            <label className="font-semibold text-[var(--text-secondary)] block">
              Export Boundary
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!hasNodes}
                onClick={() => onBoundaryChange('all')}
                className={`flex items-center gap-2 py-2 px-3 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  boundary === 'all'
                    ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                    : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                <div>
                  <div className="font-semibold">Entire Diagram</div>
                  <div className="text-[10px] opacity-75">Fit all elements</div>
                </div>
              </button>

              <button
                type="button"
                disabled={!hasSelection}
                onClick={() => onBoundaryChange('selection')}
                className={`flex items-center gap-2 py-2 px-3 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  boundary === 'selection'
                    ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                    : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <BoxSelect className="w-3.5 h-3.5 shrink-0" />
                <div>
                  <div className="font-semibold">Selection Only</div>
                  <div className="text-[10px] opacity-75">
                    {hasSelection ? 'Selected nodes' : 'Select nodes first'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onBoundaryChange('viewport')}
                className={`flex items-center gap-2 py-2 px-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  boundary === 'viewport'
                    ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                    : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5 shrink-0" />
                <div>
                  <div className="font-semibold">Current Viewport</div>
                  <div className="text-[10px] opacity-75">Visible canvas area</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onBoundaryChange('custom')}
                className={`flex items-center gap-2 py-2 px-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  boundary === 'custom'
                    ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                    : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Crop className="w-3.5 h-3.5 shrink-0" />
                <div>
                  <div className="font-semibold">Custom Area</div>
                  <div className="text-[10px] opacity-75">
                    {customBounds
                      ? `${Math.round(customBounds.width)}×${Math.round(customBounds.height)} px`
                      : 'Draw on canvas'}
                  </div>
                </div>
              </button>
            </div>

            {boundary === 'custom' && (
              <div className="flex items-center justify-between gap-2 pt-1 px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
                <span className="text-[11px] text-[var(--text-secondary)]">
                  {customBounds
                    ? `Selected area: ${Math.round(customBounds.width)} × ${Math.round(customBounds.height)} px`
                    : 'No custom boundary selected yet.'}
                </span>
                <button
                  type="button"
                  onClick={onStartCustomRegionSelect}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-gray-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-90 cursor-pointer shrink-0"
                >
                  {customBounds ? 'Redraw Area' : 'Select Area on Canvas'}
                </button>
              </div>
            )}

            {(boundary === 'all' || boundary === 'selection') && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Margin Padding: <strong className="text-[var(--text-primary)]">{padding}px</strong>
                </span>
                <input
                  type="range"
                  min={0}
                  max={120}
                  step={10}
                  value={padding}
                  onChange={(e) => onPaddingChange(Number(e.target.value))}
                  className="w-40 accent-gray-900 dark:accent-white cursor-pointer"
                />
              </div>
            )}
          </div>

          {/* Resolution (Raster only) */}
          {isRaster && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-[var(--text-secondary)]">
                  Resolution Scale
                </label>
                {previewDimensions && (
                  <span className="text-[11px] font-mono text-[var(--text-tertiary)]">
                    Output: {previewDimensions.pixelWidth} × {previewDimensions.pixelHeight} px
                  </span>
                )}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {RESOLUTION_OPTIONS.map((opt) => {
                  const active = pixelRatio === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onPixelRatioChange(opt.value)}
                      className={`py-1.5 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                        active
                          ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                          : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="font-bold">{opt.label}</div>
                      <div className="text-[10px] opacity-75">{opt.hint}</div>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Quality (JPEG / Raster) */}
          {isRaster && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-[var(--text-secondary)]">
                  Quality {format === 'png' ? '(Compression)' : '(JPEG)'}
                </label>
                <span className="text-[11px] font-mono text-[var(--text-primary)] font-semibold">
                  {Math.round(quality * 100)}%
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {QUALITY_PRESETS.map((preset) => {
                  const active = Math.abs(quality - preset.value) < 0.02
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onQualityChange(preset.value)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                        active
                          ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                          : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Background */}
          <div className="space-y-1.5">
            <label className="font-semibold text-[var(--text-secondary)] block">
              Background
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'theme', label: 'Theme' },
                  { id: 'white', label: 'White' },
                  {
                    id: 'transparent',
                    label: 'Transparent',
                    disabled: format === 'jpeg',
                  },
                ] as { id: ExportBackground; label: string; disabled?: boolean }[]
              ).map((opt) => {
                const active = background === opt.id && !opt.disabled
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={opt.disabled}
                    onClick={() => onBackgroundChange(opt.id)}
                    className={`py-1.5 px-3 rounded-lg font-medium border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      active
                        ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                        : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)]/50">
          <div className="text-[11px] font-mono text-[var(--text-tertiary)]">
            {previewDimensions
              ? `${previewDimensions.width} × ${previewDimensions.height} pt`
              : ''}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="notion-btn py-1.5 px-3.5 text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isExporting || needsCustomDraw}
              onClick={onExport}
              className="notion-btn notion-btn-primary py-1.5 px-4 text-xs disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {isExporting
                  ? 'Exporting...'
                  : needsCustomDraw
                    ? 'Select Area First'
                    : `Export ${format.toUpperCase()}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

