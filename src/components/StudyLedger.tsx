import { useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { StudyCard, StudyStats } from '../db/types'
import { db } from '../db/client'
import { catalogueTitle } from '../engine/cardExcerpt'
import type { Language } from '../i18n/strings'
import '../styles/ledger.css'

export default function StudyLedger({
  stats,
  lang,
  deckId,
  practice,
}: {
  stats: StudyStats
  lang: Language
  deckId: string
  practice: (ids: string[]) => void
}) {
  const es = lang === 'es'
  const [period, setPeriod] = useState(7)
  const [picked, setPicked] = useState<number | null>(null)
  const [hard, setHard] = useState<StudyCard[]>([])
  const [error, setError] = useState(false)
  useEffect(() => {
    let current = true
    setHard([])
    setError(false)
    db.browse(deckId || undefined, 'is:lapsed -is:suspended', 0, 3, 'lapses')
      .then(({ cards }) => {
        if (current) setHard(cards)
      })
      .catch(() => {
        if (current) setError(true)
      })
    return () => {
      current = false
    }
  }, [deckId, stats])
  const days = stats.days.slice(-period)
  const sum = (items: typeof days) => items.reduce((n, d) => n + d.count, 0)
  const count = sum(days)
  const activeDays = days.filter((d) => d.count > 0).length
  const reviewsLabel = (n: number) => (es ? (n === 1 ? 'repaso' : 'repasos') : n === 1 ? 'review' : 'reviews')
  const delta = count - sum(stats.days.slice(-period * 2, -period))
  const max = Math.max(1, ...days.map((d) => d.count))
  const index = Math.min(days.length - 1, picked ?? days.length - 1)
  const selected = days[index]
  const date = (key: string) =>
    new Date(key + 'T12:00:00').toLocaleDateString(lang, { day: 'numeric', month: 'short' })
  const x = (n: number) => 12 + (n / Math.max(1, days.length - 1)) * 476
  const y = (v: number) => 81 - (65 * v) / max
  const path = days.map((d, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(d.count)).join(' ')
  return (
    <section className="study-ledger" aria-label={es ? 'Cuaderno de seguimiento' : 'Study ledger'}>
      <div className="ledger-plot">
        <div className="ledger-title">
          <h2>{es ? 'Ritmo de estudio' : 'Study rhythm'}</h2>
          <div role="group" aria-label={es ? 'Periodo' : 'Period'}>
            {[7, 30, 90].map((n) => (
              <button
                key={n}
                aria-pressed={period === n}
                onClick={() => {
                  setPeriod(n)
                  setPicked(null)
                }}
              >
                {n} {es ? 'días' : 'days'}
              </button>
            ))}
          </div>
        </div>
        <p className="ledger-count">
          <b>{count.toLocaleString(lang)}</b> {reviewsLabel(count)}
        </p>
        <p className="ledger-comparison">
          {delta > 0 ? '+' : ''}
          {delta} {es ? 'frente a los' : 'vs. the preceding'} {period} {es ? 'días anteriores' : 'days'} ·{' '}
          {activeDays}{' '}
          {es
            ? activeDays === 1
              ? 'día activo'
              : 'días activos'
            : activeDays === 1
              ? 'active day'
              : 'active days'}
        </p>
        {selected && (
          <>
            <svg
              className="ledger-trace"
              viewBox="0 0 500 92"
              preserveAspectRatio="none"
              aria-hidden="true"
              onPointerDown={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                setPicked(
                  Math.min(
                    days.length - 1,
                    Math.max(
                      0,
                      Math.round(((((e.clientX - r.left) / r.width) * 500 - 12) / 476) * (days.length - 1)),
                    ),
                  ),
                )
              }}
            >
              {[16, 49, 81].map((a) => (
                <path
                  key={a}
                  d={'M0 ' + a + ' H500'}
                  stroke="var(--folio-edge)"
                  strokeWidth=".6"
                  strokeDasharray="3 4"
                />
              ))}
              <path d={path + ' L488 82 L12 82 Z'} fill="var(--folio-mark)" stroke="none" />
              <path
                d={path}
                fill="none"
                stroke="var(--folio-accent)"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
              <circle cx={x(index)} cy={y(selected.count)} r="4" fill="var(--folio-accent)" />
            </svg>
            <div className="ledger-day">
              {es ? 'Día consultado' : 'Selected day'}{' '}
              <output>
                {date(selected.date)} · {selected.count} {reviewsLabel(selected.count)}
              </output>
              <input
                type="range"
                min="0"
                max={days.length - 1}
                value={index}
                aria-label={es ? 'Explorar días' : 'Explore days'}
                aria-valuetext={date(selected.date) + ' · ' + selected.count}
                onChange={(e) => setPicked(Number(e.target.value))}
              />
            </div>
          </>
        )}
      </div>
      <aside className="ledger-notes">
        <h3>{es ? 'Fichas con más fallos' : 'Cards with the most lapses'}</h3>
        {hard.length ? (
          <>
            <ol>
              {hard.map((c) => (
                <li key={c.id}>
                  <span>{catalogueTitle(c, es) || (es ? 'Ficha multimedia' : 'Media card')}</span>
                  <b>×{c.lapses}</b>
                </li>
              ))}
            </ol>
            <button onClick={() => practice(hard.map((c) => c.id))}>
              {es ? 'Practicar estas fichas' : 'Practice these cards'} <ArrowUpRight size={15} />
            </button>
          </>
        ) : (
          <p>
            {error
              ? es
                ? 'No se pudieron leer los fallos de estas fichas.'
                : 'The card lapse history could not be loaded.'
              : es
                ? 'Cuando olvides una ficha durante un repaso, aparecerá aquí para que puedas volver a practicarla.'
                : 'When you forget a card during a scheduled review, it appears here for another practice round.'}
          </p>
        )}
      </aside>
    </section>
  )
}
