import { useStore, type ReactFlowState } from '@xyflow/react'

const selectIsMultiSelectActive = (state: ReactFlowState): boolean => {
  if (state.userSelectionRect !== null || state.multiSelectionActive) {
    return true
  }
  let selectedCount = 0
  for (const node of state.nodes) {
    if (node.selected) {
      selectedCount++
      if (selectedCount > 1) return true
    }
  }
  for (const edge of state.edges) {
    if (edge.selected) {
      selectedCount++
      if (selectedCount > 1) return true
    }
  }
  return false
}

/**
 * Returns true when marquee selection is in progress, a multi-select modifier
 * key is active, or more than one canvas element is currently selected.
 */
export function useIsMultiSelectActive(): boolean {
  return useStore(selectIsMultiSelectActive)
}
