import type { Database } from '@sqlite.org/sqlite-wasm'
import type { StudyStats } from './types'
import { localDayBounds } from '../engine/fsrsScheduler'

export const subtree =
  'WITH RECURSIVE tree(id) AS (SELECT id FROM decks WHERE id=? UNION SELECT d.id FROM decks d JOIN tree t ON d.parent_id=t.id) '

export function localDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
function plusDays(now: Date, delta: number) {
  const date = new Date(now)
  date.setDate(date.getDate() + delta)
  return date
}
export function studyStats(db: Database, now: Date, deckId?: string): StudyStats {
  const prefix = deckId ? subtree : ''
  const bind = deckId ? [deckId] : []
  const fromDays = deckId
    ? `(
    SELECT l.local_day AS day,count(*) reviews,sum(l.state_before=2) attempts,
      sum(l.state_before=2 AND l.rating<>1) remembered,sum(l.duration_ms) duration_ms
    FROM cards c JOIN review_logs l ON l.card_id=c.id WHERE c.deck_id IN tree GROUP BY l.local_day
  )`
    : 'review_days'
  const counts: Record<string, number> = JSON.parse(
    String(
      db.selectValue(prefix + 'SELECT json_group_object(day,reviews) FROM ' + fromDays + ' WHERE day<=?', [
        ...bind,
        localDate(now),
      ]),
    ),
  )
  const days = Array.from({ length: 365 }, (_, i) => {
    const date = localDate(plusDays(now, i - 364))
    return { date, count: counts[date] ?? 0 }
  })
  let streak = 0,
    offset = counts[localDate(now)] ? 0 : -1
  while (counts[localDate(plusDays(now, offset--))]) streak++
  const recent = db.selectObject(
    prefix +
      `SELECT 1.0*sum(remembered)/nullif(sum(attempts),0) retention,
    1.0*sum(duration_ms)/nullif(sum(reviews),0) duration FROM ${fromDays} WHERE day BETWEEN ? AND ?`,
    [...bind, localDate(plusDays(now, -29)), localDate(now)],
  )
  const forecast = Array.from({ length: 14 }, (_, i) => {
    const date = plusDays(now, i),
      { start, end } = localDayBounds(date)
    const row = db.selectArray(
      prefix +
        `SELECT sum(state IN (1,3)),sum(state=2) FROM cards INDEXED BY idx_cards_forecast WHERE state<>0 AND suspended=0
      AND max(due_at,coalesce(buried_until,''))>=? AND max(due_at,coalesce(buried_until,''))<?` +
        (deckId ? ' AND deck_id IN tree' : ''),
      [...bind, i === 0 ? '' : start, end],
    )
    return { date: localDate(date), learning: Number(row?.[0] ?? 0), review: Number(row?.[1] ?? 0) }
  })
  const scope = deckId ? 'deck_id IN tree AND ' : ''
  const m = db.selectObject(
    prefix +
      `SELECT
    (SELECT count(*) FROM cards WHERE ${scope}suspended=0 AND state=0) fresh,
    (SELECT count(*) FROM cards WHERE ${scope}suspended=0 AND state IN (1,3)) learning,
    (SELECT count(*) FROM cards WHERE ${scope}suspended=0 AND state=2 AND scheduled_days<21) young,
    (SELECT count(*) FROM cards WHERE ${scope}suspended=0 AND state=2 AND scheduled_days>=21) mature,
    (SELECT count(*) FROM cards WHERE ${scope}suspended=1) suspended`,
    deckId ? bind : undefined,
  )
  return {
    days,
    forecast,
    streak,
    retention: recent?.retention == null ? null : Number(recent.retention),
    meanDurationMs: Number(recent?.duration ?? 0),
    target: Number(
      db.selectValue(
        prefix +
          'SELECT coalesce(avg(desired_retention),0.9) FROM decks' +
          (deckId ? ' WHERE id IN tree' : ''),
        deckId ? bind : undefined,
      ),
    ),
    maturity: {
      new: Number(m?.fresh ?? 0),
      learning: Number(m?.learning ?? 0),
      young: Number(m?.young ?? 0),
      mature: Number(m?.mature ?? 0),
      suspended: Number(m?.suspended ?? 0),
    },
  }
}
