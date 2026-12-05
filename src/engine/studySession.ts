import type { StudyCard } from '../db/types'
import type { SessionReview } from './sessionMemory'

/** Preserve the database order, except for an explicitly resumed or edited card. */
export function prepareStudyQueue(
  cards: StudyCard[],
  preferredId?: string,
  completed: readonly SessionReview[] = [],
) {
  let available = cards
  if (completed.length) {
    const seen = new Set(completed.map((review) => review.cardId))
    available = cards.filter((card) => !seen.has(card.id))
  }
  if (!preferredId || available[0]?.id === preferredId) return available
  const index = available.findIndex((card) => card.id === preferredId)
  if (index < 0) return available
  const ordered = available.slice()
  const [preferred] = ordered.splice(index, 1)
  ordered.unshift(preferred)
  return ordered
}

/** Schedule work after an input settles. Effect cleanup cancels the previous request. */
export function delayed(work: () => void, milliseconds: number) {
  const timer = setTimeout(work, milliseconds)
  return () => clearTimeout(timer)
}

export class LruCache<V> {
  private entries = new Map<string, V>()
  constructor(
    private readonly capacity: number,
    private readonly release?: (value: V) => void,
  ) {}
  get(key: string) {
    const value = this.entries.get(key)
    if (value !== undefined) {
      this.entries.delete(key)
      this.entries.set(key, value)
    }
    return value
  }
  set(key: string, value: V) {
    const previous = this.entries.get(key)
    if (previous !== undefined && previous !== value) this.release?.(previous)
    this.entries.delete(key)
    this.entries.set(key, value)
    if (this.entries.size > this.capacity) {
      const oldest = this.entries.entries().next().value!
      this.entries.delete(oldest[0])
      this.release?.(oldest[1])
    }
  }
  clear() {
    if (this.release) for (const value of this.entries.values()) this.release(value)
    this.entries.clear()
  }
}

export class ActiveClock {
  private accumulated = 0
  private since: number | null = null
  constructor(private readonly now = () => performance.now()) {}
  setRunning(running: boolean) {
    if (running && this.since === null) this.since = this.now()
    if (!running && this.since !== null) {
      this.accumulated = this.elapsed()
      this.since = null
    }
  }
  elapsed() {
    return this.accumulated + (this.since === null ? 0 : this.now() - this.since)
  }
  reset(elapsed = 0) {
    this.accumulated = elapsed
    this.since = null
  }
}
