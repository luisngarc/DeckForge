import { BookOpen } from 'lucide-react'
import '../styles/deckBook.css'

export default function BookCoverTurn({ name, onFinish }: { name: string; onFinish?: () => void }) {
  return (
    <div className="book-turn" aria-hidden="true" onAnimationEnd={onFinish}>
      <div className="book-outside">
        <BookOpen size={28} strokeWidth={1.3} />
        <span>{name}</span>
      </div>
      <div className="book-inside" />
    </div>
  )
}
