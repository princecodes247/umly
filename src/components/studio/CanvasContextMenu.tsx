import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Check } from 'lucide-react'
import {
  computeViewportSafePosition,
  DEFAULT_VIEWPORT_MARGIN,
} from '../../lib/viewportPosition'

interface CanvasContextMenuProps {
  x: number
  y: number
  estimatedHeight?: number
  onClose?: () => void
  children: React.ReactNode
}

const MENU_WIDTH = 252

export const CONTEXT_MENU_PANEL_CLASS =
  'floating-context-menu w-[252px] py-1.5 rounded-[12px] bg-[var(--bg-primary)] border border-[var(--border-subtle)] shadow-[0_10px_36px_rgba(15,23,42,0.14)] dark:shadow-[0_12px_38px_rgba(0,0,0,0.45)] text-[13px] font-sans select-none overflow-y-auto overflow-x-hidden'

export function CanvasContextMenu({
  x,
  y,
  estimatedHeight = 280,
  onClose,
  children,
}: CanvasContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(() =>
    computeViewportSafePosition(x, y, MENU_WIDTH, estimatedHeight)
  )

  useEffect(() => {
    if (!onClose) return
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (target?.closest('.floating-context-menu')) return
      onClose()
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('pointerdown', handlePointerDown, true)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  useLayoutEffect(() => {
    const updatePosition = () => {
      const el = menuRef.current
      if (!el) return
      const width = el.offsetWidth || MENU_WIDTH
      const height = el.offsetHeight || estimatedHeight
      setPos(computeViewportSafePosition(x, y, width, height))
    }

    updatePosition()

    const el = menuRef.current
    const observer =
      typeof ResizeObserver !== 'undefined' && el
        ? new ResizeObserver(updatePosition)
        : null
    if (observer && el) observer.observe(el)

    window.addEventListener('resize', updatePosition)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', updatePosition)
    }
  }, [x, y, estimatedHeight])

  return (
    <motion.div
      ref={menuRef}
      initial={{ opacity: 0, scale: 0.97, y: -2 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, y: -2 }}
      transition={{ duration: 0.09, ease: 'easeOut' }}
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        maxHeight: `calc(100vh - ${DEFAULT_VIEWPORT_MARGIN * 2}px)`,
        maxWidth: `calc(100vw - ${DEFAULT_VIEWPORT_MARGIN * 2}px)`,
        zIndex: 100000,
      }}
      className={CONTEXT_MENU_PANEL_CLASS}
    >
      {children}
    </motion.div>
  )
}

interface ContextMenuItemProps {
  label: string
  icon?: React.ReactNode
  shortcut?: string
  checked?: boolean
  danger?: boolean
  disabled?: boolean
  onClick: () => void
}

export function ContextMenuItem({
  label,
  icon,
  shortcut,
  checked,
  danger,
  disabled,
  onClick,
}: ContextMenuItemProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`w-full flex items-center pr-4 py-[7px] text-left transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
        danger
          ? 'text-[var(--notion-red-text)] hover:bg-[var(--notion-red-bg)]'
          : 'text-[var(--text-primary)] hover:bg-[var(--hover-bg)]'
      }`}
    >
      <span className="w-9 shrink-0 flex items-center justify-center">
        {icon ??
          (checked && (
            <Check className="w-4 h-4 text-[var(--primary-btn)] stroke-[2.2]" />
          ))}
      </span>
      <span className="flex-1 truncate font-normal leading-snug">{label}</span>
      {shortcut && (
        <span className="ml-3 shrink-0 text-[12px] text-[var(--text-tertiary)] font-normal">
          {shortcut}
        </span>
      )}
    </button>
  )
}

export function ContextMenuHeader({ label }: { label: string }) {
  return (
    <div className="pl-9 pr-4 pt-1 pb-1 text-[11px] font-medium text-[var(--text-tertiary)]">
      {label}
    </div>
  )
}

export function ContextMenuDivider() {
  return <div className="h-px bg-[var(--border-subtle)] my-1.5" />
}
