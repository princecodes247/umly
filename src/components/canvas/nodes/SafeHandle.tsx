import { Handle, useNodeId, type HandleProps } from '@xyflow/react'

/**
 * Renders a React Flow `<Handle>` only when mounted inside a real node context.
 * Prevents React Flow error #010 when node components are rendered as ghost previews.
 */
export function SafeHandle(props: HandleProps) {
  const nodeId = useNodeId()
  if (!nodeId) return null
  return <Handle {...props} />
}

