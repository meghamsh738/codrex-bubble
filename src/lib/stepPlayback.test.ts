import { describe, expect, it } from 'vitest'
import { createDemoSessionEvents } from './demoTrace'
import {
  focusZoomForNodeSize,
  stepHeadingFor,
  shouldFitOverviewForStep,
  syncStepCursor,
  visibleEventsForStep,
} from './stepPlayback'

describe('stepPlayback', () => {
  it('keeps the cursor pinned to the latest event while following live updates', () => {
    const initialEvents = createDemoSessionEvents(
      'test-session',
      new Date('2026-02-25T12:00:00Z'),
    ).slice(0, 5)
    const laterEvents = createDemoSessionEvents(
      'test-session',
      new Date('2026-02-25T12:00:00Z'),
    ).slice(0, 8)

    const synced = syncStepCursor({ index: 4, followLatest: true }, laterEvents)

    expect(synced).toEqual({ index: 7, followLatest: true })
    expect(visibleEventsForStep(initialEvents, 99)).toHaveLength(5)
  })

  it('clamps manual step selection and creates a readable heading', () => {
    const events = createDemoSessionEvents(
      'test-session',
      new Date('2026-02-25T12:00:00Z'),
    )

    const synced = syncStepCursor({ index: 999, followLatest: false }, events)
    const visible = visibleEventsForStep(events, 3)
    const heading = stepHeadingFor(events[3])

    expect(synced.index).toBe(events.length - 1)
    expect(synced.followLatest).toBe(false)
    expect(visible.at(-1)?.id).toBe(events[3].id)
    expect(heading.title).toBe(events[3].label)
    expect(heading.subtitle).toContain(events[3].actorId ?? 'main')
  })

  it('focuses intermediate steps and only fits overview at terminal final step', () => {
    const events = createDemoSessionEvents(
      'test-session',
      new Date('2026-02-25T12:00:00Z'),
    )

    expect(shouldFitOverviewForStep(events, 3)).toBe(false)
    expect(shouldFitOverviewForStep(events, events.length - 1)).toBe(true)

    const nonTerminalLast = [...events]
    nonTerminalLast[nonTerminalLast.length - 1] = {
      ...nonTerminalLast[nonTerminalLast.length - 1],
      type: 'assistant_update',
    }

    expect(shouldFitOverviewForStep(nonTerminalLast, nonTerminalLast.length - 1)).toBe(
      false,
    )
  })

  it('returns stronger focus zoom for smaller bubbles', () => {
    expect(focusZoomForNodeSize(48)).toBeGreaterThan(focusZoomForNodeSize(72))
    expect(focusZoomForNodeSize(72)).toBeGreaterThan(focusZoomForNodeSize(120))
  })
})
