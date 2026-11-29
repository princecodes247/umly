export const DEFAULT_VIEWPORT_MARGIN = 8

/**
 * Computes a viewport-safe `{ left, top }` coordinate for a floating overlay
 * of size `(width, height)` anchored near `(x, y)`. Flips left/up when space
 * is constrained and clamps strictly within `margin` of all viewport edges.
 */
export function computeViewportSafePosition(
  x: number,
  y: number,
  width: number,
  height: number,
  margin: number = DEFAULT_VIEWPORT_MARGIN
): { left: number; top: number } {
  if (typeof window === 'undefined') {
    return { left: x, top: y }
  }

  const vw = window.innerWidth
  const vh = window.innerHeight

  let left = x
  if (left + width > vw - margin && x - width >= margin) {
    left = x - width
  }
  left = Math.max(margin, Math.min(left, Math.max(margin, vw - width - margin)))

  let top = y
  if (top + height > vh - margin && y - height >= margin) {
    top = y - height
  }
  top = Math.max(margin, Math.min(top, Math.max(margin, vh - height - margin)))

  return { left, top }
}

