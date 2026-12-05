import { useEffect, useMemo, useState } from 'react'
import { Bookmark, CalendarDays, ChevronLeft, ChevronRight, Feather } from 'lucide-react'
import type { Deck } from '../db/types'
import { db } from '../db/client'
import { dateKey, examDays } from '../engine/examPlan'
import { playStudioCue } from '../engine/studioSound'
import '../styles/agenda.css'
import type { Language } from './studyCommon'

function defaultDate(offset: number) {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return dateKey(date)
}
function savedPlan(): { date?: string; ids?: string[]; minutes?: number } {
  try {
    return JSON.parse(localStorage.getItem('deckforge-exam') || '{}') ?? {}
  } catch {
    return {}
  }
}
export default function ExamPlanner({ lang, decks }: { lang: Language; decks: Deck[] }) {
  const es = lang === 'es'
  const [saved] = useState(savedPlan)
  const today = defaultDate(0)
  const [end, setEnd] = useState(saved.date && saved.date >= today ? saved.date : defaultDate(14))
  const [ids, setIds] = useState(
    (saved.ids ?? decks.map((d) => d.id)).filter((id) => decks.some((d) => d.id === id)),
  )
  const [minutes, setMinutes] = useState(saved.minutes ?? 10)
  const [load, setLoad] = useState<{ day: string; amount: number }[] | null>(null)
  const [pace, setPace] = useState(0)
  const [error, setError] = useState('')
  const [page, setPage] = useState(0)
  useEffect(() => {
    let active = true
    setLoad(null)
    setError('')
    db.examLoad(ids)
      .then(({ days, meanDurationMs }) => {
        if (active) {
          setLoad(days)
          setPace(meanDurationMs)
        }
      })
      .catch((err) => {
        if (active) setError(String(err))
      })
    return () => {
      active = false
    }
  }, [ids])
  useEffect(() => {
    localStorage.setItem('deckforge-exam', JSON.stringify({ date: end, minutes, ids }))
    setPage(0)
  }, [end, minutes, ids])
  const valid =
    end >= today && /^\d{4}-\d{2}-\d{2}$/.test(end) && ids.length > 0 && minutes >= 1 && minutes <= 1440
  const plan = useMemo(
    () => (valid && load ? examDays(load, new Date(), end, minutes, pace, page) : null),
    [load, end, minutes, pace, valid, today, page],
  )
  const dateFormat = new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric' })
  const weekday = new Intl.DateTimeFormat(lang, { weekday: 'long' })
  const totalWeeks = Math.ceil((plan?.dayCount ?? 0) / 7)
  const dateAtNoon = (value: string) => new Date(value + 'T12:00:00')
  function openWeek(next: number) {
    if (page === next) return
    playStudioCue('paper')
    setPage(next)
  }
  return (
    <>
      <div className="page-title">
        <h1>{es ? 'Plan de examen' : 'Exam planner'}</h1>
      </div>
      <div className="exam-grid agenda">
        <section className="panel exam-form">
          <h2>
            <CalendarDays size={20} /> {es ? 'Mi examen' : 'My exam'}
          </h2>
          <label className="df-field">
            {es ? 'Fecha del examen' : 'Exam date'}
            <input type="date" min={today} value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label className="df-field">
            {es ? 'Minutos al día' : 'Minutes per day'}
            <input
              type="number"
              min="1"
              max="1440"
              value={minutes || ''}
              onChange={(e) => setMinutes(Number(e.target.value))}
            />
          </label>
          <fieldset>
            <legend>{es ? 'Mazos incluidos' : 'Included decks'}</legend>
            {decks.map((d) => (
              <label key={d.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(d.id)}
                  onChange={(e) =>
                    setIds(e.target.checked ? [...ids, d.id] : ids.filter((id) => id !== d.id))
                  }
                />
                {d.name}
              </label>
            ))}
          </fieldset>
        </section>
        <section className="panel exam-load">
          <h2 className="agenda-load-title">{es ? 'Carga prevista' : 'Projected workload'}</h2>
          {error && <p role="alert">{error}</p>}
          {!valid ? (
            <p>
              {es
                ? 'Elige al menos un mazo, una fecha de hoy en adelante y los minutos disponibles cada día.'
                : 'Choose at least one deck, an upcoming exam date and your available minutes per day.'}
            </p>
          ) : plan && plan.days.length > 0 ? (
            <>
              <div className="agenda-topline">
                <div>
                  <span className="agenda-week">
                    {es ? 'Semana' : 'Week'} {page + 1} / {totalWeeks}
                  </span>
                  <h3>
                    {dateFormat.format(dateAtNoon(plan.days[0].date))}
                    {plan.days.length > 1 &&
                      ' — ' + dateFormat.format(dateAtNoon(plan.days[plan.days.length - 1].date))}
                  </h3>
                </div>
                <nav aria-label={es ? 'Semanas de la agenda' : 'Agenda weeks'}>
                  <button
                    className="agenda-arrow"
                    aria-label={es ? 'Anterior' : 'Previous'}
                    disabled={!page}
                    onClick={() => openWeek(page - 1)}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button className="agenda-jump" disabled={!page} onClick={() => openWeek(0)}>
                    {es ? 'Hoy' : 'Today'}
                  </button>
                  <button
                    className="agenda-jump"
                    disabled={page === totalWeeks - 1}
                    onClick={() => openWeek(totalWeeks - 1)}
                  >
                    <Bookmark size={14} />
                    {es ? 'Examen' : 'Exam day'}
                  </button>
                  <button
                    className="agenda-arrow"
                    aria-label={es ? 'Siguiente' : 'Next'}
                    disabled={page >= totalWeeks - 1}
                    onClick={() => openWeek(page + 1)}
                  >
                    <ChevronRight size={18} />
                  </button>
                </nav>
              </div>
              <div className="agenda-binding">
                <div className="agenda-spread" key={page}>
                  {[plan.days.slice(0, 4), plan.days.slice(4)].map((days, side) => (
                    <div className="agenda-leaf" key={side}>
                      <ol className="exam-days">
                        {days.map((d) => (
                          <li key={d.date} className="agenda-day">
                            <time dateTime={d.date} aria-current={d.date === today ? 'date' : undefined}>
                              <strong>{d.date.slice(-2)}</strong>
                              <span>{weekday.format(dateAtNoon(d.date))}</span>
                            </time>
                            <div className="agenda-entry">
                              {d.date === end && (
                                <span className="exam-ribbon">
                                  <Bookmark size={13} />
                                  {es ? 'Examen' : 'Exam day'}
                                </span>
                              )}
                              <span>
                                {d.reviews} {es ? 'repasos' : 'reviews'} · {d.newCards}{' '}
                                {es ? 'nuevas' : 'new'}
                              </span>
                              <div className="exam-track" aria-hidden="true">
                                <i style={{ width: (100 * d.reviews) / plan.capacity + '%' }} />
                                <b style={{ width: (100 * d.newCards) / plan.capacity + '%' }} />
                              </div>
                              {d.excess > 0 && (
                                <small className="agenda-ink">
                                  +{d.excess} {es ? 'sobre el cupo' : 'over capacity'}
                                </small>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                      {side === 1 && (
                        <div className="agenda-total">
                          <Feather size={21} />
                          <span>{es ? 'Total de la semana' : 'Weekly total'}</span>
                          <strong>
                            {plan.days.reduce((n, d) => n + d.reviews + d.newCards, 0)}{' '}
                            {es ? 'fichas' : 'cards'}
                          </strong>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              <p role="status" className="agenda-capacity">
                <strong>{plan.capacity}</strong>{' '}
                {es ? 'tarjetas por día como máximo' : 'cards per day at your pace'} ·{' '}
                {plan.remaining
                  ? (es ? 'Quedarían pendientes' : 'Remaining by exam day') + ' ' + plan.remaining
                  : es
                    ? 'El material previsto cabe en el plan'
                    : 'The projected material fits'}
              </p>
              <details className="agenda-method">
                <summary>{es ? 'Cómo se reparte la carga' : 'How the workload is calculated'}</summary>
                <p>
                  {es
                    ? 'Los repasos vencidos y los programados tienen prioridad. Las fichas nuevas se reparten entre los días restantes. La anotación en el margen indica cuántas fichas superarían tu tiempo disponible ese día.'
                    : 'Overdue and scheduled reviews come first. New cards are spread across the remaining days. The margin note shows how many cards would exceed your available time that day.'}
                  {!pace &&
                    (es
                      ? ' Estimación inicial de 30 s por tarjeta.'
                      : ' Initial estimate of 30 seconds per card.')}
                </p>
              </details>
            </>
          ) : (
            <p>{es ? 'Calculando…' : 'Calculating…'}</p>
          )}
        </section>
      </div>
    </>
  )
}
