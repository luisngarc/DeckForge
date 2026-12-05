import { useEffect, useMemo, useRef, useState } from 'react'
import PdfSelection from './PdfSelection'
import { packPdf, sourceRef } from '../engine/pdfSource'
import { Check, FileText, Pencil, Sparkles, Upload, X } from 'lucide-react'
import { db } from '../db/client'
import type { Deck } from '../db/types'
import { chunkPages, estimateTokens, extractPdf, planBatches } from '../services/pdfExtractor'
import type { SourcePage } from '../services/pdfExtractor'
import { useAiConnection, type AiConnection } from './useAiConnection'
import { deckSlug } from '../engine/deckSlug'
import ProviderConnection from './ProviderConnection'
import { generateBatch } from '../services/ai/providers'
import { generationPrompt, type CardStyle } from '../services/ai/prompt'
import { GeneratedCardSchema, nearlyIdentical, tokens, type GeneratedCard } from '../services/ai/types'
import { CardFaces, renderFaces, useMediaResolver } from './studyCommon'
import type { Faces, Language } from './studyCommon'
import { clozeOrdinals } from '../engine/cloze'
import './generator.css'

interface Candidate {
  id: string
  card: GeneratedCard
  source: string
  duplicate: boolean
}
interface Props {
  lang: Language
  decks: Deck[]
  onChange: () => void
}
const exampleNotes =
  'Spaced practice separates study sessions over time. Retrieval practice means trying to recall information before checking the answer. Interleaving alternates related problem types.'
const exampleCards: GeneratedCard[] = [
  {
    note_type: 'basic',
    front_md: 'How does spaced practice distribute study sessions?',
    back_md: 'It separates sessions over time.',
    tags: ['learning'],
  },
  {
    note_type: 'cloze',
    front_md: '{{c1::Retrieval practice}} means trying to recall information before checking the answer.',
    back_md: '',
    tags: ['learning'],
  },
  {
    note_type: 'basic',
    front_md: 'What does interleaving change about practice?',
    back_md: 'It alternates related problem types within a session.',
    tags: ['learning'],
  },
]

interface FirstDeckFlow {
  active: boolean
  onConnection: () => void
  onReview: (review: boolean) => void
  onCreated: (id: string, name: string) => void
}

export default function AiGeneratorView(props: Props) {
  const connection = useAiConnection()
  return <GeneratorWorkspace {...props} connection={connection} />
}

