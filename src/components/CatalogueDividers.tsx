import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Archive, Pencil, Plus, Trash2 } from 'lucide-react'
import type { BrowseSort } from '../db/types'
import { playStudioCue } from '../engine/studioSound'
import type { DeckOption } from './studyCommon'

export type CatalogueSearch = { query: string; scope: string; sort: BrowseSort }
type Divider = CatalogueSearch & { id: string; name: string }
const key = 'deckforge-catalogue-dividers'
const change = 'deckforge:catalogue-dividers'

function snapshot() {
  return localStorage.getItem(key) ?? '[]'
}
function subscribe(listener: () => void) {
  function storage(event: StorageEvent) {
    if (event.key === null || event.key === key) listener()
  }
  window.addEventListener('storage', storage)
  window.addEventListener(change, listener)
  return () => {
    window.removeEventListener('storage', storage)
    window.removeEventListener(change, listener)
  }
}
function parse(raw: string): Divider[] {
  try {
    const list = JSON.parse(raw)
    if (Array.isArray(list))
      return list.filter(
        (d) =>
          d &&
          typeof d.id === 'string' &&
          typeof d.name === 'string' &&
          typeof d.scope === 'string' &&
          typeof d.query === 'string' &&
          ['recent', 'due', 'lapses'].includes(d.sort),
      )
  } catch {
    /* Older or interrupted local saves can be replaced. */
  }
  return []
}
function sameSearch(a: CatalogueSearch, b: CatalogueSearch) {
  return a.scope === b.scope && a.query.trim() === b.query.trim() && a.sort === b.sort
}

export default function CatalogueDividers({
  es,
  deckId,
  decks,
  value,
  onSelect,
}: {
  es: boolean
  deckId?: string
  decks: DeckOption[]
  value: CatalogueSearch
  onSelect: (search: CatalogueSearch) => void
}) {
  const dividers = parse(useSyncExternalStore(subscribe, snapshot)).filter((d) =>
    deckId ? d.scope === deckId : !d.scope || decks.some((deck) => deck.id === d.scope),
  )
  const base: CatalogueSearch = { query: '', scope: deckId ?? '', sort: 'recent' }
  const active = dividers.find((d) => sameSearch(d, value))
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const action = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    setEditing(false)
    setError('')
  }, [value.query, value.scope, value.sort, deckId])
  function choose(search: CatalogueSearch) {
    playStudioCue('paper')
    setEditing(false)
    onSelect(search)
  }
  function close() {
    setEditing(false)
    setError('')
    action.current?.focus()
  }
  function store(remove = false) {
    const all = parse(snapshot())
    const title = name.trim()
    if (
      !remove &&
      all.some(
        (d) =>
          d.id !== active?.id &&
          d.name.toLocaleLowerCase() === title.toLocaleLowerCase() &&
          d.scope === value.scope,
      )
    ) {
      setError(
        es
          ? 'Ya hay un separador con ese nombre en este mazo.'
          : 'A divider with that name already exists in this deck.',
      )
      return
    }
    const rest = all.filter((d) => d.id !== active?.id && !sameSearch(d, value))
    const entry = { ...value, query: value.query.trim(), id: active?.id ?? crypto.randomUUID(), name: title }
    try {
      localStorage.setItem(key, JSON.stringify(remove ? rest : [...rest, entry]))
      window.dispatchEvent(new Event(change))
      playStudioCue('stamp')
      close()
    } catch {
      setError(es ? 'No se pudo guardar el fichero.' : 'Could not save the catalogue.')
    }
  }
  return (
    <div className="catalogue-guides">
      <div className="catalogue-rail">
        <div
          className="catalogue-tabs"
          role="group"
          aria-label={es ? 'Separadores del fichero' : 'Catalogue dividers'}
        >
          <button
            type="button"
            className="file-tab"
            aria-pressed={!active && sameSearch(base, value)}
            onClick={() => choose(base)}
          >
            <Archive size={15} />
            {es ? 'Todas las fichas' : 'All cards'}
          </button>
          {dividers.map((d) => (
            <button
              key={d.id}
              type="button"
              className="file-tab"
              aria-pressed={d.id === active?.id}
              title={d.name}
              onClick={() => choose(d)}
            >
              {d.name}
            </button>
          ))}
        </div>
        <button
          ref={action}
          type="button"
          className="file-action"
          aria-expanded={editing}
          disabled={!active && sameSearch(base, value)}
          title={
            es
              ? 'Guarda el mazo, la búsqueda y el orden actuales'
              : 'Save the current deck, search and sort order'
          }
          onClick={() => {
            setName(active?.name ?? '')
            setError('')
            setEditing(!editing)
          }}
        >
          {active ? <Pencil size={14} /> : <Plus size={16} />}
          {active ? (es ? 'Editar separador' : 'Edit divider') : es ? 'Guardar búsqueda' : 'Save search'}
        </button>
      </div>
      {editing && (
        <form
          className="file-naming"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) store()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              close()
            }
          }}
        >
          <label>
            {es ? 'Nombre del separador' : 'Divider name'}
            <input autoFocus value={name} maxLength={70} onChange={(e) => setName(e.target.value)} />
          </label>
          <button className="button primary" disabled={!name.trim()}>
            {es ? 'Guardar' : 'Save'}
          </button>
          <button type="button" className="button" onClick={close}>
            {es ? 'Cancelar' : 'Cancel'}
          </button>
          {active && (
            <button type="button" className="button" onClick={() => store(true)}>
              <Trash2 size={15} />
              {es ? 'Eliminar separador' : 'Delete divider'}
            </button>
          )}
          {error && <span role="alert">{error}</span>}
        </form>
      )}
    </div>
  )
}
