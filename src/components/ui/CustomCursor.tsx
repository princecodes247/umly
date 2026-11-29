import { useEffect, useRef, useState } from 'react'

export type CursorVariant =
  | 'default'
  | 'pointer'
  | 'text'
  | 'grab'
  | 'grabbing'
  | 'crosshair'
  | 'move'
  | 'resize-ew'
  | 'resize-ns'
  | 'resize-nwse'
  | 'resize-nesw'
  | 'not-allowed'

/**
 * Resolves the appropriate custom cursor variant for the element currently under the pointer.
 * Checks explicit `data-cursor` attributes first, then React Flow controls, interactive elements,
 * and finally Tailwind/CSS cursor classes.
 */
function resolveCursorVariant(target: EventTarget | null, isPressed: boolean): CursorVariant {
  if (!(target instanceof Element)) {
    return isPressed ? 'grabbing' : 'default'
  }

  // 1. Explicit opt-in via data-cursor attribute
  const explicitEl = target.closest('[data-cursor]')
  if (explicitEl) {
    const val = explicitEl.getAttribute('data-cursor') as CursorVariant | null
    if (val) {
      if (val === 'grab' && isPressed) return 'grabbing'
      return val
    }
  }

  // 2. Disabled controls
  const disabledEl = target.closest('button:disabled, input:disabled, select:disabled, textarea:disabled, [aria-disabled="true"], .cursor-not-allowed')
  if (disabledEl) return 'not-allowed'

  // 3. Text inputs & editable content
  const textEl = target.closest('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="color"]), textarea, [contenteditable="true"], .cursor-text')
  if (textEl) return 'text'

  // 4. React Flow resize controls
  const resizeEl = target.closest('.react-flow__resize-control')
  if (resizeEl) {
    if (resizeEl.classList.contains('top-left') || resizeEl.classList.contains('bottom-right')) {
      return 'resize-nwse'
    }
    if (resizeEl.classList.contains('top-right') || resizeEl.classList.contains('bottom-left')) {
      return 'resize-nesw'
    }
    if (resizeEl.classList.contains('top') || resizeEl.classList.contains('bottom')) {
      return 'resize-ns'
    }
    if (resizeEl.classList.contains('left') || resizeEl.classList.contains('right')) {
      return 'resize-ew'
    }
  }

  // 5. Explicit Tailwind/CSS resize or move classes
  if (target.closest('.cursor-ew-resize, .cursor-col-resize')) return 'resize-ew'
  if (target.closest('.cursor-ns-resize, .cursor-row-resize')) return 'resize-ns'
  if (target.closest('.cursor-nwse-resize')) return 'resize-nwse'
  if (target.closest('.cursor-nesw-resize')) return 'resize-nesw'
  if (target.closest('.cursor-move')) return 'move'
  if (target.closest('.cursor-crosshair, .react-flow__handle')) return 'crosshair'
  if (target.closest('.cursor-grabbing')) return 'grabbing'
  if (target.closest('.cursor-grab, .react-flow__edgeupdater')) {
    return isPressed ? 'grabbing' : 'grab'
  }

  // 6. Interactive UI elements
  if (
    target.closest(
      'a[href], button, [role="button"], select, label[for], summary, .cursor-pointer, .notion-btn, .notion-toggle-summary, .react-flow__controls-button, .react-flow__edge-interaction'
    )
  ) {
    return 'pointer'
  }

  // 7. React Flow draggable nodes (when not hovering an inner interactive control)
  if (target.closest('.react-flow__node')) {
    return isPressed ? 'grabbing' : 'grab'
  }

  // 8. React Flow pane panning
  if (target.closest('.react-flow__pane')) {
    return isPressed ? 'grabbing' : 'default'
  }

  return 'default'
}

/**
 * Global custom SVG cursor overlay for fine-pointer devices.
 * Uses direct DOM transforms on pointermove for zero-lag 60/120fps tracking.
 */
