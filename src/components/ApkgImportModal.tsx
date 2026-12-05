import { previewMediaUrl } from '../engine/previewMedia'
import { checkImportSize } from '../engine/importBudget'
import { useEffect, useRef, useState } from 'react'
import { Archive, FileUp } from 'lucide-react'
import { db } from '../db/client'
import { clozeOrdinals } from '../engine/cloze'
import { renderCard } from '../engine/cardRenderer'
import type { AnkiPackage, ImportPhase } from '../engine/apkgImporter'
import { prepareAnkiContent, type PreparedPackage } from '../engine/ankiContent'
import './anki.css'

const phases: Record<ImportPhase, [string, string]> = {
  unzip: ['Opening archive…', 'Abriendo el archivo…'],
  collection: ['Reading collection…', 'Leyendo colección…'],
  media: ['Reading attachments…', 'Leyendo adjuntos…'],
  sanitize: ['Preparing cards…', 'Preparando tarjetas…'],
}

export default function ApkgImportModal({ lang, onChange }: { lang: 'en' | 'es'; onChange: () => void }) {
  const es = lang === 'es',
    input = useRef<HTMLInputElement>(null)
  const [data, setData] = useState<PreparedPackage | null>(null),
    [filename, setFilename] = useState('')
  const [phase, setPhase] = useState<ImportPhase | null>(null),
    [saving, setSaving] = useState(false)
  const [keep, setKeep] = useState(false),
    [drag, setDrag] = useState(false),
    [error, setError] = useState(''),
    [status, setStatus] = useState('')
  const [previews, setPreviews] = useState<string[]>([])
  const worker = useRef<Worker | null>(null),
    run = useRef(0),
    urls = useRef<string[]>([]),
    submitting = useRef(false)
  function clearUrls() {
    for (const url of urls.current) URL.revokeObjectURL(url)
    urls.current = []
  }
  useEffect(
    () => () => {
      run.current++
      worker.current?.terminate()
      clearUrls()
    },
    [],
  )
  async function open(file: File) {
    if (submitting.current) return
    const generation = ++run.current
    worker.current?.terminate()
    clearUrls()
    setData(null)
    setPreviews([])
    setError('')
    setStatus('')
    setKeep(false)
    setFilename(file.name)
    setPhase('unzip')
    try {
      if (!file.name.toLowerCase().endsWith('.apkg'))
        throw new Error(es ? 'Elige un archivo .apkg.' : 'Choose an .apkg file.')
      checkImportSize(file.size, es)
      const bytes = await file.arrayBuffer()
      if (generation !== run.current) return
      const background = new Worker(new URL('../engine/apkg.worker.ts', import.meta.url), {
        type: 'module',
        name: 'Anki import',
      })
      worker.current = background
      const raw = await new Promise<AnkiPackage>((resolve, reject) => {
        background.onerror = (event) => reject(new Error(event.message))
        background.onmessage = ({ data }) => {
          if (data.error) reject(new Error(data.error))
          else if (data.result) resolve(data.result)
          else if (generation === run.current && data.phase) setPhase(data.phase)
        }
        background.postMessage(bytes, [bytes])
      }).finally(() => background.terminate())
      if (generation !== run.current) return
      setPhase('sanitize')
      const prepared = await prepareAnkiContent(raw)
      if (generation !== run.current) return
      const media = new Map(prepared.media.map((asset) => [asset.filename, asset]))
      const cache = new Map<string, string>()
      const resolveMedia = async (name: string) => {
        const cached = cache.get(name)
        if (cached) return cached
        const asset = media.get(name)
        if (!asset || generation !== run.current) return
        const url = await previewMediaUrl(asset)
        if (!url) return
        if (generation !== run.current) {
          URL.revokeObjectURL(url)
          return
        }
        urls.current.push(url)
        cache.set(name, url)
        return url
      }
      const shown = await Promise.all(
        prepared.notes.slice(0, 3).map((note) =>
          renderCard(note.front_md, {
            ordinal: note.note_type === 'cloze' ? clozeOrdinals(note.front_md)[0] : undefined,
            media: resolveMedia,
          }),
        ),
      )
      if (generation === run.current) {
        setPreviews(shown)
        setData(prepared)
      }
    } catch (reason) {
      if (generation === run.current) setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      if (generation === run.current) setPhase(null)
    }
  }
  async function commit() {
    if (!data || submitting.current) return
    submitting.current = true
    setSaving(true)
    setError('')
    try {
      await db.importContent(data.decks, data.notes, data.media, keep ? data.schedules : [])
      onChange()
      setStatus(
        es
          ? `Importación completada · ${data.cardCount} tarjetas.`
          : `Import complete · ${data.cardCount} cards.`,
      )
      setData(null)
      setPreviews([])
      clearUrls()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }
  return (
    <div className="anki-view">
      <div className="page-title">
        <h1>{es ? 'Importar desde Anki' : 'Import from Anki'}</h1>
      </div>
      <div
        className={'anki-drop' + (drag ? ' dragging' : '')}
        onDragOver={(event) => {
          event.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDrag(false)
          const file = event.dataTransfer.files[0]
          if (file) void open(file)
        }}
      >
        <FileUp aria-hidden="true" />
        <h2>{es ? 'Arrastra tu mazo de Anki aquí' : 'Drop your Anki deck here'}</h2>
        <p>
          {es
            ? 'Tu archivo .apkg se procesa en este dispositivo.'
            : 'Your .apkg file is processed on this device.'}
        </p>
        <input
          ref={input}
          hidden
          type="file"
          accept=".apkg"
          aria-label="Anki package"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void open(file)
          }}
        />
        <button className="button" disabled={saving} onClick={() => input.current?.click()}>
          {es ? 'Elegir archivo .apkg' : 'Choose .apkg file'}
        </button>
      </div>
      {phase && <p role="status">{phases[phase][es ? 1 : 0]}</p>}
      {error && (
        <p role="alert" className="vault-error">
          {error}
        </p>
      )}
      {status && <p role="status">{status}</p>}
      {data && (
        <section className="panel anki-preview">
          <div className="anki-file">
            <Archive aria-hidden="true" />
            <h2>{filename}</h2>
          </div>
          <p>{data.decks.map((d) => d.name).join(' · ')}</p>
          <p>
            {data.notes.length} {es ? 'notas' : 'notes'} · {data.cardCount} {es ? 'tarjetas' : 'cards'} ·{' '}
            {data.media.length} {es ? 'adjuntos' : 'media files'} · {data.format}
          </p>
          <p>
            {[...new Set(data.notes.map((n) => n.note_type))]
              .map(
                (type) =>
                  ({
                    basic: es ? 'Básica' : 'Basic',
                    reversed: es ? 'Invertida' : 'Reversed',
                    cloze: 'Cloze',
                  })[type],
              )
              .join(' · ')}
          </p>
          {data.cleaned > 0 && (
            <p>
              {es
                ? 'Contenido externo o etiquetas eliminadas'
                : 'External content or unsupported markup removed'}{' '}
              · {data.cleaned} {es ? 'notas' : 'notes'}
            </p>
          )}
          {data.skipped > 0 && (
            <p>
              {es ? 'Notas sin pregunta válida omitidas' : 'Notes without a usable question skipped'} ·{' '}
              {data.skipped}
            </p>
          )}
          <h3>{es ? 'Vista previa' : 'Card preview'}</h3>
          <ul className="anki-samples">
            {previews.map((html, i) => (
              <li className="df-rich" key={i} dangerouslySetInnerHTML={{ __html: html }} />
            ))}
          </ul>
          <fieldset>
            <legend>{es ? 'Progreso de estudio' : 'Study progress'}</legend>
            <label>
              <input type="radio" name="anki-schedule" checked={!keep} onChange={() => setKeep(false)} />
              {es ? 'Empezar como nuevas' : 'Start as new cards'}
            </label>
            <label>
              <input type="radio" name="anki-schedule" checked={keep} onChange={() => setKeep(true)} />
              {es ? 'Conservar intervalos de Anki' : 'Keep Anki review intervals'} ({data.schedules.length})
            </label>
          </fieldset>
          <button
            className="button primary"
            disabled={!data.notes.length || saving}
            onClick={() => void commit()}
          >
            {saving
              ? es
                ? 'Importando…'
                : 'Importing…'
              : (es ? 'Importar ' : 'Import ') + data.cardCount + (es ? ' tarjetas' : ' cards')}
          </button>
        </section>
      )}
    </div>
  )
}
