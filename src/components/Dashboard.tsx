import { useId, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  LampDesk,
  Rows3,
  Columns3,
  Box,
  Braces,
  X,
  CheckCheck,
  ChevronRight,
  Layers2,
  Play,
  Plus,
  Radical,
} from 'lucide-react'
import type { Deck, Library, StudyStats } from '../db/types'
import { translator, type Language } from '../i18n/strings'
import { cardsInTime, lastSession } from '../engine/sessionMemory'
import { latestDraft } from '../engine/editorDraft'
import { DeckBookmark, useDeckBookmarks } from './DeckBookmark'
import HomeDeckGuide from './HomeDeckGuide'
import DailyStack from './DailyStack'
import TurningCard from './TurningCard'
import { deckTone } from './DeckTree'
import '../styles/desk.css'

export function localDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

export default function Dashboard({
  library,
  onChange,
  stats,
  lang,
  study,
  practice,
  importDeck,
  editDraft,
  preloadStudy,
  browse,
  openDeck,
  openRoom,
  newDeck,
  openStats,
  newCard,
}: {
  onChange: () => void
  library: Library | null
  stats: StudyStats | null
  lang: Language
  practice: (id: string) => void
  study: (id?: string, minutes?: number) => void
  importDeck: () => void
  editDraft: (noteId?: string, draftId?: string) => void
  preloadStudy: () => void
  browse: () => void
  openRoom: () => void
  openDeck: (id: string) => void
  newDeck: () => void
  openStats: () => void
  newCard: () => void
}) {
  const es = lang === 'es'
  const markedIds = useDeckBookmarks()
  const [onlyMarked, setOnlyMarked] = useState(false)
  const [shelf, setShelf] = useState(() => localStorage.getItem('deckforge-library-layout') !== 'list')
  const [minutes, setMinutes] = useState(0)
  const [intro, setIntro] = useState(() => (localStorage.getItem('deckforge-first-card') ? 3 : 0))
  const resume = lastSession()
  const draft = latestDraft()
  const t = translator(lang)
  const decks = library?.decks ?? []
  const due = decks.reduce((n, d) => n + d.due, 0)
  const fresh = decks.reduce((n, d) => n + d.new_count, 0)
  const ordered = [...decks].sort(
    (a, b) =>
      ['systems', 'code', 'math', 'custom'].indexOf(deckTone(a)) -
      ['systems', 'code', 'math', 'custom'].indexOf(deckTone(b)),
  )
  const marked = ordered.filter((d) => markedIds.includes(d.id))
  const visibleDecks = onlyMarked && marked.length ? marked : ordered
  const dates = useMemo(
    () => ({
      full: new Intl.DateTimeFormat(lang, { dateStyle: 'full' }),
      weekday: new Intl.DateTimeFormat(lang, { weekday: 'short' }),
    }),
    [lang],
  )
  const now = new Date()
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now)
    date.setDate(now.getDate() + i - 6)
    return { date, count: stats?.days.find((day) => day.date === localDate(date))?.count ?? 0 }
  })
  const totalWeek = week.reduce((n, d) => n + d.count, 0)
  return (
    <div className="desk">
      <div className="page-title desk-heading">
        <div>
          <p className="date-line">
            <time dateTime={localDate(now)}>{dates.full.format(now)}</time>
          </p>
          <h1>{t('Study desk')}</h1>
        </div>
        <button className="button top-create" onClick={newCard} disabled={!library}>
          <Plus size={16} />
          {t('New card')}
        </button>
      </div>
      <HomeDeckGuide
        lang={lang}
        decks={decks}
        libraryReady={Boolean(library)}
        onChange={onChange}
        onOpen={openDeck}
        onStudy={study}
      />
      <section className="daily-panel">
        <div className="daily-body">
          <h2>{library && !due && !fresh ? t('No cards ready') : (es ? 'Repaso de hoy' : 'Today’s review')}</h2>
          <div className="due-line" style={{ visibility: library ? 'visible' : 'hidden' }}>
            <i className="dot due" />
            {due} {t('due')}
            <i className="dot fresh" />
            {fresh} {t('new')}
          </div>
          <div className="review-controls">
            {library && due + fresh > 0 && (
              <div
                className="time-choices"
                role="group"
                aria-label={es ? 'Tiempo disponible' : 'Available time'}
              >
                {[0, 5, 10, 20].map((n) => (
                  <button key={n} aria-pressed={minutes === n} onClick={() => setMinutes(n)}>
                    {n ? n + ' min' : es ? 'Sin límite' : 'No limit'}
                  </button>
                ))}
              </div>
            )}
            <button
              className="button primary study-cta"
              disabled={!library}
              onFocus={due + fresh ? preloadStudy : undefined}
              onMouseEnter={due + fresh ? preloadStudy : undefined}
              onClick={due + fresh ? () => study(undefined, minutes) : newCard}
            >
              {!library || due + fresh ? <Play size={14} fill="currentColor" /> : <Plus size={14} />}{' '}
              {t(!library || due + fresh ? 'Start studying' : 'Add a card')}
              <span className="time-estimate" role="status">
                {minutes > 0 && due + fresh > 0 && (
                  <>
                    ≈ {Math.min(due + fresh, cardsInTime(minutes, stats?.meanDurationMs ?? 0))}{' '}
                    {es ? 'tarjetas' : 'cards'}
                  </>
                )}
              </span>
            </button>
          </div>
        </div>
        <DailyStack es={es} decks={decks} deck={ordered.find((d) => d.due + d.new_count > 0)} practice={practice} />
        <button className="room-entry" onClick={openRoom}>
          <LampDesk size={17} />
          {t('Reading room')}
          <ArrowUpRight size={14} />
        </button>
      </section>
      {library && (resume || draft) && (
        <div className="studio-actions resume-actions">
          {resume && (
            <button
              className="button"
              onClick={() => {
                location.hash = resume.path
              }}
            >
              <Play size={15} />
              {es ? 'Continuar' : 'Continue'} {resume.name} · {resume.remaining} {es ? 'pendientes' : 'left'}
            </button>
          )}
          {draft && (
            <button className="button" onClick={() => editDraft(draft.noteId, draft.note.id)}>
              {es ? 'Continuar editando' : 'Continue editing'} ·{' '}
              {draft.note.front_md.slice(0, 42) || (es ? 'Borrador' : 'Draft')}
            </button>
          )}
        </div>
      )}
      <div className="desk-index">
        <section className="library-section">
          <div className="section-title">
            <h2>
              {t('Deck library')}
              {'\u00a0'}
              <small>{library ? decks.length : '…'}</small>
            </h2>
            <div className="library-actions">
              <button
                className="icon-btn layout-switch"
                aria-label={
                  shelf
                    ? es
                      ? 'Ver como lista'
                      : 'List view'
                    : es
                      ? 'Ver como estantería'
                      : 'Bookshelf view'
                }
                title={
                  shelf
                    ? es
                      ? 'Ver como lista'
                      : 'List view'
                    : es
                      ? 'Ver como estantería'
                      : 'Bookshelf view'
                }
                onClick={() => {
                  setShelf(!shelf)
                  localStorage.setItem('deckforge-library-layout', shelf ? 'list' : 'shelf')
                }}
              >
                {shelf ? <Rows3 size={16} /> : <Columns3 size={16} />}
              </button>
              <button className="text-button" onClick={newDeck} disabled={!library}>
                <Plus size={15} />
                {t('New deck')}
              </button>
            </div>
          </div>
          {library && !ordered.length && <p>{t('Create a deck to add your first card.')}</p>}
          {marked.length > 0 && (
            <div
              className="library-filter"
              role="group"
              aria-label={es ? 'Filtrar biblioteca' : 'Filter library'}
            >
              <button aria-pressed={!onlyMarked} onClick={() => setOnlyMarked(false)}>
                {es ? 'Todos' : 'All'} <small>{ordered.length}</small>
              </button>
              <button aria-pressed={onlyMarked} onClick={() => setOnlyMarked(true)}>
                {es ? 'Marcados' : 'Bookmarked'} <small>{marked.length}</small>
              </button>
            </div>
          )}
          <div className="deck-grid" data-layout={shelf ? 'shelf' : 'list'} aria-busy={!library}>
            {!library &&
              [0, 1, 2].map((n) => <div key={n} className="deck-placeholder" aria-hidden="true" />)}
            {visibleDecks.map((deck) => (
              <DeckTile
                key={deck.id}
                deck={deck}
                marked={markedIds.includes(deck.id)}
                lang={lang}
                open={() => openDeck(deck.id)}
                study={() => study(deck.id)}
              />
            ))}
          </div>
          <button className="browse-footer text-button" onClick={browse}>
            {t('Card browser')}
            <ChevronRight size={14} />
          </button>
        </section>
        <aside className="desk-margin">
          {library && intro < 3 && !library.reviewedToday && (
            <TurningCard className="panel first-card" revealed={intro > 0}>
              {(showBack) => (
                <>
                  <div>
                    <h2>{es ? 'Tu primera tarjeta' : 'Your first flashcard'}</h2>
                    {intro < 2 && (
                      <p>
                        {es ? '¿Qué mide la latencia de una petición?' : 'What does request latency measure?'}
                      </p>
                    )}
                    {showBack && intro === 1 && (
                      <p className="sample-answer">
                        {es
                          ? 'El tiempo que pasa desde el envío de la petición hasta la respuesta.'
                          : 'The time from sending a request to receiving its response.'}
                      </p>
                    )}
                    {intro === 2 && (
                      <p>
                        {es
                          ? 'Ya has practicado un repaso. Prepara tu propio material.'
                          : 'You’ve tried a review. Bring in your own material.'}
                      </p>
                    )}
                    <div className="studio-actions">
                      {!showBack ? (
                        <button className="button" onClick={() => setIntro(1)}>
                          {es ? 'Revelar ejemplo' : 'Reveal example'}
                        </button>
                      ) : intro === 1 ? (
                        (es
                          ? ['Otra vez', 'Difícil', 'Bien', 'Fácil']
                          : ['Again', 'Hard', 'Good', 'Easy']
                        ).map((label) => (
                          <button
                            className="button"
                            key={label}
                            onClick={() => {
                              localStorage.setItem('deckforge-first-card', 'done')
                              setIntro(2)
                            }}
                          >
                            {label}
                          </button>
                        ))
                      ) : (
                        <>
                          <button className="button primary" onClick={newDeck}>
                            {es ? 'Crear mi primer mazo' : 'Create my first deck'}
                          </button>
                          <button className="button" onClick={importDeck}>
                            {es ? 'Importar de Anki' : 'Import from Anki'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    aria-label={es ? 'Cerrar' : 'Dismiss'}
                    className="intro-dismiss icon-btn"
                    onClick={() => {
                      localStorage.setItem('deckforge-first-card', 'done')
                      setIntro(3)
                    }}
                  >
                    <X size={15} />
                  </button>
                </>
              )}
            </TurningCard>
          )}
          <div className="activity-section">
            <div className="section-title">
              <h2>{t('Study activity')}</h2>
              <button className="text-button" onClick={openStats}>
                {t('View statistics')}
                <ArrowUpRight size={15} />
              </button>
            </div>
            <div className="activity-panel">
              <div className="week-summary">
                <strong>{stats ? totalWeek : '—'}</strong>
                <span>{t('reviews this week')}</span>
              </div>
              <div className="week-days">
                {week.map(({ date, count }, i) => (
                  <div
                    key={i}
                    title={localDate(date) + ' · ' + count + ' ' + t('reviews')}
                    className={i === 6 ? 'current' : ''}
                  >
                    <span>{dates.weekday.format(date)}</span>
                    <b className={count ? 'reviewed' : ''}>
                      {count ? <CheckCheck size={14} /> : date.getDate()}
                    </b>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

function DeckTile({
  deck,
  marked,
  lang,
  open,
  study,
}: {
  deck: Deck
  marked: boolean
  lang: Language
  open: () => void
  study: () => void
}) {
  const t = translator(lang)
  const titleId = useId()
  const tone = deckTone(deck)
  const Icon = tone === 'systems' ? Box : tone === 'code' ? Braces : tone === 'math' ? Radical : Layers2
  return (
    <article className={'deck-tile ' + tone} aria-labelledby={titleId}>
      <div className="tile-icon">
        <Icon size={24} strokeWidth={1.6} />
      </div>
      <DeckBookmark id={deck.id} name={deck.name} marked={marked} lang={lang} />
      <button className="tile-name" id={titleId} onClick={open}>
        {deck.name}
      </button>
      {deck.description && <p className="tile-description">{deck.description}</p>}
      <div className="tile-meta">
        <div className="tile-count">
          {deck.total} {t(deck.total === 1 ? 'card' : 'cards')}
        </div>
        <div className="tile-bottom">
          <span>
            <i className="dot due" />
            {deck.due} {t('due')}
          </span>
          <span>
            <i className="dot fresh" />
            {deck.new_count} {t('new')}
          </span>
        </div>
      </div>
      <button
        className="tile-play"
        aria-describedby={titleId}
        aria-label={t('Study deck')}
        title={t('Study deck') + ' · ' + deck.name}
        onClick={study}
      >
        <Play size={15} />
      </button>
    </article>
  )
}
