import { useEffect, useRef, useState } from 'react'
import PdfPage from './PdfPage'
import { db } from '../db/client'
import { packPdf, sourceRef } from '../engine/pdfSource'
import type { SourcePage } from '../services/pdfExtractor'

export default function PdfSelection({
  pages,
  document,
  deckId,
  es,
  onSaved,
}: {
  pages: SourcePage[]
  document: Awaited<ReturnType<typeof packPdf>>
  deckId: string
  es: boolean
  onSaved: () => void
}) {
  const [page, setPage] = useState(0),
    [start, setStart] = useState(0),
    [quote, setQuote] = useState(''),
    [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('')
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = input.current
    if (!el) return
    function capture() {
      if (!el || el.selectionEnd <= el.selectionStart) return
      setStart(el.selectionStart)
      setQuote(el.value.slice(el.selectionStart, el.selectionEnd))
      setMessage('')
    }
    el.addEventListener('select', capture)
    el.addEventListener('pointerup', capture)
    el.addEventListener('keyup', capture)
    return () => {
      el.removeEventListener('select', capture)
      el.removeEventListener('pointerup', capture)
      el.removeEventListener('keyup', capture)
    }
  }, [])
  async function save() {
    if (busy || !quote || !question.trim() || !deckId) return
    setBusy(true)
    setMessage('')
    try {
      await db.importContent(
        [],
        [
          {
            deck_id: deckId,
            note_type: 'basic',
            front_md: question.trim(),
            back_md: quote,
            source_ref: sourceRef({
              name: document.name,
              asset: document.asset,
              pages: [page + 1],
              start,
              quote,
            }),
          },
        ],
        document.attachments,
      )
      setQuestion('')
      setQuote('')
      setMessage(es ? 'Tarjeta guardada.' : 'Card saved.')
      onSaved()
    } catch (e) {
      setMessage(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="pdf-selection" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{es ? 'Crear tarjeta de un fragmento' : 'Make a card from a passage'}</summary>
      <label className="df-field">
        {es ? 'Página de origen' : 'Source page'}
        <select
          aria-label={es ? 'Página de origen' : 'Source page'}
          disabled={busy}
          value={page}
          onChange={(e) => {
            setPage(Number(e.target.value))
            setQuote('')
            setMessage('')
          }}
        >
          {pages.map((p, i) => (
            <option value={i} key={p.pageNumber}>
              {p.pageNumber}
            </option>
          ))}
        </select>
      </label>
      {open && (
        <PdfPage
          data={document.attachments[0].data}
          page={page + 1}
          es={es}
          onSelect={(s) => {
            setStart(s.start)
            setQuote(s.quote)
            setMessage('')
          }}
        />
      )}
      <label className="df-field">
        {es ? 'Selecciona el fragmento que será la respuesta' : 'Select the passage to use as the answer'}
        <textarea ref={input} rows={5} readOnly value={pages[page]?.text ?? ''} />
      </label>
      {quote && <blockquote>{quote}</blockquote>}
      <label className="df-field">
        {es ? 'Pregunta sobre el fragmento' : 'Question about the passage'}
        <input value={question} disabled={busy} onChange={(e) => setQuestion(e.target.value)} />
      </label>
      <button
        className="button primary"
        disabled={!quote.trim() || !question.trim() || !deckId || busy}
        onClick={() => void save()}
      >
        {es ? 'Guardar tarjeta vinculada' : 'Save linked card'}
      </button>
      {message && <p role="status">{message}</p>}
    </details>
  )
}
