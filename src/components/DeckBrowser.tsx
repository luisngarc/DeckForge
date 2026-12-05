import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, CirclePause, Layers2, Play, Search, X } from 'lucide-react'
import { catalogueTitle } from '../engine/cardExcerpt'
import { readDiagram } from '../engine/diagram'
import { db } from '../db/client'
import { delayed } from '../engine/studySession'
import type { BrowseSort, BulkAction, StudyCard } from '../db/types'
import type { DeckOption, Language } from './studyCommon'
import CatalogueDividers from './CatalogueDividers'
import './study.css'
import '../styles/catalogue.css'

interface Props {
  lang: Language
  decks: DeckOption[]
  deckId?: string
  onEdit: (noteId: string) => void
  onPractice: (ids: string[]) => void
  onCreate: () => void
  onChange: () => void
  version?: number
}
const pageSize = 40

export default function DeckBrowser({
  lang,
  deckId,
  decks,
  onCreate,
  onPractice,
  onEdit,
  onChange,
  version,
}: Props) {
  const es = lang === 'es'
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState('')
  const activeDeck = deckId || scope || undefined
  const [page, setPage] = useState(0)
  const [result, setResult] = useState<{ cards: StudyCard[]; total: number }>({ cards: [], total: 0 })
  const [sort, setSort] = useState<BrowseSort>('recent')
  const [selected, setSelected] = useState(new Set<string>())
  const [mode, setMode] = useState<'tag' | 'move' | ''>('')
  const [tag, setTag] = useState('')
  const [destination, setDestination] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState('')
  useEffect(() => {
    setPage(0)
    setSelected(new Set())
    setMode('')
  }, [activeDeck, query, sort])
  useEffect(() => {
    let current = true
    setLoading(true)
    setError('')
    const cancel = delayed(
      () => {
        void db
          .browse(activeDeck, query, page * pageSize, pageSize, sort)
          .then((data) => {
            if (!current) return
            if (!data.cards.length && page > 0) setPage(Math.max(0, Math.ceil(data.total / pageSize) - 1))
            else setResult(data)
          })
          .catch((err) => {
            if (current) setError(String(err))
          })
          .finally(() => {
            if (current) setLoading(false)
          })
      },
      query ? 140 : 0,
    )
    return () => {
      cancel()
      current = false
    }
  }, [activeDeck, query, page, sort, version])

  function search(value: string) {
    setPage(0)
    setQuery(value)
  }
  async function toggle(card: StudyCard) {
    if (saving) return
    setSaving(card.id)
    try {
      await db.suspend(card.id, !card.suspended)
      onChange()
    } catch (err) {
      setError(String(err))
    } finally {
      setSaving('')
    }
  }
  async function applyBulk(action: BulkAction) {
    if (!selected.size || saving || loading) return
    setSaving('bulk')
    try {
      await db.bulkEdit([...selected], action)
      setMode('')
      setTag('')
      setDestination('')
      setSelected(new Set())
      onChange()
    } catch (err) {
      setError(String(err))
    } finally {
      setSaving('')
    }
  }
  const filters = [
    ['is:due', es ? 'Pendientes' : 'Due'],
    ['is:suspended', es ? 'Suspendidas' : 'Suspended'],
    ['is:leech', es ? 'Sanguijuelas' : 'Leeches'],
  ]
  return (
    <section className="df-browser" aria-label={es ? 'Explorador de tarjetas' : 'Card browser'}>
      <CatalogueDividers
        es={es}
        decks={decks}
        deckId={deckId}
        value={{ query, scope: activeDeck ?? '', sort }}
        onSelect={(view) => {
          search(view.query)
          setSort(view.sort)
          setScope(view.scope)
        }}
      />
      {selected.size > 0 && (
        <fieldset className="df-bulk" disabled={!!saving || loading}>
          <legend>
            {selected.size} {es ? 'seleccionadas' : 'selected'}
          </legend>
          <button
            className="button primary"
            onClick={async () => {
              setSaving('practice')
              try {
                const cards = await db.studyCards([...selected])
                if (cards.length) onPractice(cards.map((c) => c.id))
                else
                  setError(
                    es
                      ? 'Reactiva alguna ficha para practicar la selección.'
                      : 'Resume at least one selected card to practice.',
                  )
              } catch (err) {
                setError(String(err))
              } finally {
                setSaving('')
              }
            }}
          >
            <Play size={14} />
            {es ? 'Practicar selección' : 'Practice selection'}
          </button>
          <button className="button" onClick={() => void applyBulk({ kind: 'suspend', suspended: true })}>
            {es ? 'Suspender' : 'Suspend'}
          </button>
          <button className="button" onClick={() => void applyBulk({ kind: 'suspend', suspended: false })}>
            {es ? 'Reactivar' : 'Resume'}
          </button>
          <button
            className="button"
            aria-pressed={mode === 'tag'}
            onClick={() => setMode(mode === 'tag' ? '' : 'tag')}
          >
            {es ? 'Añadir etiqueta' : 'Add tag'}
          </button>
          <button
            className="button"
            aria-pressed={mode === 'move'}
            onClick={() => setMode(mode === 'move' ? '' : 'move')}
          >
            {es ? 'Mover a otro mazo' : 'Move to deck'}
          </button>
          <button
            className="df-icon"
            aria-label={es ? 'Borrar selección' : 'Clear selection'}
            onClick={() => {
              setSelected(new Set())
              setMode('')
            }}
          >
            <X size={15} />
          </button>
          {mode && (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                void applyBulk(mode === 'tag' ? { kind: 'tag', tag } : { kind: 'move', deckId: destination })
              }}
            >
              {mode === 'tag' ? (
                <input
                  autoFocus
                  aria-label={es ? 'Etiqueta' : 'Tag'}
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                />
              ) : (
                <select
                  autoFocus
                  aria-label={es ? 'Mazo de destino' : 'Destination deck'}
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                >
                  <option value="">{es ? 'Elige un mazo' : 'Choose a deck'}</option>
                  {decks.map((deck) => (
                    <option key={deck.id} value={deck.id}>
                      {deck.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                className="button primary"
                disabled={mode === 'tag' ? !tag.trim().replace(/^#/, '') : !destination}
              >
                {es ? 'Aplicar' : 'Apply'}
              </button>
              <small>
                {es
                  ? 'Se aplica a todas las tarjetas de cada nota seleccionada.'
                  : 'Applies to all cards of each selected note.'}
              </small>
            </form>
          )}
        </fieldset>
      )}
      <div className="catalogue-drawer">
        <div className="catalogue-lookup">
          <div className="df-search-box">
            <Search size={17} />
            <input
              aria-label={es ? 'Buscar tarjetas' : 'Search cards'}
              placeholder={es ? 'Busca por texto o #etiqueta' : 'Search by text or #tag'}
              value={query}
              onChange={(event) => search(event.target.value)}
            />
            {query && (
              <button
                className="df-icon"
                aria-label={es ? 'Borrar búsqueda' : 'Clear search'}
                onClick={() => search('')}
              >
                <X size={15} />
              </button>
            )}
          </div>
          {!deckId && (
            <select
              className="catalogue-scope"
              aria-label={es ? 'Mazo del fichero' : 'Catalogue deck'}
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="">{es ? 'Todos los mazos' : 'All decks'}</option>
              {decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="df-browser-filters">
          <span className="df-result-count">
            {result.total.toLocaleString(lang)} {es ? 'tarjetas' : 'cards'}
          </span>
          <select
            className="df-sort"
            aria-label={es ? 'Ordenar por' : 'Sort by'}
            value={sort}
            onChange={(event) => setSort(event.target.value as BrowseSort)}
          >
            <option value="recent">{es ? 'Recientes' : 'Most recent'}</option>
            <option value="due">{es ? 'Próximo repaso' : 'Next review'}</option>
            <option value="lapses">{es ? 'Más fallos' : 'Most lapses'}</option>
          </select>
          <div
            className="df-filter-options"
            role="group"
            aria-label={es ? 'Filtros de tarjetas' : 'Card filters'}
          >
            {filters.map(([filter, title]) => {
              const active = query.split(/\s+/).includes(filter)
              return (
                <button
                  key={filter}
                  aria-pressed={active}
                  onClick={() =>
                    search(
                      active
                        ? query
                            .split(/\s+/)
                            .filter((item) => item !== filter)
                            .join(' ')
                        : (query + ' ' + filter).trim(),
                    )
                  }
                >
                  {title}
                </button>
              )
            })}
          </div>
        </div>
        {error && (
          <p className="df-error" role="alert">
            {error}
          </p>
        )}
        <div className="df-browser-list" aria-busy={loading}>
          {result.cards.map((card) => {
            const { note } = card
            const diagram = readDiagram(note.source_ref)
            const title = catalogueTitle(card, es)
            const state = card.suspended
              ? es
                ? 'Suspendida'
                : 'Suspended'
              : card.state === 0
                ? es
                  ? 'Nueva'
                  : 'New'
                : card.state === 2
                  ? es
                    ? 'Repaso'
                    : 'Review'
                  : es
                    ? 'Aprendiendo'
                    : 'Learning'
            const toggleLabel = card.suspended
              ? es
                ? 'Reactivar tarjeta'
                : 'Resume card'
              : es
                ? 'Suspender tarjeta'
                : 'Suspend card'
            return (
              <div key={card.id} className="df-browser-row">
                <input
                  type="checkbox"
                  className="df-select-card"
                  aria-label={(es ? 'Seleccionar' : 'Select') + ' · ' + title}
                  checked={selected.has(card.id)}
                  disabled={loading || !!saving}
                  onChange={(event) => {
                    const next = new Set(selected)
                    if (event.target.checked) next.add(card.id)
                    else next.delete(card.id)
                    setSelected(next)
                    if (!next.size) setMode('')
                  }}
                />
                <button className="df-note-link" onClick={() => onEdit(note.id)}>
                  <span>{title || (es ? 'Tarjeta multimedia' : 'Media card')}</span>
                  <small>
                    {!deckId && decks.find((deck) => deck.id === card.deck_id)?.name}
                    {!deckId && ' · '}
                    {diagram
                      ? (es ? 'Zona ' : 'Region ') + card.ordinal
                      : note.note_type === 'cloze'
                        ? 'Cloze ' + card.ordinal
                        : note.note_type === 'reversed' && card.ordinal === 1
                          ? es
                            ? 'Invertida'
                            : 'Reversed'
                          : es
                            ? 'Básica'
                            : 'Basic'}
                  </small>
                </button>
                <div className="df-row-tags">
                  {note.tags.slice(0, 3).map((tag) => (
                    <button key={tag} onClick={() => search('#' + tag)}>
                      #{tag}
                    </button>
                  ))}
                </div>
                <span className="df-row-state">{state}</span>
                <button
                  className="df-icon"
                  disabled={!!saving}
                  aria-label={toggleLabel + ' · ' + title}
                  title={toggleLabel}
                  onClick={() => void toggle(card)}
                >
                  {card.suspended ? <Play size={16} /> : <CirclePause size={17} />}
                </button>
              </div>
            )
          })}
          {!result.cards.length && !error && (
            <div className="df-blank">
              <Layers2 size={26} />
              <p>
                {loading
                  ? es
                    ? 'Cargando tarjetas…'
                    : 'Loading cards…'
                  : query
                    ? es
                      ? 'No hay coincidencias.'
                      : 'No matching cards.'
                    : es
                      ? 'Este mazo todavía está vacío.'
                      : 'This deck has no cards yet.'}
              </p>
              {!loading && (
                <button className="button" onClick={query ? () => search('') : onCreate}>
                  {query
                    ? es
                      ? 'Quitar filtros'
                      : 'Clear filters'
                    : es
                      ? 'Crear una tarjeta'
                      : 'Create a card'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      {result.total > pageSize && (
        <nav className="df-pagination" aria-label={es ? 'Páginas' : 'Pages'}>
          <button
            className="df-icon"
            aria-label={es ? 'Página anterior' : 'Previous page'}
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <span>
            {page + 1} / {Math.ceil(result.total / pageSize)}
          </span>
          <button
            className="df-icon"
            aria-label={es ? 'Página siguiente' : 'Next page'}
            disabled={(page + 1) * pageSize >= result.total}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </nav>
      )}
    </section>
  )
}
