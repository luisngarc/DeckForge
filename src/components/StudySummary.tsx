import { Check } from 'lucide-react'
import { hardest, type SessionReview } from '../engine/sessionMemory'
import type { Language } from './studyCommon'

interface Props {
  lang: Language
  reviews: SessionReview[]
  duration: number
  nextDue: string | null
  roomPractice: boolean
  inReadingRoom: boolean
  onPractice?: (ids: string[]) => void
  onContinueDeck?: () => void
  onExit: () => void
}

export default function StudySummary({
  lang, reviews, duration, nextDue, roomPractice, inReadingRoom, onPractice, onContinueDeck, onExit,
}: Props) {
  const es = lang === 'es'
  const difficult = onPractice ? hardest(reviews) : []
  const correct = reviews.reduce((count, review) => count + Number(review.grade > 1), 0)
  const title = reviews.length
    ? (es ? 'Sesión completada' : 'Session complete')
    : (es ? 'Al día' : 'All caught up')
  const emptyMessage = roomPractice
    ? (es ? 'La ficha marcada ya no está disponible.' : 'The bookmarked card is no longer available.')
    : (es ? 'No tienes tarjetas pendientes en esta sesión.' : 'There are no cards due in this session.')
  const exitLabel = inReadingRoom
    ? (es ? 'Volver a la sala' : 'Back to reading room')
    : (es ? 'Volver a la biblioteca' : 'Back to library')
  return (
    <article className="df-study-card df-complete">
      <span className="df-complete-icon">
        <Check size={27} />
      </span>
      <h2>{title}</h2>
      {reviews.length ? (
        <dl>
          <div>
            <dt>{es ? 'Repasadas' : 'Reviewed'}</dt>
            <dd>{reviews.length}</dd>
          </div>
          <div>
            <dt>{es ? 'Aciertos' : 'Recall'}</dt>
            <dd>{Math.round((correct / reviews.length) * 100)}%</dd>
          </div>
          <div>
            <dt>{es ? 'Tiempo' : 'Time'}</dt>
            <dd>
              {Math.floor(duration / 60000)}m {Math.floor(duration / 1000) % 60}s
            </dd>
          </div>
        </dl>
      ) : (
        <p>{emptyMessage}</p>
      )}
      {nextDue && (
        <p>
          {es ? 'Próximo repaso' : 'Next review'} ·{' '}
          {new Date(nextDue).toLocaleString(lang, {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })}
        </p>
      )}
      {onPractice && difficult.length > 0 && (
        <button className="button" onClick={() => onPractice(difficult)}>
          {es ? 'Practicar las más difíciles' : 'Practice the hardest cards'} · {difficult.length}
        </button>
      )}
      {onContinueDeck && (
        <button className="button primary" onClick={onContinueDeck}>
          {es ? 'Continuar con el mazo' : 'Continue with deck'}
        </button>
      )}
      <button className="button primary" onClick={onExit}>
        {exitLabel}
      </button>
    </article>
  )
}
