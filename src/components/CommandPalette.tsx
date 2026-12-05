import { useEffect, useId, useRef, useState } from 'react'
import { CornerDownLeft, FileText, FolderOpen, Search, Terminal, X } from 'lucide-react'
import { delayed } from '../engine/studySession'
import { db } from '../db/client'
import type { Note } from '../db/types'
import { Dialog } from './studyCommon'
import type { DeckOption, Language } from './studyCommon'
import { cardExcerpt } from '../engine/cardExcerpt'

interface Props {
  lang: Language
  decks: DeckOption[]
  actions: { label: string; run: () => void }[]
  onDeck: (id: string) => void
  onEdit: (noteId: string) => void
  onClose: () => void
}

export default function CommandPalette({ lang, decks, actions, onDeck, onEdit, onClose }: Props) {
  const es = lang === 'es'
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<{ term: string; notes: Note[] }>({ term: '', notes: [] })
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const results = useRef<HTMLDivElement>(null)
  const listId = useId()
  const term = query.trim().toLocaleLowerCase(lang)
  useEffect(() => {
    let current = true
    setError('')
    if (!term) return
    const cancel = delayed(() => {
      void db
        .search(term, 20)
        .then((data) => {
          if (current) setHits({ term, notes: data })
        })
        .catch((err) => {
          if (current) setError(String(err))
        })
    }, 140)
    return () => {
      cancel()
      current = false
    }
  }, [term])
  const notes = term ? hits.notes : []
  const entries = [
    ...actions
      .filter((action) => action.label.toLocaleLowerCase(lang).includes(term))
      .map((action) => ({
        id: 'action-' + action.label,
        label: action.label,
        group: es ? 'Acciones' : 'Actions',
        icon: Terminal,
        run: action.run,
      })),
    ...decks
      .filter((deck) => deck.name.toLocaleLowerCase(lang).includes(term))
      .map((deck) => ({
        id: 'deck-' + deck.id,
        label: deck.name,
        group: es ? 'Mazos' : 'Decks',
        icon: FolderOpen,
        run: () => onDeck(deck.id),
      })),
    ...notes.map((note) => ({
      id: 'note-' + note.id,
      label: cardExcerpt(note.front_md),
      group: es ? 'Tarjetas' : 'Cards',
      icon: FileText,
      run: () => onEdit(note.id),
    })),
  ]
  // Keep old hits visible during the debounce, but only allow actions on current results.
  const available = entries.length - (hits.term === term ? 0 : notes.length)
  const selected = Math.min(index, available - 1)
  useEffect(() => {
    results.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  function choose(action: () => void) {
    onClose()
    action()
  }
  const title = es ? 'Buscar o ejecutar un comando' : 'Search or run a command'
  return (
    <Dialog label={title} className="df-command palette-dialog" onClose={onClose}>
      <div className="df-command-input">
        <Search size={20} />
        <input
          aria-label={title}
          autoFocus
          placeholder={es ? 'Busca tarjetas, mazos o acciones…' : 'Search cards, decks or actions…'}
          role="combobox"
          aria-controls={listId}
          aria-expanded="true"
          aria-autocomplete="list"
          aria-activedescendant={available ? listId + '-' + selected : undefined}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setIndex(0)
          }}
          onKeyDown={(event) => {
            if (!available) return
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              setIndex((selected + (event.key === 'ArrowDown' ? 1 : -1) + available) % available)
            } else if (event.key === 'Enter') {
              event.preventDefault()
              choose(entries[selected].run)
            }
          }}
        />
        <button className="df-icon" aria-label={es ? 'Cerrar' : 'Close'} onClick={onClose}>
          <X size={17} />
        </button>
      </div>
      {error && (
        <p role="alert" className="df-error">
          {error}
        </p>
      )}
      <div
        className="df-results"
        id={listId}
        role="listbox"
        aria-label={es ? 'Resultados' : 'Results'}
        ref={results}
      >
        {entries.map((entry, idx) => (
          <div key={entry.id} role="presentation">
            {entry.group !== entries[idx - 1]?.group && (
              <div role="presentation" className="df-group">
                {entry.group}
              </div>
            )}
            <button
              id={listId + '-' + idx}
              role="option"
              aria-selected={selected === idx}
              disabled={idx >= available}
              tabIndex={-1}
              onMouseMove={() => setIndex(idx)}
              onClick={() => choose(entry.run)}
            >
              <entry.icon size={16} />
              <span>{entry.label}</span>
              {selected === idx && <CornerDownLeft size={14} />}
            </button>
          </div>
        ))}
        {!entries.length && <p className="df-empty">{es ? 'No hay coincidencias.' : 'No matches.'}</p>}
      </div>
      <footer>
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd>
          {es ? 'Navegar' : 'Navigate'}
        </span>
        <span>
          <kbd>Enter</kbd>
          {es ? 'Abrir' : 'Open'}
        </span>
        <span>
          <kbd>Esc</kbd>
          {es ? 'Cerrar' : 'Close'}
        </span>
      </footer>
    </Dialog>
  )
}
