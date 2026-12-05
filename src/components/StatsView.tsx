import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { Deck, StudyStats } from '../db/types'
import { translator, type Language, type Label } from '../i18n/strings'

import StudyLedger from './StudyLedger'

const maturityGroups = [
  ['new', 'New'],
  ['learning', 'Learning'],
  ['young', 'Young'],
  ['mature', 'Mature'],
  ['suspended', 'Suspended'],
] as const

interface Props {
  stats: StudyStats | null
  lang: Language
  decks: Deck[]
  deckId: string
  practice: (ids: string[]) => void
  onDeck: (id: string) => void
}

export default function StatsView({ stats, lang, decks, deckId, onDeck, practice }: Props) {
  const t = translator(lang)
  return (
    <div className="stats-view">
      <div className="page-title">
        <h1>{t('Statistics')}</h1>
        <select
          aria-label={t('Filter by deck')}
          value={deckId}
          onChange={(event) => onDeck(event.target.value)}
        >
          <option value="">{t('All decks')}</option>
          {decks.map((deck) => (
            <option key={deck.id} value={deck.id}>
              {deck.name}
            </option>
          ))}
        </select>
      </div>
      {stats ? (
        <><StudyLedger key={'ledger-' + deckId} stats={stats} lang={lang} deckId={deckId} practice={practice} /><StatsCharts key={deckId} stats={stats} lang={lang} /></>
      ) : (
        <p role="status">{t('Loading your workspace…')}</p>
      )}
    </div>
  )
}

function tooltipPosition(bounds: DOMRect) {
  return {
    x: Math.max(112, Math.min(innerWidth - 112, bounds.x + bounds.width / 2)),
    y: Math.max(44, bounds.top - 6),
  }
}

function useChartTooltip() {
  const [tip, setTip] = useState<{ label: string; x: number; y: number } | null>(null)
  const [active, setActive] = useState(0)
  const chart = useRef<SVGSVGElement>(null)
  const anchor = useRef<SVGElement | null>(null)
  const tipId = useId()
  const visible = tip !== null
  function show(node: SVGElement, index: number, label: string) {
    anchor.current = node
    setActive(index)
    setTip({ label, ...tooltipPosition(node.getBoundingClientRect()) })
  }
  useEffect(() => {
    if (!visible) return
    const hide = () => setTip(null)
    const outside = (e: PointerEvent) => {
      if (!chart.current?.contains(e.target as Node)) hide()
    }
    const reposition = () => {
      const bounds = anchor.current?.getBoundingClientRect()
      const clip = chart.current?.parentElement?.getBoundingClientRect()
      if (
        !bounds ||
        !clip ||
        bounds.bottom < 0 ||
        bounds.top > innerHeight ||
        bounds.right < clip.left ||
        bounds.left > clip.right
      ) {
        hide()
        return
      }
      setTip((current) => current && { ...current, ...tooltipPosition(bounds) })
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    }
  }, [visible])
  function cell(index: number, label: string, step: number, length: number) {
    const activate = (e: { currentTarget: SVGElement }) => show(e.currentTarget, index, label)
    return {
      tabIndex: active === index ? 0 : -1,
      'data-point': index,
      'aria-label': label,
      role: 'img',
      'aria-describedby': visible && active === index ? tipId : undefined,
      onMouseEnter: activate,
      onFocus: activate,
      onClick: activate,
      onBlur: () => setTip(null),
      onKeyDown: (event: KeyboardEvent<SVGElement>) => {
        if (event.key === 'Escape') {
          setTip(null)
          return
        }
        const offset = { ArrowRight: step, ArrowLeft: -step, ArrowDown: 1, ArrowUp: -1 }[event.key]
        if (offset === undefined) return
        event.preventDefault()
        const next = Math.max(0, Math.min(length - 1, index + offset))
        chart.current?.querySelector<SVGElement>(`[data-point="${next}"]`)?.focus()
      },
    }
  }
  return {
    chart,
    cell,
    onMouseLeave: () => {
      if (anchor.current !== document.activeElement) setTip(null)
    },
    tooltip: tip && (
      <div id={tipId} role="tooltip" className="chart-tooltip" style={{ left: tip.x, top: tip.y }}>
        {tip.label}
      </div>
    ),
  }
}