export function CustomCursor() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [enabled, setEnabled] = useState(false)
  const [visible, setVisible] = useState(false)
  const [variant, setVariant] = useState<CursorVariant>('default')
  const [pressed, setPressed] = useState(false)

  const posRef = useRef({ x: -100, y: -100 })
  const pressedRef = useRef(false)
  const visibleRef = useRef(false)
  const variantRef = useRef<CursorVariant>('default')
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const media = window.matchMedia('(pointer: fine)')
    if (!media.matches) return

    setEnabled(true)
    const root = document.documentElement

    const updateTransform = () => {
      rafRef.current = null
      const el = containerRef.current
      if (!el) return
      el.style.transform = `translate(${posRef.current.x}px, ${posRef.current.y}px)`
    }

    const scheduleTransform = () => {
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(updateTransform)
      }
    }

    const syncVariant = (target: EventTarget | null) => {
      const next = resolveCursorVariant(target, pressedRef.current)
      if (next !== variantRef.current) {
        variantRef.current = next
        setVariant(next)
      }
    }

    const setCursorActive = (active: boolean) => {
      if (visibleRef.current !== active) {
        visibleRef.current = active
        setVisible(active)
      }
      if (active) {
        root.classList.add('custom-cursor-active')
      } else {
        root.classList.remove('custom-cursor-active')
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') {
        setCursorActive(false)
        return
      }

      const inCanvas =
        e.target instanceof Element && Boolean(e.target.closest('.react-flow'))

      if (!inCanvas) {
        setCursorActive(false)
        return
      }

      posRef.current.x = Math.round(e.clientX)
      posRef.current.y = Math.round(e.clientY)
      scheduleTransform()
      setCursorActive(true)
      syncVariant(e.target)
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
      const inCanvas =
        e.target instanceof Element && Boolean(e.target.closest('.react-flow'))
      if (!inCanvas) {
        setCursorActive(false)
        return
      }
      pressedRef.current = true
      setPressed(true)
      syncVariant(e.target)
    }

    const onPointerUp = (e: PointerEvent) => {
      pressedRef.current = false
      setPressed(false)
      const inCanvas =
        e.target instanceof Element && Boolean(e.target.closest('.react-flow'))
      if (!inCanvas) {
        setCursorActive(false)
        return
      }
      syncVariant(e.target)
    }

    const onPointerLeave = () => {
      setCursorActive(false)
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true, capture: true })
    window.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true })
    window.addEventListener('pointerup', onPointerUp, { passive: true, capture: true })
    document.addEventListener('mouseleave', onPointerLeave)
    window.addEventListener('blur', onPointerLeave)

    return () => {
      root.classList.remove('custom-cursor-active')
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
      window.removeEventListener('pointermove', onPointerMove, { capture: true })
      window.removeEventListener('pointerdown', onPointerDown, { capture: true })
      window.removeEventListener('pointerup', onPointerUp, { capture: true })
      document.removeEventListener('mouseleave', onPointerLeave)
      window.removeEventListener('blur', onPointerLeave)
    }
  }, [])

  if (!enabled) return null

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="fixed top-0 left-0 pointer-events-none z-[2147483647]"
      style={{
        display: visible ? 'block' : 'none',
        transform: `translate(${posRef.current.x}px, ${posRef.current.y}px)`,
      }}
    >
      <div
        className="transition-transform duration-75 ease-out origin-top-left"
        style={{
          transform: pressed && variant !== 'grabbing' ? 'scale(0.92)' : undefined,
        }}
      >
        {renderCursorSvg(variant)}
      </div>
    </div>
  )
}

