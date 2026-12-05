import { afterEach, expect, it, vi } from 'vitest'
import { createMediaScopes, type MediaScope } from '../../src/engine/mediaUrls'
import { ActiveClock, delayed, LruCache } from '../../src/engine/studySession'

afterEach(() => vi.useRealTimers())

it('only starts the most recent preview or search after the delay', () => {
  vi.useFakeTimers()
  const run = vi.fn()
  const cancel = delayed(() => run('old'), 120)
  vi.advanceTimersByTime(100)
  cancel()
  delayed(() => run('current'), 120)
  vi.advanceTimersByTime(119)
  expect(run).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(run.mock.calls).toEqual([['current']])
})

it('evicts the least recently used face and refreshes a replaced entry', () => {
  const cache = new LruCache<number>(2)
  cache.set('a', 1)
  cache.set('b', 2)
  expect(cache.get('a')).toBe(1)
  cache.set('c', 3)
  expect(cache.get('b')).toBeUndefined()
  cache.set('a', 4)
  cache.set('d', 5)
  expect(cache.get('a')).toBe(4)
  expect(cache.get('c')).toBeUndefined()
})

it('excludes hidden time and freezes the total when the session finishes', () => {
  let now = 0
  const clock = new ActiveClock(() => now)
  clock.setRunning(true)
  now = 700
  clock.setRunning(false)
  now = 12700
  clock.setRunning(false)
  expect(clock.elapsed()).toBe(700)
  clock.setRunning(true)
  now += 450
  clock.setRunning(true)
  clock.setRunning(false)
  now += 8000
  expect(clock.elapsed()).toBe(1150)
  clock.reset()
  expect(clock.elapsed()).toBe(0)
})

it('releases evicted attachments and keeps shared ones alive until their last face is removed', async () => {
  const load = vi.fn(async (filename: string) => 'blob:' + filename)
  const revoke = vi.fn()
  const scope = createMediaScopes(load, revoke)
  const faces = new LruCache<MediaScope>(30, (entry) => entry.release())
  for (let i = 0; i < 32; i++) {
    const face = scope()
    await Promise.all([face.resolve('shared'), face.resolve(String(i)), face.resolve(String(i))])
    faces.set(String(i), face)
  }
  await Promise.resolve()
  expect(load).toHaveBeenCalledTimes(33)
  expect(revoke.mock.calls.flat()).toEqual(['blob:0', 'blob:1'])
  faces.clear()
  await Promise.resolve()
  expect(revoke).toHaveBeenCalledTimes(33)
  expect(revoke).toHaveBeenCalledWith('blob:shared')
})

it('revokes an attachment that finishes loading after its render was cancelled', async () => {
  let complete!: (url: string) => void
  const load = vi.fn(
    () =>
      new Promise<string>((resolve) => {
        complete = resolve
      }),
  )
  const revoke = vi.fn()
  const scope = createMediaScopes(load, revoke)()
  const result = scope.resolve('pending')
  scope.release()
  scope.release()
  expect(await scope.resolve('late')).toBeUndefined()
  complete('blob:pending')
  await result
  expect(load).toHaveBeenCalledTimes(1)
  expect(revoke.mock.calls.flat()).toEqual(['blob:pending'])
})