function StatsCharts({ stats, lang }: { stats: StudyStats; lang: Language }) {
  const t = translator(lang)
  const heat = useChartTooltip()
  const forecast = useChartTooltip()
  const dates = useMemo(
    () => ({
      month: new Intl.DateTimeFormat(lang, { month: 'short' }),
      weekday: new Intl.DateTimeFormat(lang, { weekday: 'short' }),
      day: new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }),
    }),
    [lang],
  )
  const days = useMemo(
    () =>
      stats.days.map((day) => {
        const date = new Date(day.date + 'T12:00:00')
        return {
          ...day,
          month: date.getDate() === 1 ? dates.month.format(date) : '',
          label: dates.day.format(date) + ' · ' + day.count + ' ' + translator(lang)('reviews'),
        }
      }),
    [stats.days, dates, lang],
  )
  const metrics: [Label, string, string][] = [
    ['Study streak', String(stats.streak), t('days')],
    [
      'Retention',
      stats.retention === null ? '—' : Math.round(stats.retention * 100) + '%',
      Math.round(stats.target * 100) + '% ' + t('target'),
    ],
    ['Mature', String(stats.maturity.mature), t('cards')],
    ['Average review', stats.meanDurationMs ? (stats.meanDurationMs / 1000).toFixed(1) + 's' : '—', ''],
  ]
  const offset = stats.days.length ? (new Date(stats.days[0].date + 'T12:00:00').getDay() + 6) % 7 : 0
  const peak = Math.max(1, ...stats.forecast.map((day) => day.learning + day.review))
  const total = Object.values(stats.maturity).reduce((sum, count) => sum + count, 0)
  return (
    <>
      <div className="metrics">
        {metrics.map(([label, value, unit]) => (
          <div key={label}>
            <span>{t(label)}</span>
            <strong>{value}</strong>
            <small>{unit}</small>
          </div>
        ))}
      </div>
      <section className="panel">
        <h2>{t('Activity over the past year')}</h2>
        <div className="heat-scroll">
          <svg
            className="year-chart"
            viewBox="0 0 733 110"
            ref={heat.chart}
            onMouseLeave={heat.onMouseLeave}
            role="group"
            aria-label={t('Activity over the past year')}
          >
            <desc>
              {stats.days.reduce((sum, day) => sum + day.count, 0)} {t('reviews')}
            </desc>
            {[0, 2, 4, 6].map((day) => (
              <text key={day} x="0" y={26 + day * 13}>
                {dates.weekday.format(new Date(2024, 0, 1 + day))}
              </text>
            ))}
            {days.map(
              (day, i) =>
                day.month &&
                i < stats.days.length - 7 && (
                  <text key={day.date} x={36 + Math.floor((i + offset) / 7) * 13} y="10">
                    {day.month}
                  </text>
                ),
            )}
            {days.map((day, i) => (
              <rect
                key={day.date}
                x={36 + Math.floor((i + offset) / 7) * 13}
                y={17 + ((i + offset) % 7) * 13}
                {...heat.cell(i, day.label, 7, stats.days.length)}
                width="10"
                height="10"
                rx="2"
                fill={
                  'var(--heat-' +
                  (day.count === 0 ? 0 : day.count < 5 ? 1 : day.count < 15 ? 2 : day.count < 30 ? 3 : 4) +
                  ')'
                }
              />
            ))}
          </svg>
        </div>
        {heat.tooltip}
        <div className="heat-key">
          {t('Less')}
          {[0, 1, 2, 3, 4].map((level) => (
            <i key={level} data-level={level} />
          ))}
          {t('More')}
        </div>
      </section>
      <section className="panel">
        <h2>{t('14-day forecast')}</h2>
        <div className="heat-scroll">
          <svg
            className="forecast-chart"
            ref={forecast.chart}
            onMouseLeave={forecast.onMouseLeave}
            role="group"
            aria-label={t('14-day forecast')}
            viewBox="0 0 700 126"
          >
            <desc>
              {stats.forecast.map((day) => day.date + ' · ' + (day.review + day.learning)).join(', ')}
            </desc>
            {stats.forecast.map((day, i) => {
              const review = (70 * day.review) / peak
              const learning = (70 * day.learning) / peak
              return (
                <g
                  key={day.date}
                  transform={'translate(' + (i * 50 + 25) + ',0)'}
                  {...forecast.cell(
                    i,
                    dates.day.format(new Date(day.date + 'T12:00:00')) +
                      ' · ' +
                      day.review +
                      ' ' +
                      t('Review') +
                      ' / ' +
                      day.learning +
                      ' ' +
                      t('Learning'),
                    1,
                    stats.forecast.length,
                  )}
                >
                  <rect x="-24" width="48" height="124" fill="transparent" />
                  <text y={84 - review - learning} textAnchor="middle">
                    {day.learning + day.review}
                  </text>
                  <rect
                    x="-13"
                    width="26"
                    y={92 - review - learning}
                    height={learning}
                    fill="var(--rate-good)"
                  />
                  <rect x="-13" width="26" y={92 - review} height={review} fill="var(--accent)" />
                  <path d="M-19 93h38" stroke="var(--border-strong)" />
                  <text y="117" textAnchor="middle">
                    {Number(day.date.slice(-2))}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
        {forecast.tooltip}
        <div className="chart-key">
          <span>
            <i className="dot fresh" />
            {t('Review')}
          </span>
          <span>
            <i className="dot due" />
            {t('Learning')}
          </span>
        </div>
      </section>
      <section className="panel">
        <h2>{t('Card maturity')}</h2>
        <div className="maturity-bar" aria-hidden="true">
          {maturityGroups.map(([key], i) => (
            <i
              key={key}
              style={{
                width: total ? (100 * stats.maturity[key]) / total + '%' : 0,
                background: 'var(--heat-' + (i === 4 ? 0 : i + 1) + ')',
              }}
            />
          ))}
        </div>
        <div className="maturity">
          {maturityGroups.map(([key, label]) => (
            <div key={key}>
              <span>{t(label)}</span>
              <b>{stats.maturity[key]}</b>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
