import { describe, expect, it } from 'vitest'
import { inferTraceHintsFromLine } from './traceHeuristics'

describe('inferTraceHintsFromLine', () => {
  it('infers file read and assistant updates from codex-like lines', () => {
    const hints = inferTraceHintsFromLine('Reading src/App.tsx', {
      mirrorAsAssistantUpdate: true,
    })

    expect(hints.some((hint) => hint.type === 'assistant_update')).toBe(true)
    expect(
      hints.some(
        (hint) =>
          hint.type === 'file_read' &&
          typeof hint.data?.path === 'string' &&
          hint.data.path.includes('src/App.tsx'),
      ),
    ).toBe(true)
  })

  it('infers file writes and agent lifecycle messages', () => {
    const spawned = inferTraceHintsFromLine('Spawned agent: tests worker')
    const completed = inferTraceHintsFromLine('Agent tests worker completed')
    const wrote = inferTraceHintsFromLine('Patched server/index.ts successfully')

    expect(spawned.some((hint) => hint.type === 'agent_spawned')).toBe(true)
    expect(completed.some((hint) => hint.type === 'agent_completed')).toBe(true)
    expect(
      wrote.some(
        (hint) =>
          hint.type === 'file_written' &&
          typeof hint.data?.path === 'string' &&
          hint.data.path.includes('server/index.ts'),
      ),
    ).toBe(true)
  })

  it('infers codex tool calls from tool routing lines', () => {
    const hints = inferTraceHintsFromLine('assistant to=functions.exec_command', {
      profile: 'codex',
    })

    expect(
      hints.some(
        (hint) =>
          hint.type === 'tool_started' &&
          typeof hint.data?.tool === 'string' &&
          hint.data.tool === 'exec_command',
      ),
    ).toBe(true)
  })

  it('infers file writes from apply_patch headers in codex profile', () => {
    const hints = inferTraceHintsFromLine('*** Update File: src/App.tsx', {
      profile: 'codex',
    })

    expect(
      hints.some(
        (hint) =>
          hint.type === 'file_written' &&
          typeof hint.data?.path === 'string' &&
          hint.data.path === 'src/App.tsx',
      ),
    ).toBe(true)
  })
})
