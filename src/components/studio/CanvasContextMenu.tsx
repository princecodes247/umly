import React, { useLayoutEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Check } from 'lucide-react'

interface CanvasContextMenuProps {
  x: number
  y: number
  estimatedHeight?: number
  children: React.ReactNode
}

const VIEWPORT_MARGIN = 8
const MENU_WIDTH = 252

function computeViewportSafePosition(
  x: number,
  y: number,
  width: number,
  height: number
) {
  if (typeof window === 'undefined') {
    return { left: x, top: y }
  }

  const vw = window.innerWidth
  const vh = window.innerHeight

  // Flip horizontally if opening right would overflow, then clamp strictly inside viewport
  let left = x
  if (left + width > vw - VIEWPORT_MARGIN && x - width >= VIEWPORT_MARGIN) {
    left = x - width
  }
  left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(left, Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN))
  )

  // Flip vertically if opening down would overflow and there is more room above, then clamp strictly
  let top = y
  if (top + height > vh - VIEWPORT_MARGIN && y - height >= VIEWPORT_MARGIN) {
    top = y - height
  }
  top = Math.max(
    VIEWPORT_MARGIN,
    Math.min(top, Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN))
  )

  return { left, top }
}

export function CanvasContextMenu({
  x,
  y,
  estimatedHeight = 280,
  children,
}: CanvasContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(() =>
    computeViewportSafePosition(x, y, MENU_WIDTH, estimatedHeight)
  )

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
        maxHeight: `calc(100vh - ${VIEWPORT_MARGIN * 2}px)`,
        maxWidth: `calc(100vw - ${VIEWPORT_MARGIN * 2}px)`,
        zIndex: 100000,
      }}
      className="floating-context-menu w-[252px] py-1.5 rounded-[12px] bg-[var(--bg-primary)] border border-[var(--border-subtle)] shadow-[0_10px_36px_rgba(15,23,42,0.14)] dark:shadow-[0_12px_38px_rgba(0,0,0,0.45)] text-[13px] font-sans select-none overflow-y-auto overflow-x-hidden"
    >
      {children}
    </motion.div>
  )
}

interface ContextMenuItemProps {
  label: string
  shortcut?: string
  checked?: boolean
  danger?: boolean
  disabled?: boolean
  onClick: () => void
}

export function ContextMenuItem({
  label,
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
        {checked && (
          <Check className="w-4 h-4 text-[var(--primary-btn)] stroke-[2.2]" />
        )}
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

export function ContextMenuDivider() {
  return <div className="h-px bg-[var(--border-subtle)] my-1.5" />
}