export function GeneratorWorkspace({
  lang,
  decks,
  onChange,
  connection,
  guide,
}: Props & {
  connection: AiConnection
  guide?: FirstDeckFlow
}) {
  const es = lang === 'es'
  const [mode, setMode] = useState<'notes' | 'pdf'>('notes')
  const [notes, setNotes] = useState('')
  const [pdfPages, setPdfPages] = useState<SourcePage[]>([])
  const [documentSource, setDocumentSource] = useState<Awaited<ReturnType<typeof packPdf>>>()
  const [filename, setFilename] = useState('')
  const [first, setFirst] = useState(1),
    [last, setLast] = useState(1)
  const { provider, model, apiKey: key } = connection
  const [style, setStyle] = useState<CardStyle>('mixed')
  const [detailed, setDetailed] = useState(false),
    [quantity, setQuantity] = useState(guide ? 5 : 15)
  const [deckId, setDeckId] = useState(() => (guide ? crypto.randomUUID() : (decks[0]?.id ?? '')))
  const [deckName, setDeckName] = useState('')
  const newPath = deckName
    .split('::')
    .map((part) => part.trim())
    .filter(Boolean)
    .map(deckSlug)
    .join('/')
  const nameTaken = Boolean(guide && decks.some((d) => d.slug === newPath && d.id !== deckId))
  const destinationReady = guide ? Boolean(newPath && !nameTaken) : Boolean(deckId)
  const workspace = useRef<HTMLElement>(null)
  const [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [saved, setSaved] = useState(0)
  const [inbox, setInbox] = useState<Candidate[] | null>(null)
  const [index, setIndex] = useState(0),
    [approved, setApproved] = useState<Candidate[]>([])
  const [editing, setEditing] = useState<GeneratedCard | null>(null)
  const [faces, setFaces] = useState<Faces>()
  const operation = useRef<AbortController | null>(null)
  const upload = useRef<HTMLInputElement>(null)
  const saving = useRef(false)
  const media = useMediaResolver()
  const candidate = inbox?.[index]
  const selectedPages = useMemo(
    () =>
      mode === 'pdf'
        ? pdfPages.filter((page) => page.pageNumber >= first && page.pageNumber <= last)
        : [{ pageNumber: 0, text: notes, charCount: notes.length }],
    [mode, pdfPages, first, last, notes],
  )
  const textSize = selectedPages.reduce((sum, page) => sum + estimateTokens(page.text), 0)
  const chunks = useMemo(() => chunkPages(selectedPages), [selectedPages])
  const batches = useMemo(() => planBatches(chunks, quantity), [chunks, quantity])
  const rangeValid = mode !== 'pdf' || (first >= 1 && last <= pdfPages.length && first <= last)
  useEffect(
    () => () => {
      operation.current?.abort()
    },
    [],
  )
  useEffect(() => {
    let current = true
    setFaces(undefined)
    if (candidate) {
      const card = editing || candidate.card
      renderFaces({ ...card, deck_id: deckId }, clozeOrdinals(card.front_md)[0] ?? 0, media)
        .then((value) => {
          if (current) setFaces(value)
        })
        .catch((err) => {
          if (current) setError(String(err))
        })
    }
    return () => {
      current = false
    }
  }, [candidate, editing, deckId])

  function begin(message: string) {
    operation.current?.abort()
    const control = new AbortController()
    operation.current = control
    setBusy(message)
    setError('')
    setSaved(0)
    return control
  }
  function finish(control: AbortController) {
    if (operation.current === control) {
      operation.current = null
      setBusy('')
    }
  }
  async function loadPdf(file?: File) {
    if (!file) return
    const control = begin(es ? 'Extrayendo texto…' : 'Extracting text…')
    setPdfPages([])
    setDocumentSource(undefined)
    setFilename(file.name)
    try {
      const pages = await extractPdf(file, control.signal)
      if (control.signal.aborted) return
      const packed = await packPdf(file, pages)
      if (control.signal.aborted) return
      setDocumentSource(packed)
      setPdfPages(pages)
      setFirst(1)
      setLast(pages.length)
      if (!pages.some((page) => page.text))
        setError(
          es
            ? 'El PDF no contiene texto seleccionable. Pega una transcripción para continuar.'
            : 'This PDF contains no selectable text. Paste a transcript to continue.',
        )
    } catch {
      if (!control.signal.aborted)
        setError(
          es
            ? 'No se pudo leer el PDF. Comprueba que se abre sin contraseña.'
            : 'The PDF could not be read. Check that it opens without a password.',
        )
    } finally {
      finish(control)
    }
  }
  async function stage(items: Omit<Candidate, 'duplicate'>[], control: AbortController) {
    const known = guide ? [] : (await db.notes(deckId)).map((note) => tokens(note.front_md))
    const result = items.map((item) => {
      const words = tokens(item.card.front_md)
      const duplicate = known.some((other) => nearlyIdentical(words, other))
      known.push(words)
      return { ...item, duplicate }
    })
    if (!control.signal.aborted) {
      setInbox(result)
      guide?.onReview(true)
      setIndex(0)
      setApproved([])
      setEditing(null)
    }
  }
  async function run(example: boolean) {
    if (busy || !destinationReady || (!example && !batches.length)) return
    const control = begin(es ? 'Preparando tarjetas…' : 'Preparing cards…')
    try {
      if (example) {
        setMode('notes')
        setNotes(exampleNotes)
        await stage(
          exampleCards.map((card) => ({ id: crypto.randomUUID(), card, source: 'example:study-techniques' })),
          control,
        )
        return
      }
      const output: Omit<Candidate, 'duplicate'>[] = []
      for (const [i, { chunk, requested }] of batches.entries()) {
        setBusy((es ? 'Generando lote ' : 'Generating batch ') + (i + 1) + ' / ' + batches.length)
        const cards = await generateBatch({
          provider,
          model: model.trim(),
          key: key.trim(),
          source: chunk.text,
          instructions: generationPrompt(style, requested, detailed),
          signal: control.signal,
        })
        for (const card of cards.slice(0, requested)) {
          const citation = /\bp\.\s*(\d+)\b/i.exec(card.extra_md || '')
          const page =
            citation && chunk.pages.includes(Number(citation[1])) ? citation[1] : chunk.pages.join(',')
          const citedPages = String(page).split(',').map(Number)
          const passage = card.back_md.trim()
          const pageText = pdfPages.find((p) => p.pageNumber === citedPages[0])?.text
          const start = passage ? (pageText?.indexOf(passage) ?? -1) : -1
          const source =
            mode === 'pdf' && documentSource
              ? sourceRef({
                  name: filename,
                  asset: documentSource.asset,
                  pages: citedPages,
                  ...(start >= 0 ? { start, quote: passage } : {}),
                })
              : 'notes'
          output.push({ id: crypto.randomUUID(), card, source })
        }
      }
      await stage(output, control)
    } catch (err) {
      if (!control.signal.aborted) {
        const detail = err instanceof Error && /HTTP \d{3}/.test(err.message) ? ' (' + err.message + ')' : ''
        setError(
          (es
            ? 'No se pudieron preparar las tarjetas. Comprueba la conexión, el modelo y el formato de la respuesta.'
            : 'Could not prepare cards. Check the connection, model name and response format.') + detail,
        )
      }
    } finally {
      finish(control)
    }
  }
  function decide(accept: boolean) {
    if (!candidate || editing || saving.current) return
    if (accept) setApproved((previous) => [...previous, candidate])
    setIndex((value) => value + 1)
  }
  function finishEdit() {
    if (!editing || !inbox) return
    const valid = GeneratedCardSchema.safeParse(editing)
    if (!valid.success) {
      setError(
        es
          ? 'Comprueba la pregunta, la respuesta o el hueco Cloze.'
          : 'Check the question, answer or cloze deletion.',
      )
      return
    }
    setInbox(inbox.map((item, i) => (i === index ? { ...item, card: valid.data } : item)))
    setEditing(null)
    setError('')
  }
  useEffect(() => {
    if (!candidate || editing || (guide && !guide.active)) return
    function keys(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        document.querySelector('dialog[open]')
      )
        return
      const element = event.target as HTMLElement
      if (guide && !workspace.current?.closest('.first-deck-guide')?.contains(element)) return
      if (element.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(element.tagName)) return
      const k = event.key.toLowerCase()
      if (k === 'a' || (k === 'enter' && element.tagName !== 'BUTTON')) {
        event.preventDefault()
        decide(true)
      }
      if (k === 'd' || k === 'backspace') {
        event.preventDefault()
        decide(false)
      }
      if (k === 'e' && candidate) {
        event.preventDefault()
        setEditing(candidate.card)
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  async function saveApproved() {
    if (saving.current || !approved.length || !destinationReady) return
    saving.current = true
    setBusy(es ? 'Guardando…' : 'Saving…')
    setError('')
    try {
      await db.importContent(
        guide ? [{ id: deckId, name: deckName.trim() }] : [],
        approved.map((item) => ({
          ...item.card,
          id: item.id,
          deck_id: deckId,
          source_ref: item.source,
          extra_md: item.card.extra_md || (item.source.startsWith('pdf:') ? item.source.slice(4) : ''),
        })),
        approved.some((item) => item.source.startsWith('deckforge-pdf:'))
          ? documentSource?.attachments
          : undefined,
      )
      setSaved(approved.length)
      setInbox(null)
      setApproved([])
      onChange()
      guide?.onCreated(deckId, deckName.trim())
    } catch (err) {
      setError(
        guide && /UNIQUE constraint failed: decks.slug/i.test(String(err))
          ? es
            ? 'Ya existe un mazo con ese nombre. Elige otro para guardar las fichas aprobadas.'
            : 'A deck with that name already exists. Choose a different name to save your approved cards.'
          : String(err),
      )
    } finally {
      saving.current = false
      setBusy('')
    }
  }
  const generationOptions = (
    <>
      <div className="df-field-row">
        <label className="df-field">
          {es ? 'Tipo' : 'Card style'}
          <select value={style} onChange={(event) => setStyle(event.target.value as CardStyle)}>
            <option value="mixed">{es ? 'Mixto' : 'Mixed'}</option>
            <option value="basic">Q&A</option>
            <option value="cloze">Cloze</option>
          </select>
        </label>
        <label className="df-field">
          {es ? 'Cantidad objetivo' : 'Target count'}
          <input
            type="number"
            min="1"
            max="40"
            value={quantity || ''}
            onChange={(event) => setQuantity(Number(event.target.value))}
          />
        </label>
      </div>
      <label className="df-field">
        {es ? 'Detalle' : 'Detail'}
        <select
          value={detailed ? 'detailed' : 'essential'}
          onChange={(event) => setDetailed(event.target.value === 'detailed')}
        >
          <option value="essential">{es ? 'Esencial' : 'Essential'}</option>
          <option value="detailed">{es ? 'Detallado' : 'Detailed'}</option>
        </select>
      </label>
    </>
  )
  const deckNameField = (
    <label className="df-field">
      {es ? 'Nombre del nuevo mazo' : 'New deck name'}
      <input
        value={deckName}
        disabled={!!busy}
        onChange={(e) => setDeckName(e.target.value)}
        placeholder={es ? 'Ej. Historia del arte' : 'e.g. Art history'}
        aria-invalid={nameTaken || undefined}
        aria-describedby={nameTaken ? 'guide-name-error' : undefined}
      />
      {nameTaken && (
        <small id="guide-name-error">
          {es
            ? 'Este nombre ya está en tu biblioteca. Elige otro.'
            : 'Your library already has this name. Choose another.'}
        </small>
      )}
    </label>
  )
  return (
    <section ref={workspace} className={'df-generator' + (guide ? ' guided-generator' : '')}>
      {!guide && (
        <div className="page-title">
          <h1>
            {inbox
              ? es
                ? 'Bandeja de revisión'
                : 'Review inbox'
              : es
                ? 'Generar tarjetas'
                : 'Generate cards'}
          </h1>
        </div>
      )}
      {!guide && !inbox && (
        <ProviderConnection
          es={es}
          disabled={!!busy}
          {...connection}
          onProvider={(p) => {
            connection.onProvider(p)
            setError('')
          }}
        />
      )}
      {guide && !inbox && (
        <button className="guide-back text-button" onClick={guide.onConnection} disabled={!!busy}>
          ← {es ? 'Volver a la conexión' : 'Back to connection'}
        </button>
      )}
      {error && (
        <p role="alert" className="df-error">
          {error}
        </p>
      )}
      {saved > 0 && (
        <p role="status">
          {es ? 'Tarjetas guardadas' : 'Cards saved'} · {saved}
        </p>
      )}
      {inbox ? (
        <div className="panel df-inbox">
          {guide && <h3>{es ? 'Elige las fichas que quieres guardar' : 'Choose the cards to keep'}</h3>}
          <div className="df-inbox-meta" aria-live={guide ? 'polite' : undefined}>
            <span>{guide ? deckName.trim() : decks.find((d) => d.id === deckId)?.name}</span>
            <span>
              {approved.length} {es ? 'aprobadas' : 'approved'} · {index - approved.length}{' '}
              {es ? 'descartadas' : 'discarded'} · {inbox.length - index} {es ? 'pendientes' : 'remaining'}
            </span>
          </div>
          {candidate ? (
            <>
              {candidate.duplicate && (
                <p className="df-duplicate">{es ? 'Posible duplicado' : 'Possible duplicate'}</p>
              )}
              {editing ? (
                <div className="df-edit-draft">
                  <label className="df-field">
                    {es ? 'Anverso' : 'Front'}
                    <textarea
                      autoFocus
                      value={editing.front_md}
                      onChange={(event) => setEditing({ ...editing, front_md: event.target.value })}
                    />
                  </label>
                  <label className="df-field">
                    {es ? 'Reverso' : 'Back'}
                    <textarea
                      value={editing.back_md}
                      onChange={(event) => setEditing({ ...editing, back_md: event.target.value })}
                    />
                  </label>
                  <div className="df-ai-actions">
                    <button className="button" onClick={() => setEditing(null)}>
                      {es ? 'Cancelar' : 'Cancel'}
                    </button>
                    <button className="button primary" onClick={finishEdit}>
                      {es ? 'Aplicar cambios' : 'Apply edits'}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="df-draft-preview">
                    {faces && <CardFaces faces={faces} revealed lang={lang} />}
                  </div>
                  <div className="df-ai-actions">
                    <button className="button primary" onClick={() => decide(true)}>
                      <Check size={16} />
                      {es ? 'Aprobar' : 'Approve'} <kbd>A</kbd>
                    </button>
                    <button className="button" onClick={() => setEditing(candidate.card)}>
                      <Pencil size={15} />
                      {es ? 'Editar' : 'Edit'} <kbd>E</kbd>
                    </button>
                    <button className="button" onClick={() => decide(false)}>
                      <X size={15} />
                      {es ? 'Descartar' : 'Discard'} <kbd>D</kbd>
                    </button>
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="df-ai-actions">
              {guide && approved.length > 0 && deckNameField}
              {guide && !approved.length && (
                <p>
                  {es
                    ? 'Has descartado todas las fichas. Puedes ajustar los apuntes y volver a generar.'
                    : 'You discarded every card. Adjust your notes and generate another set.'}
                </p>
              )}
              <button
                className="button"
                disabled={!!busy}
                onClick={() => {
                  setInbox(null)
                  guide?.onReview(false)
                  setApproved([])
                }}
              >
                {es ? 'Volver a la fuente' : 'Back to source'}
              </button>
              {!!approved.length && (
                <button
                  className="button primary"
                  disabled={!!busy || !destinationReady}
                  onClick={() => void saveApproved()}
                >
                  {guide
                    ? es
                      ? 'Crear mi mazo'
                      : 'Create my deck'
                    : es
                      ? 'Guardar tarjetas aprobadas'
                      : 'Save approved cards'}{' '}
                  · {approved.length}
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="df-generator-grid">
          <section className="panel df-source">
            <h2>{es ? 'Material de estudio' : 'Study material'}</h2>
            {guide && deckNameField}
            <div className="df-source-tabs">
              <button aria-pressed={mode === 'notes'} disabled={!!busy} onClick={() => setMode('notes')}>
                {es ? 'Apuntes' : 'Notes'}
              </button>
              <button aria-pressed={mode === 'pdf'} disabled={!!busy} onClick={() => setMode('pdf')}>
                PDF
              </button>
            </div>
            {mode === 'notes' ? (
              <label className="df-field">
                {es ? 'Texto o Markdown' : 'Text or Markdown'}
                <textarea
                  rows={9}
                  disabled={!!busy}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder={es ? 'Pega tus apuntes…' : 'Paste your study notes…'}
                />
              </label>
            ) : (
              <>
                <button
                  className="df-pdf-drop"
                  disabled={!!busy}
                  onClick={() => upload.current?.click()}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault()
                    if (!busy) void loadPdf(event.dataTransfer.files[0])
                  }}
                >
                  <Upload size={23} />
                  {filename || (es ? 'Arrastra o elige un PDF' : 'Drop or choose a PDF')}
                </button>
                <input
                  ref={upload}
                  type="file"
                  accept=".pdf,application/pdf"
                  aria-label={es ? 'Elegir un PDF' : 'Choose PDF file'}
                  hidden
                  onChange={(event) => {
                    void loadPdf(event.target.files?.[0])
                    event.target.value = ''
                  }}
                />
                {!!pdfPages.length && (
                  <>
                    <div className="df-field-row">
                      <label className="df-field">
                        {es ? 'Primera página' : 'First page'}
                        <input
                          type="number"
                          min={1}
                          max={pdfPages.length}
                          value={first || ''}
                          disabled={!!busy}
                          onChange={(event) => setFirst(Number(event.target.value))}
                        />
                      </label>
                      <label className="df-field">
                        {es ? 'Última página' : 'Last page'}
                        <input
                          type="number"
                          min={first}
                          max={pdfPages.length}
                          value={last || ''}
                          disabled={!!busy}
                          onChange={(event) => setLast(Number(event.target.value))}
                        />
                      </label>
                    </div>
                    {documentSource && !guide && (
                      <PdfSelection
                        key={documentSource.asset}
                        pages={pdfPages}
                        document={documentSource}
                        es={es}
                        deckId={deckId}
                        onSaved={onChange}
                      />
                    )}
                    <details>
                      <summary>{es ? 'Ver texto seleccionado' : 'View selected text'}</summary>
                      <pre>
                        {selectedPages.map((p) => '[p. ' + p.pageNumber + ']\n' + p.text).join('\n\n')}
                      </pre>
                    </details>
                  </>
                )}
              </>
            )}
            <p className="df-token-count">≈ {textSize.toLocaleString(lang)} tokens</p>
            {!guide && (
              <button className="button" disabled={!!busy || !deckId} onClick={() => void run(true)}>
                <FileText size={16} />
                {es ? 'Probar apuntes de ejemplo (sin clave API)' : 'Try example notes (no API key)'}
              </button>
            )}
          </section>
          <section className="panel df-provider">
            <h2>{es ? 'Generación' : 'Generation'}</h2>
            <fieldset disabled={!!busy}>
              {!guide && (
                <label className="df-field">
                  {es ? 'Mazo de destino' : 'Destination deck'}
                  <select value={deckId} onChange={(event) => setDeckId(event.target.value)}>
                    {decks.map((deck) => (
                      <option key={deck.id} value={deck.id}>
                        {deck.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {guide ? (
                <details className="guide-options">
                  <summary>{es ? 'Opciones de generación' : 'Generation options'}</summary>
                  {generationOptions}
                </details>
              ) : (
                generationOptions
              )}
            </fieldset>
            <p className="df-ai-destination">
              {es ? 'El texto seleccionado se enviará a' : 'Selected text will be sent to'}{' '}
              {provider === 'Ollama' ? 'Ollama · localhost' : provider}.{' '}
              {textSize > 0 &&
                (es
                  ? `${batches.length} peticiones para hasta ${quantity} tarjetas.`
                  : `${batches.length} requests for up to ${quantity} cards.`)}
              {batches.length < chunks.length &&
                (es
                  ? ` Se tomarán muestras de ${batches.length} de las ${chunks.length} secciones.`
                  : ` Sampling ${batches.length} of ${chunks.length} text sections.`)}
            </p>
            <button
              className="button primary"
              disabled={
                !!busy ||
                !destinationReady ||
                !batches.length ||
                !rangeValid ||
                !model.trim() ||
                (provider !== 'Ollama' && !key.trim()) ||
                quantity < 1 ||
                quantity > 40 ||
                !Number.isInteger(quantity)
              }
              onClick={() => void run(false)}
            >
              <Sparkles size={16} />
              {es ? 'Generar borradores' : 'Generate drafts'}
            </button>
          </section>
        </div>
      )}
      {busy && (
        <div className="df-ai-actions" role="status">
          {busy}
          {operation.current && (
            <button className="button" onClick={() => operation.current?.abort()}>
              {es ? 'Cancelar' : 'Cancel'}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
