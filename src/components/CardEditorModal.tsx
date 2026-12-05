import { previewMediaUrl } from '../engine/previewMedia'
import { checkImportSize } from '../engine/importBudget'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Bold, Braces, Code2, Eye, Feather, ImagePlus, PenLine, RotateCw, Sigma, X } from 'lucide-react'
import { playStudioCue } from '../engine/studioSound'
import TurningCard from './TurningCard'
import PaperPicker from './PaperPicker'
import DiagramFields from './DiagramFields'
import { diagramNote, emptyDiagram, readDiagram } from '../engine/diagram'
import { clearDraft, draftKey, loadDraftAsset, readDraft, saveDraftAsset } from '../engine/editorDraft'
import { delayed } from '../engine/studySession'
import { db } from '../db/client'
import type { Media, Note, NoteInput, NoteType } from '../db/types'
import { clozeOrdinals } from '../engine/cloze'
import { CardFaces, Dialog, renderFaces, useMediaResolver } from './studyCommon'
import type { DeckOption, Faces, Language } from './studyCommon'
import { formatSelection } from './editorFormat'
import type { Format } from './editorFormat'

interface Props {
  lang: Language
  decks: DeckOption[]
  deckId?: string
  draftId?: string
  noteId?: string
  onClose: () => void
  onSaved: (keepOpen?: boolean) => void
}
type Side = 'front_md' | 'back_md' | 'extra_md'