function renderCursorSvg(variant: CursorVariant) {
  switch (variant) {
    case 'pointer':
      return (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          style={{ marginLeft: '-5px', marginTop: '-2px' }}
        >
          <path
            d="M8.5 3.5C8.5 2.67 9.17 2 10 2C10.83 2 11.5 2.67 11.5 3.5V10.5L13.2 9.65C14.12 9.19 15.24 9.52 15.77 10.4L16 10.78L17.15 10.4C18.02 10.11 18.96 10.56 19.29 11.42L19.5 11.96L20.38 11.96C21.27 11.96 22 12.69 22 13.58V16.5C22 19.81 19.31 22.5 16 22.5H12.5C9.89 22.5 7.56 20.89 6.62 18.45L4.4 12.66C4.05 11.75 4.62 10.75 5.58 10.58C6.35 10.44 7.11 10.87 7.42 11.59L8.5 14.1V3.5Z"
            fill="var(--bg-primary)"
            stroke="var(--text-primary)"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="10" cy="3.5" r="1.1" fill="var(--primary-btn)" />
        </svg>
      )

    case 'text':
      return (
        <svg
          width="15"
          height="17"
          viewBox="0 0 20 22"
          fill="none"
          style={{ marginLeft: '-7px', marginTop: '-8px' }}
        >
          <path
            d="M6 3H14M6 19H14M10 3V19"
            stroke="var(--bg-primary)"
            strokeWidth="3.8"
            strokeLinecap="round"
          />
          <path
            d="M6 3H14M6 19H14M10 3V19"
            stroke="var(--primary-btn)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      )

    case 'grab':
      return (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          style={{ marginLeft: '-9px', marginTop: '-9px' }}
        >
          <path
            d="M18 11V6a1.5 1.5 0 0 0-3 0v4m0-5V4.5a1.5 1.5 0 0 0-3 0V10m0-5.5V4a1.5 1.5 0 0 0-3 0v7m0-4.5a1.5 1.5 0 0 0-3 0v7.5l-1.35-1.35a1.5 1.5 0 0 0-2.12 2.12l3.82 3.82A4.5 4.5 0 0 0 11.53 21H15a4.5 4.5 0 0 0 4.5-4.5V11a1.5 1.5 0 0 0-1.5 0Z"
            fill="var(--bg-primary)"
            stroke="var(--text-primary)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )

    case 'grabbing':
      return (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          style={{ marginLeft: '-9px', marginTop: '-9px' }}
        >
          <path
            d="M18 11.5V9.5a1.5 1.5 0 0 0-3 0v1.5m0-2.5V8a1.5 1.5 0 0 0-3 0v3m0-3V7.5a1.5 1.5 0 0 0-3 0V12m0-2.5a1.5 1.5 0 0 0-3 0v4.2l-.9-.9a1.5 1.5 0 0 0-2.12 2.12l3.2 3.2A4.5 4.5 0 0 0 11.36 21H15a4.5 4.5 0 0 0 4.5-4.5v-5a1.5 1.5 0 0 0-1.5 0Z"
            fill="var(--primary-btn)"
            stroke="var(--bg-primary)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )

    case 'crosshair':
      return (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          style={{ marginLeft: '-9px', marginTop: '-9px' }}
        >
          <path
            d="M12 3V8.5M12 15.5V21M3 12H8.5M15.5 12H21"
            stroke="var(--bg-primary)"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path
            d="M12 3V8.5M12 15.5V21M3 12H8.5M15.5 12H21"
            stroke="var(--primary-btn)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle
            cx="12"
            cy="12"
            r="2"
            fill="var(--primary-btn)"
            stroke="var(--bg-primary)"
            strokeWidth="1"
          />
        </svg>
      )

    case 'move':
      return (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          style={{ marginLeft: '-9px', marginTop: '-9px' }}
        >
          <path
            d="M12 2L9.5 4.5H14.5L12 2ZM12 22L9.5 19.5H14.5L12 22ZM2 12L4.5 9.5V14.5L2 12ZM22 12L19.5 9.5V14.5L22 12ZM12 4.5V19.5M4.5 12H19.5"
            stroke="var(--bg-primary)"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12 2L9.5 4.5H14.5L12 2ZM12 22L9.5 19.5H14.5L12 22ZM2 12L4.5 9.5V14.5L2 12ZM22 12L19.5 9.5V14.5L22 12ZM12 4.5V19.5M4.5 12H19.5"
            stroke="var(--text-primary)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )

    case 'resize-ew':
      return renderResizeSvg(0)
    case 'resize-ns':
      return renderResizeSvg(90)
    case 'resize-nwse':
      return renderResizeSvg(45)
    case 'resize-nesw':
      return renderResizeSvg(-45)

    case 'not-allowed':
      return (
        <svg
          width="16"
          height="16"
          viewBox="0 0 22 22"
          fill="none"
          style={{ marginLeft: '-8px', marginTop: '-8px' }}
        >
          <circle
            cx="11"
            cy="11"
            r="8"
            fill="var(--bg-primary)"
            stroke="var(--notion-red-text)"
            strokeWidth="2"
          />
          <path
            d="M5.6 5.6L16.4 16.4"
            stroke="var(--notion-red-text)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )

    case 'default':
    default:
      return (
        <svg
          width="16"
          height="16"
          viewBox="0 0 22 22"
          fill="none"
          style={{ marginLeft: '-2px', marginTop: '-2px' }}
        >
          <path
            d="M3.2 2.4L17.4 9.1C18.3 9.5 18.2 10.8 17.2 11.1L11.4 12.7L9.8 18.5C9.5 19.5 8.2 19.6 7.8 18.7L2.3 3.7C1.9 2.7 2.4 2.0 3.2 2.4Z"
            fill="var(--text-primary)"
            stroke="var(--bg-primary)"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <circle cx="9.8" cy="11.2" r="1.2" fill="var(--primary-btn)" />
        </svg>
      )
  }
}

function renderResizeSvg(angleDeg: number) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      style={{
        marginLeft: '-9px',
        marginTop: '-9px',
        transform: `rotate(${angleDeg}deg)`,
      }}
    >
      <path
        d="M3 12L7 8.5V15.5L3 12ZM21 12L17 8.5V15.5L21 12ZM6.5 12H17.5"
        stroke="var(--bg-primary)"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3 12L7 8.5V15.5L3 12ZM21 12L17 8.5V15.5L21 12ZM6.5 12H17.5"
        stroke="var(--primary-btn)"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

