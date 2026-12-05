import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  ArrowLeft,
  BookmarkMinus,
  ChevronDown,
  Clock3,
  Layers2,
  MoreHorizontal,
  Pause,
  Pencil,
  RotateCcw,
} from 'lucide-react'
import { playStudioCue } from '../engine/studioSound'
import { catalogueTitle } from '../engine/cardExcerpt'
import { readDiagram } from '../engine/diagram'
import { pdfSource } from '../engine/pdfSource'
import { forgetSession, readSession, saveSession, type SessionReview } from '../engine/sessionMemory'
import { db } from '../db/client'
import type { Deck, Grade, StudyCard } from '../db/types'
import { previewIntervals } from '../engine/fsrsScheduler'
import { ActiveClock, prepareStudyQueue } from '../engine/studySession'
import { CardFaces } from './studyCommon'
import { useStudyFaces } from './useStudyFaces'
import TurningCard from './TurningCard'
import StudySummary from './StudySummary'
import { useRatingHints } from './useRatingHints'
import { readStudyPreference, writeStudyPreference } from '../engine/studyPreferences'
import StudyPageTurn, { printLeaf, type PrintedLeaf } from './StudyPageTurn'
import PaperPicker from './PaperPicker'
import BookCoverTurn from './BookCoverTurn'
import { deckTone } from './DeckTree'
import type { DeckOption, Language } from './studyCommon'

import type { RoomRain } from './useRoomRain'
const ReadingRoom = lazy(() => import('./ReadingRoom'))
const PdfSourceDialog = lazy(() => import('./PdfSourceDialog'))
const CardEditorModal = lazy(() => import('./CardEditorModal'))