export default function CardEditorModal({ lang, decks, deckId, noteId, draftId, onClose, onSaved }: Props) {
  const fieldId = useId()
  const es = lang === 'es'
  const writingRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLElement>(null)
  const title = noteId ? (es ? 'Editar tarjeta' : 'Edit card') : es ? 'Nueva tarjeta' : 'New card'
  const [note, setNote] = useState<NoteInput>(() => ({
    id: draftId ?? crypto.randomUUID(),
    deck_id: deckId ?? decks[0]?.id ?? '',
    note_type: 'basic',
    front_md: '',
    back_md: '',
    extra_md: '',
  }))
  const [tags, setTags] = useState('')
  const key = draftKey(noteId ?? note.id!, Boolean(noteId))
  const [draft] = useState(() => readDraft(key))
  const original = useRef({ note, tags })
  const dirty =
    tags !== original.current.tags ||
    (['deck_id', 'note_type', 'front_md', 'back_md', 'extra_md', 'source_ref'] as const).some(
      (field) => note[field] !== original.current.note[field],
    )
  const [ready, setReady] = useState(!noteId && !draft)
  const [conflict, setConflict] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const editingDisabled = !ready || saving || uploading
  const [error, setError] = useState('')
  const [faces, setFaces] = useState<Faces>()
  const [ordinal, setOrdinal] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const active = useRef<Side>('front_md')
  const fields = useRef<Partial<Record<Side, HTMLTextAreaElement | null>>>({})
  const fileInput = useRef<HTMLInputElement>(null)
  const saveLock = useRef(false)
  const storedMedia = useMediaResolver()
  const pendingMedia = useRef(new Map<string, { asset: Media; url: string }>())
  const resolveMedia = useCallback(
    (filename: string) => {
      const pending = pendingMedia.current.get(filename)
      return pending ? Promise.resolve(pending.url) : storedMedia(filename)
    },
    [storedMedia],
  )
  useEffect(() => {
    const assets = pendingMedia.current
    return () => {
      for (const { url } of assets.values()) URL.revokeObjectURL(url)
      assets.clear()
    }
  }, [])

  useEffect(() => {
    if (!noteId && !draft) return
    let mounted = true
    async function restore() {
      const found = noteId ? await db.note(noteId) : undefined
      if (!mounted) return
      if (noteId && !found) throw Error(es ? 'La tarjeta ya no existe.' : 'This card no longer exists.')
      if (found) original.current = { note: found, tags: found.tags.join(', ') }
      if (draft) {
        const assets = await Promise.all(draft.files.map(loadDraftAsset))
        if (!mounted) return
        if (assets.some((a) => !a))
          throw Error(es ? 'Falta una imagen del borrador.' : 'A draft attachment is missing.')
        for (const asset of assets) {
          if (!asset) continue
          const url = await previewMediaUrl(asset)
          if (!mounted) {
            if (url) URL.revokeObjectURL(url)
            return
          }
          if (url) pendingMedia.current.set(asset.filename, { asset, url })
        }
        setNote(draft.note)
        setTags(draft.tags)
      } else if (found) {
        setNote(found)
        setTags(found.tags.join(', '))
      }
      setReady(true)
    }
    void restore().catch((err) => {
      if (mounted) setError(String(err))
    })
    return () => {
      mounted = false
    }
  }, [noteId, draft, es])

  useEffect(() => {
    if (!ready || saving) return
    if (!dirty) {
      if (readDraft(key)?.note.id === note.id) localStorage.removeItem(key)
      return
    }
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ note, tags, noteId, files: [...pendingMedia.current.keys()], saved: Date.now() }),
      )
    } catch (err) {
      setError(String(err))
    }
  }, [note, tags, noteId, ready, dirty, key, saving])

  const diagram = readDiagram(note.source_ref)
  const ordinals =
    note.note_type === 'cloze' ? clozeOrdinals(note.front_md) : note.note_type === 'reversed' ? [0, 1] : [0]
  const selectedOrdinal = ordinals.includes(ordinal) ? ordinal : (ordinals[0] ?? 1)
  useEffect(() => {
    let current = true
    const cancel = delayed(() => {
      void renderFaces(note, selectedOrdinal, resolveMedia)
        .then((value) => {
          if (current) setFaces(value)
        })
        .catch((err) => {
          if (current) setError(String(err))
        })
    }, 120)
    return () => {
      cancel()
      current = false
    }
  }, [note, selectedOrdinal, resolveMedia])

  function updateSide(side: Side, value: string) {
    setNote((previous) => ({ ...previous, [side]: value }))
  }

  function applyFormat(format: Format) {
    if (editingDisabled) return
    const side = format === 'cloze' ? 'front_md' : active.current
    const input = fields.current[side]
    if (!input) return
    const result = formatSelection(input.value, input.selectionStart, input.selectionEnd, format)
    setNote((previous) => ({
      ...previous,
      [side]: result.value,
      note_type: format === 'cloze' ? 'cloze' : previous.note_type,
    }))
    if (format === 'cloze') setOrdinal(Math.max(...clozeOrdinals(result.value), 1))
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(result.start, result.end)
    })
  }

  async function stageImage(file: File) {
    if (!/^image\/(png|jpeg|webp|gif|avif)$/i.test(file.type))
      throw new Error(
        es ? 'Elige una imagen PNG, JPEG, WebP, GIF o AVIF.' : 'Choose a PNG, JPEG, WebP, GIF or AVIF image.',
      )
    checkImportSize(file.size, es)
    const filename = crypto.randomUUID() + '-' + file.name.replace(/[^\w.-]/g, '_')
    const asset = { filename, mime_type: file.type, data: new Uint8Array(await file.arrayBuffer()) }
    await saveDraftAsset(asset)
    pendingMedia.current.set(filename, { asset, url: URL.createObjectURL(file) })
    return filename
  }

  async function addImage(file?: File, side = active.current) {
    if (!file || uploading || saving || !ready) return
    const input = fields.current[side]
    if (!input) return
    const start = input.selectionStart
    const end = input.selectionEnd
    setUploading(true)
    setError('')
    try {
      const filename = await stageImage(file)
      const link = '![](media://' + filename + ')'
      setNote((previous) => {
        const value = previous[side] ?? ''
        return { ...previous, [side]: value.slice(0, start) + link + value.slice(end) }
      })
      requestAnimationFrame(() => {
        input.focus()
        input.setSelectionRange(start + link.length, start + link.length)
      })
    } catch (err) {
      setError(String(err))
    } finally {
      setUploading(false)
    }
  }

  function requestClose() {
    if (saveLock.current || uploading) return
    if (!dirty || window.confirm(es ? '¿Descartar los cambios sin guardar?' : 'Discard unsaved changes?')) {
      void clearDraft(key, [...pendingMedia.current.keys()]).catch((err) => setError(String(err)))
      onClose()
    }
  }

  async function save(addAnother = false, asCopy = false) {
    if (!ready || saveLock.current || uploading) return
    if (diagram && (!diagram.file || !diagram.masks.length)) {
      setError(
        es ? 'Elige una imagen y añade al menos una zona.' : 'Choose an image and add at least one region.',
      )
      return
    }
    if (!note.deck_id || !note.front_md.trim()) {
      setError(es ? 'Elige un mazo y escribe una pregunta.' : 'Choose a deck and write a question.')
      return
    }
    if (note.note_type === 'cloze' && !clozeOrdinals(note.front_md).length) {
      setError(
        es
          ? 'Selecciona un término y pulsa Cloze para crear el hueco.'
          : 'Select a term and choose Cloze to hide it.',
      )
      return
    }
    if (note.note_type !== 'cloze' && !note.back_md.trim()) {
      setError(es ? 'Añade la respuesta.' : 'Add an answer.')
      return
    }
    saveLock.current = true
    setSaving(true)
    setError('')
    try {
      const edited = {
        ...note,
        tags: [
          ...new Set(
            tags
              .split(',')
              .map((tag) => tag.trim().replace(/^#/, ''))
              .filter(Boolean),
          ),
        ],
      }
      const markdown = [note.front_md, note.back_md, note.extra_md].join('\n')
      const attachments = [...pendingMedia.current.values()]
        .map((item) => item.asset)
        .filter((asset) => markdown.includes('media://' + asset.filename))
      const baseHash = (note as Partial<Note>).content_hash
      if (asCopy) edited.id = crypto.randomUUID()
      const expected = noteId && baseHash && !asCopy ? { noteHashes: { [noteId]: baseHash } } : undefined
      if (expected || attachments.length)
        await db.importContent([], [edited], attachments, undefined, undefined, expected)
      else await db.saveNote(edited)
      await clearDraft(key, [...pendingMedia.current.keys()])
      playStudioCue('stamp')
      if (addAnother && !noteId) {
        const blank = {
          id: crypto.randomUUID(),
          deck_id: note.deck_id,
          note_type: note.note_type,
          front_md: '',
          back_md: '',
          extra_md: '',
          ...(diagram ? diagramNote(emptyDiagram()) : {}),
        }
        for (const { url } of pendingMedia.current.values()) URL.revokeObjectURL(url)
        pendingMedia.current.clear()
        original.current = { note: blank, tags: '' }
        setNote(blank)
        setTags('')
        setFaces(undefined)
        setRevealed(false)
        setOrdinal(0)
        requestAnimationFrame(() => fields.current.front_md?.focus())
        onSaved(true)
      } else onSaved()
    } catch (err) {
      if (noteId && String(err).includes('A note changed in another tab')) {
        setConflict(true)
        setError(
          es
            ? 'La tarjeta cambió en otra pestaña. Puedes guardar esta versión como copia.'
            : 'This card changed in another tab. You can save this version as a copy.',
        )
      } else setError(String(err))
    } finally {
      setSaving(false)
      saveLock.current = false
    }
  }

  function textarea(side: Side, label: string, rows: number) {
    return (
      <div className="df-field manuscript-entry" data-field={side} key={side}>
        <label htmlFor={fieldId + side}>{label}</label>
        <textarea
          id={fieldId + side}
          ref={(node) => {
            fields.current[side] = node
          }}
          rows={rows}
          value={note[side] ?? ''}
          disabled={editingDisabled}
          onFocus={() => {
            active.current = side
          }}
          onChange={(event) => updateSide(side, event.target.value)}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes('Files')) event.preventDefault()
          }}
          onDrop={(event) => {
            if (!event.dataTransfer.files.length) return
            event.preventDefault()
            void addImage(event.dataTransfer.files[0], side)
          }}
          onPaste={(event) => {
            const file = [...event.clipboardData.files].find((item) => item.type.startsWith('image/'))
            if (file) {
              event.preventDefault()
              void addImage(file)
            }
          }}
        />
      </div>
    )
  }

  return (
    <Dialog label={title} className="df-editor" onClose={requestClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
        onKeyDown={(event) => {
          if (!(event.metaKey || event.ctrlKey)) return
          if (event.shiftKey && event.key.toLowerCase() === 'c') {
            event.preventDefault()
            applyFormat('cloze')
          }
          if (event.key === 'Enter') {
            event.preventDefault()
            void save(!noteId && event.shiftKey)
          }
        }}
      >
        <button
          className="df-icon editor-book-close"
          type="button"
          aria-label={es ? 'Cerrar' : 'Close'}
          onClick={requestClose}
          disabled={saving || uploading}
        >
          <X size={19} />
        </button>
        <div className="df-editor-grid">
          <div className="editor-front-board" aria-hidden="true" />
          <div ref={writingRef} className="df-editor-fields">
            <header className="df-modal-header">
              <h2>
                <Feather size={22} strokeWidth={1.4} aria-hidden="true" />
                {title}
              </h2>
              <button
                type="button"
                className="editor-preview-jump"
                onClick={() => {
                  previewRef.current?.focus({ preventScroll: true })
                  previewRef.current?.scrollIntoView({ block: 'nearest', inline: 'start' })
                }}
              >
                <Eye size={16} />
                {es ? 'Vista previa' : 'Live preview'}
              </button>
            </header>
            <div className="df-field-row">
              <label className="df-field">
                {es ? 'Mazo' : 'Deck'}
                <select
                  value={note.deck_id}
                  disabled={editingDisabled}
                  onChange={(event) => setNote({ ...note, deck_id: event.target.value })}
                >
                  {decks.map((deck) => (
                    <option key={deck.id} value={deck.id}>
                      {deck.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="df-field">
                {es ? 'Tipo de nota' : 'Note type'}
                <select
                  value={diagram ? 'diagram' : note.note_type}
                  disabled={editingDisabled}
                  onChange={(event) => {
                    const type = event.target.value
                    if (type === 'diagram') setNote({ ...note, ...diagramNote(emptyDiagram()) })
                    else
                      setNote({
                        ...note,
                        note_type: type as NoteType,
                        ...(diagram ? { source_ref: null, front_md: '', back_md: '' } : {}),
                      })
                  }}
                >
                  <option value="basic">{es ? 'Básica' : 'Basic'}</option>
                  <option value="reversed">{es ? 'Básica e invertida' : 'Basic & reversed'}</option>
                  <option value="cloze">Cloze</option>
                  <option value="diagram">{es ? 'Diagrama con zonas ocultas' : 'Image occlusion'}</option>
                </select>
              </label>
            </div>
            {diagram ? (
              <DiagramFields
                diagram={diagram}
                es={es}
                disabled={editingDisabled}
                resolve={resolveMedia}
                report={setError}
                attach={async (file) => {
                  setUploading(true)
                  try {
                    return await stageImage(file)
                  } finally {
                    setUploading(false)
                  }
                }}
                update={(d) => setNote((prev) => ({ ...prev, ...diagramNote(d) }))}
              />
            ) : (
              <>
                <div
                  className="df-format"
                  role="group"
                  aria-label={es ? 'Formato Markdown' : 'Markdown formatting'}
                >
                  {(
                    [
                      ['bold', Bold, es ? 'Negrita' : 'Bold'],
                      ['code', Code2, es ? 'Código' : 'Code block'],
                      ['math', Sigma, es ? 'Fórmula' : 'Formula'],
                    ] as const
                  ).map(([format, Icon, label]) => (
                    <button
                      type="button"
                      key={format}
                      className="df-icon"
                      aria-label={label}
                      title={label}
                      disabled={editingDisabled}
                      onClick={() => applyFormat(format)}
                    >
                      <Icon size={16} />
                    </button>
                  ))}
                  <button
                    type="button"
                    className="df-icon"
                    title={es ? 'Añadir imagen' : 'Attach image'}
                    aria-label={es ? 'Añadir imagen' : 'Attach image'}
                    onClick={() => fileInput.current?.click()}
                    disabled={editingDisabled}
                  >
                    <ImagePlus size={16} />
                  </button>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
                    hidden
                    onChange={(event) => {
                      void addImage(event.target.files?.[0])
                      event.target.value = ''
                    }}
                  />
                  <button type="button" className="df-cloze-tool" disabled={editingDisabled} onClick={() => applyFormat('cloze')}>
                    <Braces size={15} /> Cloze <kbd>⌘⇧C</kbd>
                  </button>
                </div>
                {textarea('front_md', es ? 'Anverso' : 'Front', 5)}
                {textarea('back_md', es ? 'Reverso' : 'Back', 4)}
              </>
            )}
            {textarea('extra_md', es ? 'Notas y fuente' : 'Notes and source', 2)}
            <label className="df-field">
              {es ? 'Etiquetas (separadas por comas)' : 'Tags (comma-separated)'}
              <input value={tags} disabled={editingDisabled} onChange={(event) => setTags(event.target.value)} />
            </label>
          </div>
          <span className="editor-sewing" aria-hidden="true" />
          <section
            ref={previewRef}
            tabIndex={-1}
            className="df-editor-preview"
            aria-label={es ? 'Vista previa' : 'Live preview'}
          >
            <div className="df-preview-title">
              <Eye size={16} />
              {es ? 'Vista previa' : 'Live preview'}
              <button
                type="button"
                className="editor-write-jump"
                onClick={() => {
                  const input = fields.current[active.current] || writingRef.current?.querySelector('select')
                  input?.focus({ preventScroll: true })
                  writingRef.current?.scrollIntoView({ block: 'nearest', inline: 'start' })
                  input?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
                }}
              >
                <PenLine size={15} />
                {es ? 'Escribir' : 'Write'}
              </button>
            </div>
            {ordinals.length > 1 && (
              <select
                aria-label={es ? 'Tarjeta de vista previa' : 'Preview card'}
                value={selectedOrdinal}
                onChange={(event) => setOrdinal(Number(event.target.value))}
              >
                {ordinals.map((n) => (
                  <option key={n} value={n}>
                    {note.note_type === 'cloze'
                      ? (diagram ? (es ? 'Zona ' : 'Region ') : 'Cloze ') + n
                      : n
                        ? es
                          ? 'Invertida'
                          : 'Reversed'
                        : es
                          ? 'Normal'
                          : 'Forward'}
                  </option>
                ))}
              </select>
            )}
            <div className="proof-mount">
              <TurningCard
                className="df-preview-card catalogue-card"
                revealed={revealed}
                fold={faces && note.front_md.trim() ? {
                  label: es ? 'Girar desde la esquina' : 'Turn from the corner',
                  turn: () => setRevealed(!revealed),
                } : undefined}
              >
                {(showBack) => (
                  <>
                    <div className="preview-imprint">{decks.find((d) => d.id === note.deck_id)?.name}</div>
                    {note.front_md.trim() && faces ? (
                      <CardFaces faces={faces} revealed={showBack} lang={lang} />
                    ) : (
                      <span className="df-muted">
                        {es
                          ? 'Escribe el anverso para ver la tarjeta.'
                          : 'Write the front to preview your card.'}
                      </span>
                    )}
                    <footer className="df-card-foot">
                      <span>{showBack ? (es ? 'Reverso' : 'Back') : es ? 'Anverso' : 'Front'}</span>
                    </footer>
                  </>
                )}
              </TurningCard>
            </div>
            <button
              type="button"
              className="button"
              disabled={!faces || !note.front_md.trim()}
              onClick={() => setRevealed(!revealed)}
            >
              <RotateCw size={15} aria-hidden="true" />
              {revealed
                ? es
                  ? 'Ocultar respuesta'
                  : 'Hide answer'
                : es
                  ? 'Mostrar respuesta'
                  : 'Show answer'}
            </button>
            <PaperPicker lang={lang} />
          </section>
        </div>
        <footer className="df-modal-footer">
          {error && (
            <span className="df-error" role="alert">
              {error}
            </span>
          )}
          <button type="button" className="button" onClick={requestClose} disabled={saving || uploading}>
            {es ? 'Cancelar' : 'Cancel'}
          </button>
          {conflict && (
            <button
              className="button"
              type="button"
              disabled={saving || uploading}
              onClick={() => void save(false, true)}
            >
              {es ? 'Guardar como copia' : 'Save as a copy'}
            </button>
          )}
          {dirty && ready && (
            <button className="button" type="button" disabled={saving || uploading} onClick={onClose}>
              {es ? 'Guardar borrador' : 'Keep draft'}
            </button>
          )}
          {!noteId && (
            <button
              type="button"
              className="button"
              disabled={editingDisabled || !decks.length}
              aria-keyshortcuts="Meta+Shift+Enter Control+Shift+Enter"
              onClick={() => void save(true)}
            >
              {es ? 'Guardar y añadir otra' : 'Save and add another'}
            </button>
          )}
          <button className="button primary" disabled={editingDisabled || !decks.length}>
            {saving ? (es ? 'Guardando…' : 'Saving…') : es ? 'Guardar tarjeta' : 'Save card'}
          </button>
        </footer>
      </form>
    </Dialog>
  )
}
