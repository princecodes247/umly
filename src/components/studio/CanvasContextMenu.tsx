import React from 'react'
import { motion } from 'motion/react'
import { Check } from 'lucide-react'

interface CanvasContextMenuProps {
  x: number
  y: number
  estimatedHeight?: number
  children: React.ReactNode
}

export function CanvasContextMenu({
  x,
  y,
  estimatedHeight = 280,
  children,
}: CanvasContextMenuProps) {
  const width = 252
  const left =
    typeof window !== 'undefined'
      ? Math.max(8, Math.min(x, window.innerWidth - width - 8))
      : x
  const top =
    typeof window !== 'undefined'
      ? Math.max(8, Math.min(y, window.innerHeight - estimatedHeight - 8))
      : y

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97, y: -2 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, y: -2 }}
      transition={{ duration: 0.09, ease: 'easeOut' }}
      style={{
        position: 'fixed',
        left,
        top,
        zIndex: 100000,
      }}
      className="floating-context-menu w-[252px] py-1.5 rounded-[12px] bg-[var(--bg-primary)] border border-[var(--border-subtle)] shadow-[0_10px_36px_rgba(15,23,42,0.14)] dark:shadow-[0_12px_38px_rgba(0,0,0,0.45)] text-[13px] font-sans select-none overflow-hidden"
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

