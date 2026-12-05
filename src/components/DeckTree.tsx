import { useState } from 'react'
import { ChevronRight, Layers2 } from 'lucide-react'
import type { Deck } from '../db/types'
import { translator, type Language } from '../i18n/strings'

export function deckTone(deck: Deck) {
  if (/system.design/i.test(deck.name)) return 'systems'
  if (/typescript|react internals/i.test(deck.name)) return 'code'
  if (/cloze showcase|math/i.test(deck.name)) return 'math'
  return 'custom'
}

export default function DeckTree({
  decks,
  selected,
  onSelect,
  lang,
}: {
  decks: Deck[]
  selected?: string
  onSelect: (id: string) => void
  lang: Language
}) {
  const [folded, setFolded] = useState<Set<string>>(new Set())
  const t = translator(lang)
  function branch(parent: string | null, ancestors: string[]): React.ReactNode {
    return decks
      .filter((d) => d.parent_id === parent && !ancestors.includes(d.id))
      .map((deck) => {
        const children = decks.some((d) => d.parent_id === deck.id)
        return (
          <li key={deck.id}>
            <div className={'tree-row ' + (selected === deck.id ? 'selected' : '')}>
              {children && (
                <button
                  className="tree-toggle"
                  aria-label={t(folded.has(deck.id) ? 'Expand deck' : 'Collapse deck')}
                  aria-expanded={!folded.has(deck.id)}
                  onClick={() =>
                    setFolded((prev) => {
                      const next = new Set(prev)
                      if (next.has(deck.id)) next.delete(deck.id)
                      else next.add(deck.id)
                      return next
                    })
                  }
                >
                  <ChevronRight size={13} />
                </button>
              )}
              <button onClick={() => onSelect(deck.id)} className="tree-link" title={deck.name}>
                <Layers2 size={16} className={'deck-ink ' + deckTone(deck)} />
                <span>{deck.name}</span>
                <small>{deck.new_count + deck.due}</small>
              </button>
            </div>
            {children && !folded.has(deck.id) && <ul>{branch(deck.id, [...ancestors, deck.id])}</ul>}
          </li>
        )
      })
  }
  return <ul className="deck-tree">{branch(null, [])}</ul>
}
