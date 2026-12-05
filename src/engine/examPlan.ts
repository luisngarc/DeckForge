import { cardsInTime } from './sessionMemory'

export function dateKey(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function examDays(
  load: { day: string; amount: number }[],
  today: Date,
  end: string,
  minutes: number,
  meanMs: number,
  week = 0,
) {
  const capacity = cardsInTime(minutes, meanMs)
  const days = []
  const first = dateKey(today)
  const dayMs = 86400000
  // UTC midnights here represent civil date labels. DST does not change the number of study days.
  const start = Date.parse(first)
  const dayCount = Math.max(0, Math.round((Date.parse(end) - start) / dayMs) + 1)
  let backlog = 0
  let fresh = 0
  const due = new Map<number, number>()
  for (const row of load) {
    if (row.day === 'new') fresh += row.amount
    else if (row.day < first) backlog += row.amount
    else due.set(Math.round((Date.parse(row.day) - start) / dayMs), row.amount)
  }
  for (let i = 0; i < dayCount; i++) {
    backlog += due.get(i) ?? 0
    const newTarget = Math.ceil(fresh / (dayCount - i))
    const excess = Math.max(0, backlog + newTarget - capacity)
    const reviews = Math.min(capacity, backlog)
    const newCards = Math.min(capacity - reviews, newTarget)
    backlog -= reviews
    fresh -= newCards
    if (i >= week * 7 && i < week * 7 + 7)
      days.push({ date: new Date(start + i * dayMs).toISOString().slice(0, 10), reviews, newCards, excess })
  }
  return { days, dayCount, remaining: backlog + fresh, capacity }
}
