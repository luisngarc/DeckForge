import { growTree } from './readingGrove'
import { restoreTimer, type RoomTimer } from './roomTimer'

export const roomClockKey = 'deckforge-reading-clock'
export const roomNoteKey = 'deckforge-reading-note'
const draftKey = 'deckforge-reading-slip'
const bookmarkKey = 'deckforge-reading-bookmark'
const change = 'deckforge:reading-bookmark'

export type ReadingPlace = {
  cardId: string
  deckId: string
  deckName: string
  scope: string
  title: string
}
type Slip = { place?: ReadingPlace; line: string }
export type RoomBookmark = Slip & { finishedAt: number }

function read<T>(storage: Storage, key: string): T | null {
  try {
    return JSON.parse(storage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
function noteLine() {
  return (
    (localStorage.getItem(roomNoteKey) ?? '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .at(-1)
      ?.slice(0, 300) ?? ''
  )
}
function draft(): Slip {
  return read<Slip>(sessionStorage, draftKey) ?? { line: noteLine() }
}
export function startSlip(place?: ReadingPlace) {
  sessionStorage.setItem(draftKey, JSON.stringify({ line: noteLine(), place }))
}
export function updateSlip(place?: ReadingPlace) {
  const clock = restoreTimer(sessionStorage.getItem(roomClockKey))
  if (clock.minutes === 5 || clock.deadline === null || clock.deadline <= Date.now()) return
  const slip = draft()
  sessionStorage.setItem(draftKey, JSON.stringify({ place: place ?? slip.place, line: noteLine() }))
}
export function finishSlip(timer: RoomTimer, now: number) {
  if (timer.minutes === 5 || !timer.deadline || timer.deadline > now) return
  if (timer.remaining > 0 && !timer.stoppedAtRemaining) growTree(timer.deadline, timer.minutes)
  const previous = read<RoomBookmark>(localStorage, bookmarkKey)
  if (previous && previous.finishedAt >= timer.deadline) return
  const mark: RoomBookmark = { ...draft(), finishedAt: timer.deadline }
  localStorage.setItem(bookmarkKey, JSON.stringify(mark))
  window.dispatchEvent(new Event(change))
}
export function bookmarkSnapshot() {
  return localStorage.getItem(bookmarkKey)
}
export function parseBookmark(raw: string | null): RoomBookmark | null {
  try {
    const b = JSON.parse(raw ?? 'null')
    if (!b || !Number.isFinite(b.finishedAt) || typeof b.line !== 'string') return null
    if (
      b.place &&
      !['cardId', 'deckId', 'deckName', 'scope', 'title'].every((k) => typeof b.place[k] === 'string')
    )
      return null
    return b
  } catch {
    return null
  }
}
export function subscribeBookmark(listener: () => void) {
  function storage(event: StorageEvent) {
    if (!event.key || event.key === bookmarkKey) listener()
  }
  window.addEventListener(change, listener)
  window.addEventListener('storage', storage)
  return () => {
    window.removeEventListener(change, listener)
    window.removeEventListener('storage', storage)
  }
}

// Keep the deadline active while the reader is on another workspace screen.
const clockChange = 'deckforge:reading-clock'
export function storeRoomClock(timer: RoomTimer) {
  sessionStorage.setItem(roomClockKey, JSON.stringify(timer))
  window.dispatchEvent(new Event(clockChange))
}
export function observeRoomDeadline() {
  let timeout: number | undefined
  function schedule() {
    window.clearTimeout(timeout)
    const timer = restoreTimer(sessionStorage.getItem(roomClockKey))
    if (timer.minutes === 5 || !timer.deadline) return
    const now = Date.now()
    if (timer.deadline <= now) finishSlip(timer, now)
    else timeout = window.setTimeout(schedule, timer.deadline - now)
  }
  schedule()
  window.addEventListener(clockChange, schedule)
  document.addEventListener('visibilitychange', schedule)
  return () => {
    window.clearTimeout(timeout)
    window.removeEventListener(clockChange, schedule)
    document.removeEventListener('visibilitychange', schedule)
  }
}
