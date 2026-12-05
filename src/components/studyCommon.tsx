import { previewMediaUrl } from '../engine/previewMedia'
import { useCallback, useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { readDiagram, rectStyle, type Mask } from '../engine/diagram'
import { db } from '../db/client'
import { renderCard } from '../engine/cardRenderer'
import { createMediaScopes, type MediaScope } from '../engine/mediaUrls'
import type { NoteInput } from '../db/types'
import './study.css'
import './notebook.css'

export type Language = 'en' | 'es'
export type DeckOption = { id: string; name: string }

export function Dialog({
  children,
  label,
  onClose,
  className = '',
}: {
  children: ReactNode
  label: string
  onClose: () => void
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => {
      dialog?.close()
    }
  }, [])
  return createPortal(
    <dialog
      ref={ref}
      className={'study-dialog ' + className}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target !== ref.current) return
        const { left, top, right, bottom } = event.currentTarget.getBoundingClientRect()
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)
          onClose()
      }}
    >
      {children}
    </dialog>,
    document.body,
  )
}

export function createCardMediaScopes() {
  return createMediaScopes(async (filename) => {
    const media = await db.media(filename)
    if (media) return previewMediaUrl(media)
  })
}

export function useMediaResolver() {
  const scope = useRef<MediaScope | null>(null)
  useEffect(() => {
    const createScope = createCardMediaScopes()
    const active = createScope()
    scope.current = active
    return () => {
      active.release()
      scope.current = null
    }
  }, [])
  return useCallback((filename: string) => scope.current?.resolve(filename) ?? Promise.resolve(undefined), [])
}

export interface Faces {
  diagram?: { url: string; title: string; mask: Mask }
  question: string
  revealedQuestion: string
  answer: string
  extra: string
}
export async function renderFaces(
  note: NoteInput,
  ordinal: number,
  media: ReturnType<typeof useMediaResolver>,
): Promise<Faces> {
  const diagram = readDiagram(note.source_ref)
  if (diagram) {
    const mask = diagram.masks.find((m) => m.id === ordinal)
    const url = diagram.file ? await media(diagram.file) : undefined
    if (mask && url?.startsWith('blob:'))
      return {
        question: '',
        revealedQuestion: '',
        answer: '',
        extra: await renderCard(note.extra_md || '', { media }),
        diagram: { url, title: diagram.title, mask },
      }
  }
  const reversed = note.note_type === 'reversed' && ordinal === 1
  const front = reversed ? note.back_md : note.front_md
  const back = reversed ? note.front_md : note.back_md
  const cloze = note.note_type === 'cloze' ? ordinal : undefined
  const question = renderCard(front, { ordinal: cloze, media })
  const values = await Promise.all([
    question,
    cloze ? renderCard(front, { ordinal: cloze, revealed: true, media }) : question,
    renderCard(back, { media }),
    renderCard(note.extra_md || '', { media }),
  ])
  return { question: values[0], revealedQuestion: values[1], answer: values[2], extra: values[3] }
}

export function CardFaces({ faces, revealed, lang }: { faces: Faces; revealed: boolean; lang: Language }) {
  return (
    <div className="df-faces" aria-live="polite" data-length={faces.question.length > 230 ? 'long' : 'short'}>
      {faces.diagram && (
        <div className="diagram-card">
          <p>
            {faces.diagram.title ||
              (lang === 'es' ? '¿Qué elemento está oculto?' : 'Which element is hidden?')}
          </p>
          <div className="diagram-image">
            <img src={faces.diagram.url} alt={lang === 'es' ? 'Diagrama de estudio' : 'Study diagram'} />
            <span
              className={revealed ? 'revealed-mask' : 'hidden-mask'}
              style={rectStyle(faces.diagram.mask)}
            >
              {!revealed && '?'}
            </span>
          </div>
          {revealed && faces.diagram.mask.label && <p className="df-answer">{faces.diagram.mask.label}</p>}
        </div>
      )}
      <div
        className="df-question df-rich"
        dangerouslySetInnerHTML={{ __html: revealed ? faces.revealedQuestion : faces.question }}
      />
      {revealed && faces.answer && (
        <div className="df-answer df-rich" dangerouslySetInnerHTML={{ __html: faces.answer }} />
      )}
      {revealed && faces.extra && (
        <details className="df-extra">
          <summary>{lang === 'es' ? 'Notas y fuente' : 'Notes and source'}</summary>
          <div className="df-rich" dangerouslySetInnerHTML={{ __html: faces.extra }} />
        </details>
      )}
    </div>
  )
}
