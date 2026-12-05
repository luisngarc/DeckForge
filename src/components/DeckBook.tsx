import { BookOpen, Pencil, Play, Plus, Zap } from 'lucide-react'
import type { Deck } from '../db/types'
import { translator, type Language } from '../i18n/strings'
import { deckTone } from './DeckTree'
import { DeckBookmark, useDeckBookmarks } from './DeckBookmark'
import BookCoverTurn from './BookCoverTurn'

type Props = {
  deck: Deck
  lang: Language
  study: () => void
  edit: () => void
  add: () => void
  freeStudy: () => void
  cram: () => void
  cramOpen: boolean
}

export default function DeckBook({ deck, lang, study, edit, add, cram, freeStudy, cramOpen }: Props) {
  const t = translator(lang)
  const marked = useDeckBookmarks().includes(deck.id)
  return (
    <header className={'deck-book ' + deckTone(deck)}>
      <div className="book-title-leaf">
        <DeckBookmark id={deck.id} name={deck.name} marked={marked} lang={lang} />
        <div className="book-device">
          <BookOpen size={24} strokeWidth={1.35} />
        </div>
        <h1>{deck.name}</h1>
        {deck.description && <p>{deck.description}</p>}
      </div>
      <div className="book-review-leaf">
        <h2>{t('Daily review')}</h2>
        <dl className="book-counts">
          <div>
            <dt>{t('Flashcards')}</dt>
            <dd>{deck.total.toLocaleString(lang)}</dd>
          </div>
          <div>
            <dt>{t('due')}</dt>
            <dd>{deck.due.toLocaleString(lang)}</dd>
          </div>
          <div>
            <dt>{t('new')}</dt>
            <dd>{deck.new_count.toLocaleString(lang)}</dd>
          </div>
        </dl>
        <div className="book-actions">
          <button className="button primary" onClick={study}>
            <Play size={14} />
            {t('Study deck')}
          </button>
          <button className="button" onClick={freeStudy}>
            <Zap size={14} />
            {lang === 'es' ? 'Práctica libre' : 'Free practice'}
          </button>
          <button className="button" onClick={add}>
            <Plus size={15} />
            {t('New card')}
          </button>
        </div>
        <div className="book-secondary">
          <button className="text-button" onClick={edit}>
            <Pencil size={14} />
            {t('Edit deck')}
          </button>
          <button className="text-button" aria-expanded={cramOpen} onClick={cram}>
            <Zap size={14} />
            {lang === 'es' ? 'Practicar por etiqueta' : 'Practice by tag'}
          </button>
        </div>
      </div>
      <BookCoverTurn name={deck.name} />
    </header>
  )
}