interface Props {
  openingDeck?: Deck
  roomRain?: RoomRain
  requestedCard?: string
  roomPracticeId?: string
  onReadMarkedCard: (id: string) => void
  onContinueDeck: (id: string) => void
  lang: Language
  deckId?: string
  deckName?: string
  decks?: DeckOption[]
  cram?: boolean
  filter?: string
  path: string
  minutes?: number
  practice?: boolean
  onPractice: (ids: string[]) => void
  version: number
  onExit: () => void
}
export default function StudyStage({
  lang,
  deckId,
  roomRain,
  requestedCard, roomPracticeId, onReadMarkedCard, onContinueDeck,
  openingDeck,
  deckName,
  decks = [],
  cram = false,
  filter,
  path,
  minutes = 0,
  practice = false,
  onPractice,
  version,
  onExit,
}: Props) {
  const es = lang === 'es'
  const [resume] = useState(() => roomPracticeId ? undefined : readSession(path))
  const [markedDeck, setMarkedDeck] = useState('')
  const openMarkedPractice = useEffectEvent(onReadMarkedCard)
  const slot = useRef<HTMLDivElement>(null)
  const [departing, setDeparting] = useState<PrintedLeaf | null>(null)
  const finishPage = useCallback(() => setDeparting(null), [])
  const [bookOpening, setBookOpening] = useState(() =>
    Boolean(
      openingDeck &&
      !resume?.cardId &&
      document.documentElement.dataset.motion !== 'reduce' &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    ),
  )
  const lastCheckpoint = useRef(resume?.saved)
  const openingCheckpoint = useRef(true)
  const [checkpointFailed, setCheckpointFailed] = useState(false)
  const [target, setTarget] = useState(resume?.target ?? minutes * 60000)
  const [paused, setPaused] = useState(requestedCard ? false : (resume?.paused ?? false))
  const [finished, setFinished] = useState(false)
  const { showRatingHints, recordRating } = useRatingHints()
  const restoreTime = useRef<{ id: string; elapsed: number } | null>(null)
  const [queue, setQueue] = useState<StudyCard[]>([])
  const [loading, setLoading] = useState(true)
  const [revealed, setRevealed] = useState(false)
  const [reviews, setReviews] = useState<SessionReview[]>([])
  const [busy, setBusy] = useState(false)
  const [editorId, setEditorId] = useState('')
  const [showSource, setShowSource] = useState(false)
  const [more, setMore] = useState(false)
  const [info, setInfo] = useState(false)
  const [leech, setLeech] = useState<{ noteId: string; logId: string } | null>(null)
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState(0)
  const [serif, setSerif] = useState(() => readStudyPreference('deckforge-study-font') !== 'sans')
  const [large, setLarge] = useState(() => readStudyPreference('deckforge-study-size') === 'large')
  const menu = useRef<HTMLDivElement>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  const recheckAt = useRef(0)
  const reconciledVersion = useRef(version)
  const buriedInCram = useRef(new Set<string>(resume?.buried))
  const [error, setError] = useState('')
  const [nextDue, setNextDue] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [sessionTime] = useState(() => new ActiveClock())
  const [cardTime] = useState(() => new ActiveClock())
  const lock = useRef(false)
  const mounted = useRef(true)
  const [current] = queue
  const keepSiblings = cram || current?.bury_siblings === false
  const next = useMemo(
    () => keepSiblings ? queue[1] : queue.find((card) => card.note_id !== current?.note_id),
    [queue, keepSiblings, current?.note_id],
  )
  const startedAt = useMemo(() => new Date().toISOString(), [current?.id, current?.updated_at])
  const intervals = useMemo(
    () => (current && !cram ? previewIntervals(current, startedAt) : undefined),
    [current, startedAt, cram],
  )
  const labels = es ? ['Otra vez', 'Difícil', 'Bien', 'Fácil'] : ['Again', 'Hard', 'Good', 'Easy']
  const faces = useStudyFaces(current, next, setError)
  useEffect(() => {
    if (revealed || paused || finished || (!current && !busy)) setDeparting(null)
  }, [revealed, paused, finished, current?.id, busy])
  const name = deckName || (es ? 'Todos los mazos' : 'All decks')
  const activeDeckName = decks.find((deck) => deck.id === current?.deck_id)?.name ?? name

  const roomPlace = useMemo(() => roomRain && current ? {
    deckId: current.deck_id, deckName: activeDeckName, cardId: current.id,
    scope: roomPracticeId ? current.deck_id : (deckId ?? ''), title: catalogueTitle(current, es).slice(0, 180),
  } : undefined, [Boolean(roomRain), current, activeDeckName, roomPracticeId, deckId, es])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const readQueue = useCallback(async () => {
    if (cram) {
      const cards = practice
        ? await db.studyCards(roomPracticeId ? [roomPracticeId] : (resume?.selection ?? []))
        : await db.queue(deckId, true, filter)
      return cards.filter((card) => !buriedInCram.current.has(card.id))
    }
    const result = await db.studyQueue(deckId)
    recheckAt.current = Date.parse(result.recheckAt)
    return minutes ? result.cards.sort((a, b) => Number(a.state === 0) - Number(b.state === 0)) : result.cards
  }, [deckId, cram, filter, practice, resume, minutes, roomPracticeId])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    readQueue()
      .then((cards) => {
        if (!active) return
        const available = prepareStudyQueue(
          cards,
          requestedCard ?? resume?.cardId,
          cram ? resume?.reviews : undefined,
        )
        const first = available[0]
        if (requestedCard && first?.id !== requestedCard) {
          active = false
          openMarkedPractice(requestedCard)
          return
        }
        if (roomPracticeId && first) setMarkedDeck(first.deck_id)
        setQueue(available)
        const resumingCard = first !== undefined && resume !== undefined && first.id === resume.cardId
        setRevealed(resumingCard && resume.revealed && first.note.content_hash === resume.cardVersion)
        setReviews(resume?.reviews ?? [])
        setProgress(resume?.progress ?? 0)
        sessionTime.reset(resume?.elapsed ?? 0)
        restoreTime.current = resumingCard ? { id: first.id, elapsed: resume.cardElapsed } : null
      })
      .catch((err) => {
        if (active) setError(String(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [readQueue, retry, requestedCard, roomPracticeId])

  useLayoutEffect(() => {
    const saved = restoreTime.current
    cardTime.reset(saved && saved.id === current?.id ? saved.elapsed : 0)
    restoreTime.current = null
  }, [cardTime, current?.id, current?.updated_at])

  useLayoutEffect(() => {
    function sync() {
      const reading = Boolean(current) && !paused && !finished && document.visibilityState !== 'hidden'
      cardTime.setRunning(reading)
      sessionTime.setRunning(reading)
    }
    sync()
    if (!current || finished) setDuration(sessionTime.elapsed())
    document.addEventListener('visibilitychange', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      cardTime.setRunning(false)
      sessionTime.setRunning(false)
    }
  }, [current?.id, current?.updated_at, paused, finished])
  useEffect(() => {
    setMore(false)
    setInfo(false)
  }, [current?.id])
  useEffect(() => {
    if (loading || current || busy || cram) return
    let active = true
    db.nextDue(deckId)
      .then((value) => {
        if (active) setNextDue(value)
      })
      .catch((err) => {
        if (active) setError(String(err))
      })
    return () => {
      active = false
    }
  }, [loading, current, busy, deckId, cram])

  const checkpoint = useEffectEvent((passive = false) => {
    if (roomPracticeId || loading || busy || lock.current || error) return
    const saved = readSession(path)
    // An idle tab closing must not replace progress made in a different tab.
    if (passive && saved?.saved !== lastCheckpoint.current) return
    if (openingCheckpoint.current) {
      openingCheckpoint.current = false
      if (current && resume?.cardId === current.id && saved?.saved === resume.saved) return
    }
    try {
      if (!current || finished) {
        forgetSession(path)
        lastCheckpoint.current = undefined
        setCheckpointFailed(false)
        return
      }
      const stamp = Math.max(Date.now(), (saved?.saved ?? 0) + 1)
      saveSession({
        path,
        name,
        cardId: current.id,
        cardVersion: current.note.content_hash,
        revealed,
        remaining: queue.length,
        reviews,
        elapsed: sessionTime.elapsed(),
        cardElapsed: cardTime.elapsed(),
        progress,
        buried: [...buriedInCram.current],
        selection: resume?.selection,
        target,
        paused,
        saved: stamp,
      })
      lastCheckpoint.current = stamp
      setCheckpointFailed(false)
    } catch {
      setCheckpointFailed(true)
    }
  })
  useEffect(() => {
    checkpoint()
  }, [loading, busy, current, revealed, reviews, queue, progress, paused, finished, target])
  useEffect(() => {
    const save = () => checkpoint(true)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') save()
    }, 15000)
    window.addEventListener('pagehide', save)
    window.addEventListener('hashchange', save)
    document.addEventListener('visibilitychange', save)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('pagehide', save)
      window.removeEventListener('hashchange', save)
      document.removeEventListener('visibilitychange', save)
    }
  }, [])

  function acquire() {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setMore(false)
    setError('')
    return true
  }
  function release() {
    lock.current = false
    if (mounted.current) setBusy(false)
  }

  async function rate(grade: Grade) {
    if (paused || finished || !current || !faces || !revealed || !acquire()) return
    const previousQueue = queue
    const elapsed = cardTime.elapsed()
    const timeUp = target > 0 && sessionTime.elapsed() >= target
    const remaining = keepSiblings ? queue.slice(1) : queue.filter((card) => card.note_id !== current.note_id)
    setDeparting(printLeaf(slot.current, current.id))
    setRevealed(false)
    setQueue(remaining)
    try {
      const result = cram ? undefined : await db.grade(current.id, grade, startedAt, elapsed).catch((err) => {
        if (mounted.current) {
          restoreTime.current = { id: current.id, elapsed }
          setDeparting(null)
          setQueue(previousQueue)
          setRevealed(true)
        }
        throw err
      })
      if (!mounted.current) return
      const done = reviews.length + 1
      setReviews((previous) => [
        ...previous,
        { cardId: current.id, grade, logId: result?.logId, previousProgress: progress },
      ])
      recordRating()
      if (result?.leech) setLeech({ noteId: current.note_id, logId: result.logId })
      let pending = remaining
      if (result) {
        recheckAt.current = Math.min(recheckAt.current, Date.parse(result.due))
        // Refill daily slots freed by buried siblings, and include newly due learning cards.
        if (
          result.leech ||
          !remaining.length ||
          remaining.length < queue.length - 1 ||
          Date.now() >= recheckAt.current
        ) {
          try {
            pending = await readQueue()
            if (!mounted.current) return
            if (pending[0]?.id !== remaining[0]?.id) setRevealed(false)
            setQueue(pending)
          } catch (err) {
            if (mounted.current) setError(String(err))
          }
        }
      }
      if (mounted.current) playStudioCue(pending.length ? 'stamp' : 'chime')
      if (mounted.current && timeUp && pending.length) setPaused(true)
      if (mounted.current) setProgress((value) => Math.max(value, done / (done + pending.length)))
    } catch (err) {
      if (mounted.current) setError(String(err))
    } finally {
      release()
    }
  }

  async function undo() {
    const last = reviews.at(-1)
    if (!last || paused || finished || !acquire()) return
    try {
      if (last.logId && !(await db.undo(last.logId)))
        throw new Error(es ? 'Ese repaso ya no se puede deshacer.' : 'This review can no longer be undone.')
      const updated = cram ? queue : await readQueue()
      if (!mounted.current) return
      const restored =
        updated.find((card) => card.id === last.cardId) ?? (await db.studyCards([last.cardId]))[0]
      if (!restored)
        throw Error(es ? 'La tarjeta ya no está disponible.' : 'The card is no longer available.')
      setDeparting(current ? printLeaf(slot.current, current.id, true) : null)
      setReviews((previous) => previous.slice(0, -1))
      setQueue([restored, ...updated.filter((card) => card.id !== last.cardId)])
      setRevealed(false)
      setProgress(last.previousProgress)
      if (leech?.logId === last.logId) setLeech(null)
    } catch (err) {
      if (mounted.current) setError(String(err))
    } finally {
      release()
    }
  }

  async function changeCard(action: 'suspend' | 'bury') {
    if (!current || !acquire()) return
    try {
      if (action === 'suspend') await db.suspend(current.id, true)
      else {
        await db.bury(current.id)
        if (cram) buriedInCram.current.add(current.id)
      }
      const updated = cram ? queue.slice(1) : await readQueue()
      if (mounted.current) {
        setDeparting(printLeaf(slot.current, current.id))
        setQueue(updated)
        setRevealed(false)
      }
    } catch (err) {
      if (mounted.current) setError(String(err))
    } finally {
      release()
    }
  }
  async function reconcile() {
    if (!acquire()) return
    try {
      const updated = await readQueue()
      if (!mounted.current) return
      setQueue(prepareStudyQueue(updated, current?.id, cram ? reviews : undefined))
      setRevealed(false)
    } catch (err) {
      if (mounted.current) setError(String(err))
    } finally {
      release()
    }
  }

  const reconcileExternalEdit = useEffectEvent(reconcile)
  useEffect(() => {
    if (loading || busy || lock.current || reconciledVersion.current === version) return
    reconciledVersion.current = version
    void reconcileExternalEdit()
  }, [loading, busy, version])

  useEffect(() => {
    if (!more) return
    function outside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setMore(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [more])

  const keydown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape' && more && !document.querySelector('dialog[open]')) {
      event.preventDefault()
      setMore(false)
      moreButton.current?.focus()
      return
    }
    if (
      paused ||
      finished ||
      event.defaultPrevented ||
      event.repeat ||
      document.querySelector('dialog[open]') ||
      editorId ||
      (event.target instanceof HTMLElement &&
        (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)))
    )
      return
    const key = event.key.toLowerCase()
    if (key === 'z' && !event.altKey && !event.shiftKey) {
      event.preventDefault()
      void undo()
      return
    }
    if (event.altKey || event.metaKey || event.ctrlKey) return
    if ((event.code === 'Space' || key === 'enter') && current && !revealed && faces) {
      if (
        event.target instanceof Element &&
        event.target.closest('button,a,summary,audio,video,[role=button]')
      )
        return
      event.preventDefault()
      setRevealed(true)
    }
    if (/^[1-4]$/.test(key) && revealed) {
      event.preventDefault()
      void rate(Number(key) as Grade)
    }
    if (key === 'e' && current && !lock.current) {
      event.preventDefault()
      setEditorId(current.note_id)
    }
    if (current && !lock.current && ['b', 's', 'i'].includes(key)) {
      event.preventDefault()
      if (key === 'i') setInfo((value) => !value)
      else void changeCard(key === 'b' ? 'bury' : 'suspend')
    }
  })
  useEffect(() => {
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [])

  const total = queue.length + reviews.length
  const counts = useMemo(() => {
    const pending = [0, 0, 0]
    for (const card of queue) pending[card.state === 0 ? 0 : card.state === 2 ? 2 : 1]++
    return pending
  }, [queue])
  const source = pdfSource(current?.note.source_ref)
  return (
    <section
      className="df-study"
      data-room={Boolean(roomRain)}
      data-serif={serif}
      data-large={large}
      aria-label={es ? 'Sesión de estudio' : 'Study session'}
    >
      <header className="df-study-bar">
        <button
          className="df-exit"
          onClick={() => {
            checkpoint(true)
            onExit()
          }}
          disabled={busy}
        >
          <ArrowLeft size={17} />
          {es ? 'Salir' : 'Exit'}
        </button>
        <span className="df-breadcrumb">
          {name}
          {minutes > 0 && <small> · {minutes} min</small>}
        </span>
        <div className="df-mini-progress">
          <progress
            aria-label={es ? 'Progreso de la sesión' : 'Session progress'}
            value={!current && !busy && !loading && !error ? 1 : progress}
            max={1}
          />
          <span>
            {reviews.length} / {total}
          </span>
        </div>
        <div className="df-pending" aria-label={es ? 'Tarjetas pendientes' : 'Remaining cards'}>
          {(es ? ['Nuevas', 'Aprendiendo', 'Repasos'] : ['New', 'Learning', 'Reviews']).map(
            (label, index) => (
              <span key={label}>
                <i aria-hidden="true" />
                {counts[index]} {label}
              </span>
            ),
          )}
        </div>
        <button
          className="df-action"
          disabled={!reviews.length || busy || paused || finished}
          onClick={() => void undo()}
          title={es ? 'Deshacer (Z)' : 'Undo (Z)'}
        >
          <RotateCcw size={16} />
          <span>{es ? 'Deshacer' : 'Undo'}</span>
          <kbd>Z</kbd>
        </button>
        <button
          className="df-action"
          disabled={!current || busy || finished || paused}
          onClick={() => current && setEditorId(current.note_id)}
          title={es ? 'Editar (E)' : 'Edit (E)'}
        >
          <Pencil size={16} />
          <span>{es ? 'Editar' : 'Edit'}</span>
          <kbd>E</kbd>
        </button>
        <div className="df-menu-anchor" ref={menu}>
          <button
            className="df-icon"
            aria-label={es ? 'Más opciones' : 'More options'}
            disabled={!current || busy || finished || paused}
            ref={moreButton}
            aria-expanded={more}
            onClick={() => setMore(!more)}
          >
            <MoreHorizontal size={19} />
          </button>
          {more && (
            <div className="df-menu">
              <button onClick={() => void changeCard('suspend')}>
                <Pause size={15} />
                {es ? 'Suspender tarjeta' : 'Suspend card'} <kbd>S</kbd>
              </button>
              <button onClick={() => void changeCard('bury')}>
                <BookmarkMinus size={15} />
                {es ? 'Enterrar hasta mañana' : 'Bury until tomorrow'} <kbd>B</kbd>
              </button>
              <button
                onClick={() => {
                  setInfo(!info)
                  setMore(false)
                }}
              >
                <Clock3 size={15} />
                {es ? 'Datos FSRS' : 'Scheduling details'} <kbd>I</kbd>
              </button>
              <label>
                {es ? 'Fuente' : 'Font'}
                <select
                  value={serif ? 'serif' : 'sans'}
                  onChange={(e) => {
                    setSerif(e.target.value === 'serif')
                    writeStudyPreference('deckforge-study-font', e.target.value)
                  }}
                >
                  <option value="sans">Sans</option>
                  <option value="serif">Serif</option>
                </select>
              </label>
              <label>
                {es ? 'Tamaño' : 'Text size'}
                <select
                  value={large ? 'large' : 'normal'}
                  onChange={(e) => {
                    setLarge(e.target.value === 'large')
                    writeStudyPreference('deckforge-study-size', e.target.value)
                  }}
                >
                  <option value="normal">Normal</option>
                  <option value="large">{es ? 'Grande' : 'Large'}</option>
                </select>
              </label>
              <PaperPicker lang={lang} />
            </div>
          )}
        </div>
      </header>
      <div className="df-stage-main">
        {roomRain && (
          <Suspense fallback={null}>
            <ReadingRoom lang={lang} rain={roomRain} place={roomPlace} />
          </Suspense>
        )}
        {checkpointFailed && (
          <p role="status">{es
            ? 'El navegador no ha podido guardar el punto de reanudación. Puedes seguir estudiando.'
            : 'The browser could not save your place. You can keep studying.'}</p>
        )}
        {error && (
          <div className="df-error" role="alert">
            {error}{' '}
            <button
              className="button"
              disabled={busy}
              onClick={() => {
                if (!current && !reviews.length) setRetry((value) => value + 1)
                else void reconcile()
              }}
            >
              {es ? 'Reintentar' : 'Retry'}
            </button>
          </div>
        )}
        {leech && (
          <aside className="df-leech">
            <span role="status">
              {es ? 'Tarjeta difícil marcada para revisión.' : 'Difficult card flagged for review.'}
            </span>
            <button className="button" disabled={busy} onClick={() => setEditorId(leech.noteId)}>
              {es ? 'Editar tarjeta' : 'Edit card'}
            </button>
            <button
              className="df-icon"
              aria-label={es ? 'Cerrar aviso' : 'Dismiss notice'}
              onClick={() => setLeech(null)}
            >
              ×
            </button>
          </aside>
        )}
        {loading || (busy && !current) ? (
          <p role="status">{es ? 'Cargando sesión…' : 'Loading session…'}</p>
        ) : paused && current && !finished ? (
          <article className="df-study-card df-complete">
            <Clock3 size={28} />
            <h2>{es ? 'Has cumplido tu tiempo' : 'Time goal reached'}</h2>
            <p>
              {reviews.length} {es ? 'repasos completados' : 'reviews completed'}
            </p>
            <button
              className="button primary"
              onClick={() => {
                setPaused(false)
                setFinished(true)
              }}
            >
              {es ? 'Terminar sesión' : 'Finish session'}
            </button>
            <button
              className="button"
              onClick={() => {
                setTarget(0)
                setPaused(false)
              }}
            >
              {es ? 'Seguir estudiando' : 'Keep studying'}
            </button>
          </article>
        ) : current && !finished ? (
          <>
            <div ref={slot} className={'study-card-slot ' + (openingDeck ? deckTone(openingDeck) : '')}>
              <TurningCard
                key={current.id}
                className="df-study-card catalogue-card"
                revealed={revealed}
                fold={faces && !revealed ? {
                  label: es ? 'Girar desde la esquina' : 'Turn from the corner',
                  turn: () => setRevealed(true),
                } : undefined}
                onClick={(event) => {
                  if (
                    !revealed &&
                    faces &&
                    !(event.target as HTMLElement).closest('button,a,audio,video,details')
                  )
                    setRevealed(true)
                }}
              >
                {(showBack) => (
                  <>
                    <div className="df-card-meta">
                      <span>
                        <Layers2 size={16} />
                        {activeDeckName}
                      </span>
                      <span>
                        {readDiagram(current.note.source_ref)
                          ? es
                            ? 'Diagrama'
                            : 'Diagram'
                          : current.note.note_type === 'cloze'
                            ? 'Cloze'
                            : current.note.note_type === 'reversed' && current.ordinal === 1
                              ? es
                                ? 'Invertida'
                                : 'Reversed'
                              : es
                                ? 'Básica'
                                : 'Basic'}
                      </span>
                    </div>
                    {faces ? (
                      <CardFaces faces={faces} revealed={showBack} lang={lang} />
                    ) : (
                      <p role="status">{es ? 'Cargando tarjeta…' : 'Loading card…'}</p>
                    )}
                    {showBack && source && (
                      <button className="button source-link" onClick={() => setShowSource(true)}>
                        {es ? 'Ver en mis apuntes' : 'View in my notes'} · {source.pages.join(', ')}
                      </button>
                    )}
                    <footer className="df-card-foot">
                      <span>{showBack ? (es ? 'Reverso' : 'Back') : es ? 'Anverso' : 'Front'}</span>
                      {current.note.tags.length > 0 && (
                        <div className="df-study-tags">
                          {current.note.tags.map((tag) => (
                            <span key={tag}>#{tag}</span>
                          ))}
                        </div>
                      )}
                    </footer>
                  </>
                )}
              </TurningCard>
              {departing && departing.from !== current.id && !revealed && (
                <StudyPageTurn key={'turn-' + current.id} leaf={departing} onDone={finishPage} />
              )}
              {bookOpening && openingDeck && (
                <BookCoverTurn name={openingDeck.name} onFinish={() => setBookOpening(false)} />
              )}
            </div>
            {info && (
              <p className="df-schedule">
                FSRS · {es ? 'Estabilidad' : 'Stability'} {current.stability.toFixed(2)} d ·{' '}
                {es ? 'Dificultad' : 'Difficulty'} {current.difficulty.toFixed(2)} · {current.reps}{' '}
                {es ? 'repasos' : 'reviews'}
              </p>
            )}
            <div className="df-grading">
              {revealed && showRatingHints && (
                <p className="rating-help">
                  {es
                    ? 'Otra vez si la olvidaste · Difícil si la recordaste con esfuerzo · Bien si la recordaste · Fácil si fue inmediato'
                    : 'Again if forgotten · Hard if recalled with effort · Good if remembered · Easy if immediate'}
                </p>
              )}
              {reviews.length > 0 && (
                <button className="thumb-undo text-button" disabled={busy} onClick={() => void undo()}>
                  <RotateCcw size={15} />
                  {es ? 'Deshacer' : 'Undo'}
                </button>
              )}
              {revealed ? (
                <div className="df-ratings">
                  {([1, 2, 3, 4] as const).map((grade) => (
                    <button
                      key={grade}
                      className={'df-grade grade-' + grade}
                      disabled={busy}
                      onClick={() => void rate(grade)}
                    >
                      <span>
                        <kbd>{grade}</kbd>
                        {labels[grade - 1]}
                      </span>
                      {intervals && <small>{intervals[grade]}</small>}
                    </button>
                  ))}
                </div>
              ) : (
                <button className="df-reveal" disabled={!faces} onClick={() => setRevealed(true)}>
                  {es ? 'Mostrar respuesta' : 'Show answer'}
                  <kbd>{es ? 'Espacio' : 'Space'}</kbd>
                  <ChevronDown size={16} />
                </button>
              )}
            </div>
          </>
        ) : (
          !error && (
            <StudySummary
              lang={lang}
              reviews={reviews}
              duration={duration}
              nextDue={nextDue}
              roomPractice={Boolean(roomPracticeId)}
              inReadingRoom={Boolean(roomRain)}
              onPractice={practice ? undefined : onPractice}
              onContinueDeck={roomPracticeId && markedDeck ? () => onContinueDeck(markedDeck) : undefined}
              onExit={onExit}
            />
          )
        )}
      </div>
      {showSource && source && current && (
        <Suspense fallback={null}>
          <PdfSourceDialog
            source={source}
            note={current.note}
            lang={lang}
            onClose={() => setShowSource(false)}
            onLinked={(note) =>
              setQueue((cards) => cards.map((c) => (c.note_id === note.id ? { ...c, note } : c)))
            }
          />
        </Suspense>
      )}
      {editorId && (
        <Suspense fallback={null}>
          <CardEditorModal
            lang={lang}
            decks={decks}
            noteId={editorId}
            onClose={() => setEditorId('')}
            onSaved={() => {
              setEditorId('')
              void reconcile()
            }}
          />
        </Suspense>
      )}
    </section>
  )
}
