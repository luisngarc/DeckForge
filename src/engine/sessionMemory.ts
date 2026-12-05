import type { Grade } from '../db/types'

export type SessionReview = { cardId: string; grade: Grade; logId?: string; previousProgress: number }
export interface SessionMemory {
  path: string
  name: string
  cardId?: string
  cardVersion?: string
  revealed: boolean
  remaining: number
  reviews: SessionReview[]
  progress: number
  elapsed: number
  cardElapsed: number
  buried: string[]
  selection?: string[]
  target?: number
  paused: boolean
  saved: number
}

const prefix = 'deckforge-session-v1:'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const nonnegative = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

const fraction = (value: unknown): value is number => nonnegative(value) && value <= 1

const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const isIdList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isId)

function isReview(value: unknown): value is SessionReview {
  return (
    isRecord(value) &&
    isId(value.cardId) &&
    (value.grade === 1 || value.grade === 2 || value.grade === 3 || value.grade === 4) &&
    (value.logId === undefined || isId(value.logId)) &&
    fraction(value.previousProgress)
  )
}

export function readSession(path: string): SessionMemory | undefined {
  try {
    if (!/^#(?:study|practice|cram)(?:\/|$)/.test(path)) return
    const raw = localStorage.getItem(prefix + path)
    if (!raw) return
    const s: unknown = JSON.parse(raw)
    if (!isRecord(s) || s.path !== path || typeof s.name !== 'string') return

    // A missing target inherits the duration of the study route.
    const {
      cardId, cardVersion, selection, progress = 0, target,
      elapsed = 0, cardElapsed = 0, paused = false, revealed = false,
    } = s
    if (
      (cardId !== undefined && !isId(cardId)) ||
      (cardVersion !== undefined && typeof cardVersion !== 'string') ||
      (selection !== undefined && !isIdList(selection)) ||
      !isIdList(s.buried) ||
      !Array.isArray(s.reviews) || !s.reviews.every(isReview) ||
      !nonnegative(s.remaining) || !Number.isSafeInteger(s.remaining) ||
      !nonnegative(s.saved) || !Number.isSafeInteger(s.saved) ||
      !fraction(progress) ||
      (target !== undefined && !nonnegative(target)) ||
      !nonnegative(elapsed) || !nonnegative(cardElapsed) ||
      typeof paused !== 'boolean' || typeof revealed !== 'boolean'
    ) return
    return {
      path, name: s.name, cardId, cardVersion, selection, buried: s.buried, reviews: s.reviews,
      remaining: s.remaining, saved: s.saved, progress, target, elapsed, cardElapsed, paused, revealed,
    }
  } catch {
    // Invalid JSON or unavailable storage must not stop a new session.
    return undefined
  }
}

export function lastSession() {
  let latest: SessionMemory | undefined
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(prefix)) continue
    const session = readSession(key.slice(prefix.length))
    if (session && session.remaining > 0 && (!latest || session.saved > latest.saved)) latest = session
  }
  return latest
}

export function saveSession(s: SessionMemory) {
  localStorage.setItem(prefix + s.path, JSON.stringify(s))
}
export function forgetSession(path: string) {
  localStorage.removeItem(prefix + path)
}

export function cardsInTime(minutes: number, meanMs: number) {
  return Math.max(1, Math.floor((minutes * 60000) / (meanMs > 0 ? Math.max(1000, meanMs) : 30000)))
}
export function hardest(reviews: SessionReview[]) {
  const scores = new Map<string, number>()
  for (const { cardId, grade } of reviews) {
    if (grade <= 2) scores.set(cardId, (scores.get(cardId) ?? 0) + (grade === 1 ? 2 : 1))
  }
  return [...scores]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id]) => id)
}
