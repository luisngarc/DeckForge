import { useEffect, useState } from 'react'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import { db } from '../db/client'
import type { Deck, StudyCard } from '../db/types'
import { cardExcerpt, catalogueTitle } from '../engine/cardExcerpt'
import { renderCloze } from '../engine/cloze'
import { readDiagram } from '../engine/diagram'
import { playStudioCue } from '../engine/studioSound'

export default function DailyStack({
  deck,
  decks,
  es,
  practice,
}: {
  deck?: Deck
  decks: Deck[]
  es: boolean
  practice: (id: string) => void
}) {
  const [cards, setCards] = useState<StudyCard[]>([])
  const [index, setIndex] = useState(0)
  useEffect(() => {
    let current = true
    setCards([])
    setIndex(0)
    if (deck)
      void db
        .queue(deck.id, false, undefined, 3)
        .then((cards) => {
          if (current) setCards(cards)
        })
        .catch(() => {
          /* The main review button remains available when the preview cannot load. */
        })
    return () => {
      current = false
    }
  }, [deck])
  const card = cards[index]
  const title =
    card &&
    (card.note.note_type === 'cloze' && !readDiagram(card.note.source_ref)
      ? cardExcerpt(renderCloze(card.note.front_md, card.ordinal))
      : catalogueTitle(card, es))
  return (
    <div className="daily-stack" aria-label={es ? 'Fichas del día' : 'Today’s flashcards'}>
      <div className="daily-stack-sheet">
        <div className="stack-imprint">
          <span>
            {decks.find((d) => d.id === card?.deck_id)?.name ??
              deck?.name ??
              (es ? 'Cuaderno de estudio' : 'Study notebook')}
          </span>
          {card && (
            <small>
              {String(index + 1).padStart(2, '0')} / {String(cards.length).padStart(2, '0')}
            </small>
          )}
        </div>
        {card ? (
          <>
            <p className="stack-question" aria-live="polite" key={card.id}>
              {title || (es ? 'Ficha multimedia' : 'Media card')}
            </p>
            <div className="stack-controls">
              <button onClick={() => practice(card.id)}>
                {es ? 'Practicar esta ficha' : 'Practice this card'} <ArrowUpRight size={15} />
              </button>
              {cards.length > 1 && (
                <button
                  className="stack-next"
                  aria-label={es ? 'Ver otra ficha' : 'Preview next card'}
                  onClick={() => {
                    playStudioCue('paper')
                    setIndex((index + 1) % cards.length)
                  }}
                >
                  <ChevronRight size={19} />
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="stack-ruled" aria-hidden="true" />
        )}
      </div>
    </div>
  )
}
