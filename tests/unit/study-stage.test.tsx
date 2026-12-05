// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import StudyStage from '../../src/components/StudyStage'
import { db } from '../../src/db/client'
import type { StudyCard } from '../../src/db/types'
import { readSession } from '../../src/engine/sessionMemory'

vi.mock('../../src/db/client', () => ({
  db: { queue: vi.fn(), studyCards: vi.fn(), studyQueue: vi.fn(), grade: vi.fn(), media: vi.fn() },
}))

function card(id: string): StudyCard {
  const date = '2025-01-01T00:00:00.000Z'
  return {
    id, note_id: id, deck_id: 'deck', ordinal: 0, state: 0, due_at: date,
    stability: 0, difficulty: 0, elapsed_days: 0, scheduled_days: 0, reps: 0, lapses: 0,
    last_review_at: null, suspended: 0, buried_until: null, created_at: date, updated_at: date,
    retention: 0.9,
    note: {
      id, deck_id: 'deck', note_type: 'basic', front_md: id, back_md: 'Answer ' + id,
      extra_md: '', tags: [], source_ref: null, content_hash: id,
    },
  }
}

const baseProps = {
  lang: 'en' as const, deckId: 'deck', onPractice: vi.fn(), onExit: vi.fn(),
  onReadMarkedCard: vi.fn(), onContinueDeck: vi.fn(),
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  localStorage.clear()
  vi.unstubAllGlobals()
})

async function key(value: string, code = value) {
  await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: value, code })) })
}

async function tap(selector: string) {
  const element = container.querySelector<HTMLElement>(selector)
  expect(element).not.toBeNull()
  await act(async () => { element!.click() })
}

it('recovers from a corrupt checkpoint and preserves practice progress across a queue refresh', async () => {
  const path = '#cram/deck'
  const first = card('First')
  vi.mocked(db.queue).mockResolvedValue([first, card('Second')])
  vi.mocked(db.studyCards).mockResolvedValue([first])
  const props = { ...baseProps, path, cram: true }
  localStorage.setItem('deckforge-session-v1:' + path, JSON.stringify({
    path, name: 'Deck', remaining: 2, buried: [], reviews: [null], saved: 1,
  }))
  await act(async () => root.render(<StudyStage {...props} version={0} />))
  expect(container.querySelector('.df-question')?.textContent?.trim()).toBe('First')
  await tap('.df-question')
  expect(container.querySelector('.df-answer')?.textContent?.trim()).toBe('Answer First')
  await key('2')
  await act(async () => root.render(<StudyStage {...props} version={1} />))
  expect(container.querySelector('.df-question')?.textContent?.trim()).toBe('Second')
  expect(readSession(path)?.remaining).toBe(1)
  await key('z')
  expect(container.querySelector('.df-question')?.textContent?.trim()).toBe('First')
  await key(' ', 'Space')
  await key('2')
  await tap('.df-reveal')
  await tap('.grade-4')
  expect(container.querySelector('h2')?.textContent).toBe('Session complete')
  expect(readSession(path)).toBeUndefined()
  const practice = Array.from(container.querySelectorAll('button')).find((button) =>
    button.textContent?.includes('Practice the hardest cards'))
  expect(practice).toBeDefined()
  await act(async () => { practice!.click() })
  expect(props.onPractice).toHaveBeenCalledWith(['First'])
})

