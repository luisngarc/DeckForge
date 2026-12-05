import { describe, expect, it } from 'vitest'
import { freshTimer, remainingTime, restoreTimer, toggleTimer } from '../../src/engine/roomTimer'

describe('reading room timer', () => {
  it('uses the deadline after reloading and preserves a paused block', () => {
    const initial = freshTimer(5)
    const running = toggleTimer(initial, 1000)
    const restored = restoreTimer(JSON.stringify(running))
    expect(remainingTime(restored, 61000)).toBe(240000)
    const paused = toggleTimer(restored, 61000)
    expect(remainingTime(paused, 180000)).toBe(240000)
    expect(toggleTimer(paused, 180000).deadline).toBe(420000)
  })
  it('stops at zero and can start a full new block', () => {
    const running = toggleTimer(freshTimer(25), 1000)
    expect(remainingTime(running, 2e6)).toBe(0)
    expect(toggleTimer(running, 2e6)).toMatchObject({ remaining: 1500000, deadline: 3500000 })
  })
  it('recovers from corrupted state', () => {
    for (const input of [null, '{', '{}', '{"minutes":5,"remaining":-1,"deadline":null}'])
      expect(restoreTimer(input)).toEqual(freshTimer())
  })
})
