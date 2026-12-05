// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { lastSession, readSession, saveSession, type SessionMemory } from '../../src/engine/sessionMemory'

const saved: SessionMemory = {
  path: '#study/demo',
  name: 'Demo',
  cardId: 'current',
  cardVersion: 'hash',
  revealed: true,
  remaining: 1,
  reviews: [{ cardId: 'previous', grade: 3, previousProgress: 0, logId: 'log' }],
  progress: 0.5,
  elapsed: 1500,
  cardElapsed: 275.5,
  buried: [],
  target: 300000,
  paused: false,
  saved: 100,
}
const key = 'deckforge-session-v1:' + saved.path
afterEach(() => localStorage.clear())

it('restores a saved session and supplies defaults for absent timer fields', () => {
  saveSession(saved)
  expect(readSession(saved.path)).toEqual(saved)
  localStorage.setItem(key, JSON.stringify({ ...saved, cardElapsed: undefined, target: undefined }))
  expect(readSession(saved.path)).toMatchObject({ cardElapsed: 0, target: undefined, reviews: saved.reviews })
})

it('ignores malformed checkpoints without hiding the newest resumable session', () => {
  saveSession(saved)
  saveSession({ ...saved, path: '#cram', saved: 200 })
  saveSession({ ...saved, path: '#study', remaining: 0, saved: 300 })
  const broken = '#practice/invalid'
  localStorage.setItem('deckforge-session-v1:' + broken, JSON.stringify({ ...saved, path: broken, saved: 400, reviews: [null] }))
  expect(lastSession()?.path).toBe('#cram')
  localStorage.setItem(key, '{')
  expect(readSession(saved.path)).toBeUndefined()
})

it.each([
  { path: '#study/other' },
  { name: {} },
  { reviews: [{ cardId: 'c', grade: 5, previousProgress: 0 }] },
  { reviews: [{ cardId: 'c', grade: 1, previousProgress: 1.5 }] },
  { buried: [null] },
  { selection: 'all' },
  { elapsed: -1 },
  { progress: 1.1 },
  { remaining: 1.5 },
  { paused: 'false' },
])('ignores a checkpoint with invalid fields %j', (fields) => {
  localStorage.setItem(key, JSON.stringify({ ...saved, ...fields }))
  expect(readSession(saved.path)).toBeUndefined()
})
