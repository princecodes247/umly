import { Handle, useNodeId, type HandleProps } from '@xyflow/react'
import { useIsMultiSelectActive } from '../useSelectionState'

/**
 * Renders a React Flow `<Handle>` only when mounted inside a real node context.
 * Prevents React Flow error #010 when node components are rendered as ghost previews.
 * Disables pointer interaction and hides handles while multi-select is active.
 */
export function SafeHandle({ className, ...props }: HandleProps) {
  const nodeId = useNodeId()
  const isMultiSelectActive = useIsMultiSelectActive()
  if (!nodeId) return null
  const resolvedClassName = isMultiSelectActive
    ? `${className ?? ''} !opacity-0 !pointer-events-none`.trim()
    : className
  return <Handle {...props} className={resolvedClassName} />
}

