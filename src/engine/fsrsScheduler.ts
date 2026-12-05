import { fsrs } from 'ts-fsrs'
import type { Card, Grade, StudyCard } from '../db/types'

export const grades = [1, 2, 3, 4] as const
const schedulers = new Map<string, ReturnType<typeof fsrs>>()

export function outcomes(card: Card, retention: number, time: string, maximumInterval = 36500) {
  const key = retention + '/' + maximumInterval
  let scheduler = schedulers.get(key)
  if (!scheduler) {
    scheduler = fsrs({
      request_retention: retention,
      maximum_interval: maximumInterval,
      enable_fuzz: true,
      enable_short_term: true,
    })
    schedulers.set(key, scheduler)
  }
  return scheduler.repeat(
    {
      ...card,
      due: new Date(card.due_at),
      last_review: card.last_review_at ? new Date(card.last_review_at) : undefined,
    },
    new Date(time),
  )
}

export function formatInterval(milliseconds: number): string {
  const minutes = milliseconds / 60000
  if (minutes < 60) return Math.max(1, Math.round(minutes)) + 'm'
  if (minutes < 1440) return Math.round(minutes / 60) + 'h'
  const days = minutes / 1440
  if (days < 30) return Math.round(days) + 'd'
  if (days < 365) return +(days / 30).toFixed(1) + 'mo'
  return +(days / 365).toFixed(1) + 'y'
}

export function previewIntervals(card: StudyCard, time: string): Record<Grade, string> {
  const candidates = outcomes(card, card.retention, time, card.maximum_interval)
  return Object.fromEntries(
    grades.map((grade) => [grade, formatInterval(candidates[grade].card.due.getTime() - Date.parse(time))]),
  ) as Record<Grade, string>
}

export function localDayBounds(instant: Date) {
  const start = new Date(instant)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return { start: start.toISOString(), end: end.toISOString() }
}
