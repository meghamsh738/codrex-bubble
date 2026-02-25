import { describe, expect, it } from 'vitest'
import { getWorkspaceLayoutMode } from './workspaceLayout'

describe('workspaceLayout', () => {
  it('returns all combinations for timeline/details visibility', () => {
    expect(getWorkspaceLayoutMode(true, true)).toBe('all')
    expect(getWorkspaceLayoutMode(false, true)).toBe('no-timeline')
    expect(getWorkspaceLayoutMode(true, false)).toBe('no-details')
    expect(getWorkspaceLayoutMode(false, false)).toBe('graph-only')
  })
})
