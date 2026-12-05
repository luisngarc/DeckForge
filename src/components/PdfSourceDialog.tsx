import { useState, useRef, useEffect } from 'react'
import PdfPage from './PdfPage'
import { Dialog, type Language } from './studyCommon'
import { db } from '../db/client'
import type { Note } from '../db/types'
import { packPdf, sourceRef, type PdfSource } from '../engine/pdfSource'
import { extractPdf } from '../services/pdfExtractor'

export default function PdfSourceDialog({
  source,
  note,
  lang,
  onClose,
  onLinked,
}: {
  source: PdfSource
  note: Note
  lang: Language
  onClose: () => void
  onLinked: (updated: Note) => void
}) {
  const es = lang === 'es'
  const [page, setPage] = useState(source.pages[0])
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [fileUrl, setFileUrl] = useState('')
  const [bytes, setBytes] = useState<Uint8Array>()
  const [linking, setLinking] = useState(false)
  const operation = useRef<AbortController | null>(null)
  useEffect(() => () => operation.current?.abort(), [])
  useEffect(() => {
    let active = true
    let localUrl = ''
    setText('')
    setError('')
    setBytes(undefined)
    setFileUrl('')
    if (!source.asset) return
    const asset = source.asset
    async function load() {
      const index = await db.media(asset + '.json')
      if (!active) return
      if (index) {
        const pages: unknown = JSON.parse(new TextDecoder().decode(index.data))
        const passage = Array.isArray(pages) ? pages[page - 1] : undefined
        if (typeof passage === 'string') setText(passage)
      }
      const file = await db.media(asset)
      if (!file)
        throw Error(es ? 'Falta el PDF en esta biblioteca.' : 'This PDF is missing from the library.')
      if (!active) return
      localUrl = URL.createObjectURL(new Blob([new Uint8Array(file.data)], { type: 'application/pdf' }))
      setFileUrl(localUrl)
      setBytes(file.data)
    }
    void load().catch((e) => {
      if (active)
        setError(
          localUrl
            ? es
              ? 'Puedes abrir el PDF original o leer el texto de la página.'
              : 'Open the original PDF or read the page text below.'
            : String(e),
        )
    })
    return () => {
      active = false
      if (localUrl) URL.revokeObjectURL(localUrl)
    }
  }, [source.asset, page])
  async function link(file?: File) {
    if (!file || linking) return
    setLinking(true)
    setError('')
    const control = new AbortController()
    operation.current = control
    try {
      if (file.name !== source.name) throw Error(es ? 'Elige el archivo indicado.' : 'Choose the named file.')
      const pages = await extractPdf(file, control.signal)
      if (source.pages.some((p) => p > pages.length))
        throw Error(es ? 'Falta una página citada.' : 'A cited page is missing.')
      const packed = await packPdf(file, pages)
      control.signal.throwIfAborted()
      await db.importContent(
        [],
        [{ ...note, source_ref: sourceRef({ ...source, asset: packed.asset }) }],
        packed.attachments,
        undefined,
        undefined,
        { noteHashes: { [note.id]: note.content_hash } },
      )
      const updated = await db.note(note.id)
      if (updated && !control.signal.aborted) onLinked(updated)
    } catch (e) {
      if (!control.signal.aborted) setError(String(e))
    } finally {
      if (!control.signal.aborted) setLinking(false)
    }
  }
  const start = source.start ?? -1
  const quote =
    page === source.pages[0] &&
    typeof source.quote === 'string' &&
    text.slice(start, start + source.quote.length) === source.quote
      ? source.quote
      : ''
  return (
    <Dialog label={es ? 'Mis apuntes' : 'My notes'} onClose={onClose} className="source-dialog">
      <header className="df-modal-header">
        <h2>{source.name}</h2>
        <button className="button" onClick={onClose}>
          {es ? 'Volver a la tarjeta' : 'Back to card'}
        </button>
      </header>
      <div className="source-body">
        <label className="df-field">
          {es ? 'Página citada' : 'Cited page'}
          <select value={page} onChange={(e) => setPage(Number(e.target.value))}>
            {source.pages.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        {!source.asset && (
          <label className="df-field">
            {es ? 'Vincular el PDF original' : 'Link the original PDF'}
            <input
              type="file"
              accept=".pdf"
              disabled={linking}
              onChange={(e) => void link(e.target.files?.[0])}
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        {fileUrl && (
          <a className="button" href={fileUrl + '#page=' + page} target="_blank" rel="noopener noreferrer">
            {es ? 'Abrir PDF original' : 'Open original PDF'}
          </a>
        )}
        {bytes && (
          <PdfPage data={bytes} page={page} es={es} highlight={quote ? { start, quote } : undefined} />
        )}
        {text && (
          <p className="source-transcript">
            {quote ? (
              <>
                {text.slice(0, start)}
                <mark>{quote}</mark>
                {text.slice(start + quote.length)}
              </>
            ) : (
              text
            )}
          </p>
        )}
      </div>
    </Dialog>
  )
}
