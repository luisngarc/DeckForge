import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  ArrowUpRight,
  Bookmark,
  BookOpen,
  CloudRain,
  NotebookPen,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react'
import type { Language } from '../i18n/strings'
import { freshTimer, remainingTime, restoreTimer, roomDurations, toggleTimer } from '../engine/roomTimer'
import {
  bookmarkSnapshot,
  finishSlip,
  parseBookmark,
  roomClockKey,
  roomNoteKey,
  startSlip,
  storeRoomClock,
  subscribeBookmark,
  updateSlip,
  type ReadingPlace,
} from '../engine/roomBookmark'
import { db } from '../db/client'
import ReadingGrove from './ReadingGrove'
import type { RoomRain } from './useRoomRain'
import '../styles/readingRoom.css'

type Props = {
  lang: Language
  rain: RoomRain
  decks?: { id: string; name: string }[]
  place?: ReadingPlace
  onStudy?: (deckId?: string) => void
  onResume?: (place: ReadingPlace) => void
}

function RoomClock({
  es,
  compact,
  rain,
  place,
}: {
  es: boolean
  compact: boolean
  rain: RoomRain
  place?: ReadingPlace
}) {
  const [timer, setTimer] = useState(() => restoreTimer(sessionStorage.getItem(roomClockKey)))
  const [now, setNow] = useState(Date.now)
  const left = remainingTime(timer, now)
  const running = timer.deadline !== null && left > 0
  useEffect(() => {
    storeRoomClock(timer)
  }, [timer])
  useEffect(() => {
    if (!running) return
    const refresh = () => setNow(Date.now())
    const id = window.setInterval(refresh, 500)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [running])
  useEffect(() => {
    if (running) updateSlip(place)
  }, [running, place])
  const seconds = Math.ceil(left / 1000)
  const display =
    String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
  const go = running
    ? es
      ? 'Pausar'
      : 'Pause'
    : left === timer.minutes * 60000 || !left
      ? es
        ? 'Iniciar'
        : 'Start'
      : es
        ? 'Continuar'
        : 'Resume'
  const label = es ? 'Temporizador de la sala' : 'Reading room timer'
  return (
    <section className={'room-clock' + (compact ? ' compact-clock' : '')} aria-label={label}>
      {!compact && (
        <div className="clock-modes" role="group" aria-label={es ? 'Duración del bloque' : 'Block length'}>
          {roomDurations.map((n) => (
            <button
              key={n}
              aria-pressed={timer.minutes === n}
              disabled={running && timer.minutes !== n}
              onClick={() => {
                if (n !== timer.minutes) setTimer(freshTimer(n))
              }}
            >
              {n === 5 ? (es ? 'Descanso · 5 min' : 'Break · 5 min') : n + ' min'}
            </button>
          ))}
        </div>
      )}
      {!compact && (
        <ReadingGrove
          es={es}
          resting={timer.minutes === 5}
          progress={1 - (timer.stoppedAtRemaining ?? left) / (timer.minutes * 60000)}
        />
      )}
      <div className="clock-face" role="timer" aria-label={label} aria-live="off">
        {display}
      </div>
      <div className="clock-actions">
        <button
          className="clock-start"
          onClick={() => {
            const time = Date.now()
            finishSlip(timer, time)
            if (
              timer.minutes !== 5 &&
              (!remainingTime(timer, time) ||
                (timer.deadline === null && timer.remaining === timer.minutes * 60000))
            )
              startSlip(place)
            setNow(time)
            setTimer((t) => toggleTimer(t, time))
          }}
        >
          {running ? <Pause size={15} /> : <Play size={15} />} {go}
        </button>
        <button
          className="clock-reset"
          aria-label={es ? 'Reiniciar temporizador' : 'Reset timer'}
          title={es ? 'Reiniciar temporizador' : 'Reset timer'}
          onClick={() => setTimer(freshTimer(timer.minutes))}
        >
          <RotateCcw size={16} />
        </button>
        <button className="rain-switch" aria-pressed={rain.playing} onClick={() => void rain.toggle()}>
          <CloudRain size={17} />
          {es ? 'Lluvia' : 'Rain'}
        </button>
        {timer.minutes !== 5 && left > 0 && (running || left < timer.minutes * 60000) && (
          <button
            className="clock-finish"
            onClick={() => {
              const time = Date.now()
              const done = {
                ...timer,
                remaining: 0,
                deadline: time,
                stoppedAtRemaining: remainingTime(timer, time),
              }
              finishSlip(done, time)
              setNow(time)
              setTimer(done)
            }}
          >
            <Bookmark size={15} />
            {es ? 'Terminar bloque' : 'Finish block'}
          </button>
        )}
      </div>
      <span role="status" className="clock-message">
        {rain.failed
          ? es
            ? 'No se pudo reproducir la lluvia.'
            : 'Rain could not play.'
          : seconds === 0
            ? es
              ? 'Bloque terminado.'
              : 'Block complete.'
            : ''}
      </span>
    </section>
  )
}

function Notebook({ es }: { es: boolean }) {
  const [value, setValue] = useState(() => localStorage.getItem(roomNoteKey) ?? '')
  const [saved, setSaved] = useState(true)
  return (
    <section className="room-notebook">
      <h2>
        <NotebookPen size={20} />
        <label htmlFor="reading-note">{es ? 'Cuaderno de sala' : 'Reading notebook'}</label>
      </h2>
      <textarea
        id="reading-note"
        value={value}
        rows={4}
        maxLength={12000}
        placeholder={
          es
            ? 'Una idea, una duda o algo que quieras recordar…'
            : 'An idea, a question, or something to remember…'
        }
        onChange={(e) => {
          setValue(e.target.value)
          try {
            localStorage.setItem(roomNoteKey, e.target.value)
            updateSlip()
            setSaved(true)
          } catch {
            setSaved(false)
          }
        }}
      />
      <small>
        {saved
          ? es
            ? 'Guardado en este dispositivo'
            : 'Saved on this device'
          : es
            ? 'No se pudo guardar en este dispositivo.'
            : 'Could not save on this device.'}
      </small>
    </section>
  )
}

function BookmarkSlip({ es, onResume }: { es: boolean; onResume: (place: ReadingPlace) => void }) {
  const mark = parseBookmark(useSyncExternalStore(subscribeBookmark, bookmarkSnapshot))
  const [error, setError] = useState('')
  const [opening, setOpening] = useState(false)
  useEffect(() => {
    setError('')
  }, [mark?.finishedAt])
  async function open() {
    const place = mark?.place
    if (!place || opening) return
    setOpening(true)
    setError('')
    try {
      const [card] = await db.studyCards([place.cardId])
      if (card) onResume({ ...place, deckId: card.deck_id, scope: place.scope ? card.deck_id : '' })
      else
        setError(es ? 'Esta ficha se eliminó o está suspendida.' : 'This card was deleted or is suspended.')
    } catch {
      setError(es ? 'No se pudo abrir la ficha. Inténtalo otra vez.' : 'Could not open the card. Try again.')
    } finally {
      setOpening(false)
    }
  }
  return (
    <section className="reading-slip" aria-labelledby="slip-title">
      <i className="slip-ribbon" aria-hidden="true">
        <Bookmark size={17} />
      </i>
      <div className="slip-paper" key={mark?.finishedAt ?? 'empty'}>
        <h2 id="slip-title">{es ? 'Marcapáginas' : 'Reading bookmark'}</h2>
        {mark ? (
          <>
            <time dateTime={new Date(mark.finishedAt).toISOString()}>
              {new Intl.DateTimeFormat(es ? 'es' : 'en', { dateStyle: 'medium', timeStyle: 'short' }).format(
                mark.finishedAt,
              )}
            </time>
            {mark.place && (
              <>
                <p className="slip-deck">{mark.place.deckName}</p>
                <p className="slip-card">{mark.place.title || (es ? 'Ficha multimedia' : 'Media card')}</p>
              </>
            )}
            {mark.line && <blockquote>{mark.line}</blockquote>}
            {mark.place ? (
              <button className="slip-open" disabled={opening} onClick={() => void open()}>
                {es ? 'Retomar esta ficha' : 'Resume this card'} <ArrowUpRight size={16} />
              </button>
            ) : (
              <button className="slip-open" onClick={() => document.getElementById('reading-note')?.focus()}>
                {es ? 'Volver al cuaderno' : 'Return to notebook'} <ArrowUpRight size={16} />
              </button>
            )}
            {error && <p role="alert">{error}</p>}
          </>
        ) : (
          <p className="slip-empty">
            {es
              ? 'Al terminar un bloque de estudio, aquí quedarán tu última ficha y la última línea de tu cuaderno.'
              : 'Finish a focus block to keep your last flashcard and the last line of your notebook here.'}
          </p>
        )}
      </div>
    </section>
  )
}

export default function ReadingRoom({ lang, rain, decks, onStudy, onResume, place }: Props) {
  const es = lang === 'es'
  const [id, setId] = useState('')
  if (!onStudy) return <RoomClock es={es} compact rain={rain} place={place} />
  return (
    <div className="reading-room">
      <section className="room-panorama">
        <div className="room-interior">
          <h1>{es ? 'Sala de lectura' : 'Reading room'}</h1>
          <RoomClock es={es} compact={false} rain={rain} />
        </div>
      </section>
      <div className="room-workbench">
        <section className="room-decks">
          <h2>
            <BookOpen size={20} />
            {es ? 'Repasar en la sala' : 'Study in the room'}
          </h2>
          <label htmlFor="room-deck">{es ? 'Mazo' : 'Deck'}</label>
          <select id="room-deck" value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">{es ? 'Todos los mazos' : 'All decks'}</option>
            {decks?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button className="button primary" onClick={() => onStudy(id || undefined)}>
            {es ? 'Abrir fichas' : 'Open flashcards'}
            <ArrowUpRight size={16} />
          </button>
        </section>
        <div className="room-stationery">
          <Notebook es={es} />
          {onResume && <BookmarkSlip es={es} onResume={onResume} />}
        </div>
      </div>
    </div>
  )
}
