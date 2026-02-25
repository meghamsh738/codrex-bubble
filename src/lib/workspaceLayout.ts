export type WorkspaceLayoutMode =
  | 'all'
  | 'no-timeline'
  | 'no-details'
  | 'graph-only'

export function getWorkspaceLayoutMode(
  showTimeline: boolean,
  showDetails: boolean,
): WorkspaceLayoutMode {
  if (showTimeline && showDetails) return 'all'
  if (!showTimeline && !showDetails) return 'graph-only'
  if (!showTimeline) return 'no-timeline'
  return 'no-details'
}