it('keeps a confirmed grade when the browser cannot save the rating hint count', async () => {
  const path = '#study/deck'
  const due = '2099-01-01T00:00:00.000Z'
  vi.mocked(db.studyQueue).mockResolvedValue({ cards: [card('First'), card('Second')], recheckAt: due })
  vi.mocked(db.grade)
    .mockRejectedValueOnce(new Error('Database busy'))
    .mockResolvedValueOnce({ due, leech: false, logId: 'review-1' })
  localStorage.setItem('deckforge-rating-count', 'invalid')
  const store = Storage.prototype.setItem
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, name, value) {
    if (name === 'deckforge-rating-count') throw new DOMException('Storage full', 'QuotaExceededError')
    store.call(this, name, value)
  })
  await act(async () => root.render(<StudyStage {...baseProps} path={path} version={0} />))
  await tap('.df-reveal')
  expect(container.querySelector('.rating-help')).not.toBeNull()
  await tap('.grade-3')
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Database busy')
  expect(container.querySelector('.df-question')?.textContent?.trim()).toBe('First')
  await tap('.grade-3')
  expect(container.querySelector('.df-question')?.textContent?.trim()).toBe('Second')
  expect(container.querySelector('[role="alert"]')).toBeNull()
  expect(readSession(path)?.reviews).toEqual([
    { cardId: 'First', grade: 3, previousProgress: 0, logId: 'review-1' },
  ])
  expect(db.grade).toHaveBeenCalledTimes(2)
})

it('retains the time spent on a card when a pending grade fails after the page turn', async () => {
  const due = '2099-01-01T00:00:00.000Z'
  let now = 0
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  let rejectGrade!: (reason: Error) => void
  vi.mocked(db.studyQueue).mockResolvedValue({ cards: [card('First'), card('Second')], recheckAt: due })
  vi.mocked(db.grade)
    .mockImplementationOnce(() => new Promise((_, reject) => { rejectGrade = reject }))
    .mockResolvedValueOnce({ due, leech: false, logId: 'review' })
  await act(async () => root.render(<StudyStage {...baseProps} path="#study/deck" version={0} />))
  now = 2000
  await tap('.df-reveal')
  await tap('.grade-3')
  expect(container.querySelector('.df-question')?.textContent?.trim()).toBe('Second')
  now = 5000
  await act(async () => rejectGrade(new Error('Retry')))
  now = 5400
  await tap('.grade-3')
  expect(vi.mocked(db.grade).mock.calls.map(call => call[3])).toEqual([2000, 2400])
})

it('continues a practice session after a failed checkpoint and saves again when storage recovers', async () => {
  const path = '#cram/deck'
  const key = 'deckforge-session-v1:' + path
  let full = true
  const write = Storage.prototype.setItem
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, name, value) {
    if (full && name === key) throw new DOMException('Storage full', 'QuotaExceededError')
    write.call(this, name, value)
  })
  vi.mocked(db.queue).mockResolvedValue([card('First'), card('Second')])
  await act(async () => root.render(<StudyStage {...baseProps} path={path} cram version={0} />))
  expect(container.textContent).toContain('could not save your place')
  await tap('.df-reveal')
  await tap('.grade-4')
  expect(container.querySelector('.df-question')?.textContent?.trim()).toBe('Second')
  full = false
  await act(async () => { window.dispatchEvent(new Event('pagehide')) })
  expect(readSession(path)?.reviews).toHaveLength(1)
  expect(container.textContent).not.toContain('could not save your place')
  await tap('.df-reveal')
  await tap('.grade-4')
  expect(container.querySelector('h2')?.textContent).toBe('Session complete')
})

it('keeps an in-flight attachment when its card moves from prefetch to the study desk', async () => {
  const second = card('Second')
  second.note.front_md = 'Second ![diagram](media://image.png)'
  let finishLoad!: () => void
  vi.mocked(db.media).mockImplementationOnce(() => new Promise(resolve => {
    finishLoad = () => resolve(null)
  }))
  vi.mocked(db.queue).mockResolvedValue([card('First'), second])
  await act(async () => root.render(<StudyStage {...baseProps} path="#cram/deck" cram version={0} />))
  await tap('.df-reveal')
  await tap('.grade-4')
  await act(async () => finishLoad())
  expect(container.querySelector('.df-question')?.textContent).toContain('Second')
  expect(db.media).toHaveBeenCalledTimes(1)
})
