import { checkImportSize } from '../engine/importBudget'
import { useEffect, useRef, useState } from 'react'
import { Archive, Download, FolderSync, Upload } from 'lucide-react'
import { db } from '../db/client'
import type { Backup } from '../db/types'
import { exportZip, importZip, mergeContent, parseDeck, type VaultContent } from '../engine/markdownVault'
import { exportCsv, exportJson, importCsv, importJson } from '../engine/portableBackup'
import {
  linkFolder,
  linkedFolder,
  replaceLibrary,
  syncFolder,
  unlinkFolder,
  type Resolution,
  type SyncResult,
} from '../engine/folderSync'
import './vault.css'

type Restore = { name: string } & ({ snapshot: Backup } | { sqlite: Uint8Array })
const formats = {
  zip: 'Markdown (.zip)',
  json: 'JSON (.json)',
  sqlite: 'SQLite (.sqlite)',
  csv: 'CSV (.csv)',
}
type Format = keyof typeof formats
function download(data: Uint8Array | string, format: Format) {
  const mime = {
    zip: 'application/zip',
    json: 'application/json',
    sqlite: 'application/vnd.sqlite3',
    csv: 'text/csv;charset=utf-8',
  }
  const file = new Blob([typeof data === 'string' ? data : new Uint8Array(data)], { type: mime[format] })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = 'deckforge-' + new Date().toISOString().slice(0, 10) + '.' + format
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export default function VaultView({ lang, onChange }: { lang: 'en' | 'es'; onChange: () => void }) {
  const es = lang === 'es'
  const file = useRef<HTMLInputElement>(null)
  const updating = useRef(false)
  const [format, setFormat] = useState<Format>('zip')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [folder, setFolder] = useState('')
  const [conflicts, setConflicts] = useState<string[]>([])
  const [choices, setChoices] = useState<Record<string, Resolution>>({})
  const [versions, setVersions] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<Restore | null>(null)
  const refresh = useRef(onChange)
  refresh.current = onChange
  useEffect(() => {
    let active = true
    linkedFolder()
      .then(async (link) => {
        if (!active || !link) return
        setFolder(link.dir.name)
        if ((await link.dir.queryPermission({ mode: 'readwrite' })) !== 'granted' || !active) return
        const result = await syncFolder(db, {}, false)
        if (active) {
          setConflicts(result.conflicts)
          setVersions(result.versions)
          if (result.read) refresh.current()
        }
      })
      .catch((reason) => {
        if (active) setError(String(reason instanceof Error ? reason.message : reason))
      })
    return () => {
      active = false
    }
  }, [])
  async function run(task: () => Promise<void>) {
    if (updating.current) return
    updating.current = true
    setBusy(true)
    setMessage('')
    setError('')
    try {
      await task()
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError'))
        setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      updating.current = false
      setBusy(false)
    }
  }
  async function exportFile() {
    if (format === 'sqlite') download(await db.exportSqlite(), format)
    else {
      const snapshot = await db.backup()
      const data =
        format === 'zip'
          ? await exportZip(snapshot)
          : format === 'json'
            ? exportJson(snapshot)
            : exportCsv(snapshot)
      download(data, format)
    }
    setMessage(es ? 'Archivo exportado.' : 'File exported.')
  }
  async function importFile(selected: File) {
    setPending(null)
    checkImportSize(selected.size, es)
    const suffix = selected.name.split('.').at(-1)?.toLowerCase()
    let content: VaultContent
    if (suffix === 'json') {
      setPending({ name: selected.name, snapshot: importJson(await selected.text()) })
      return
    }
    if (suffix === 'sqlite') {
      setPending({ name: selected.name, sqlite: new Uint8Array(await selected.arrayBuffer()) })
      return
    }
    if (suffix === 'csv') {
      const data = importCsv(await selected.text())
      if ('backup' in data) {
        setPending({ name: selected.name, snapshot: data.backup })
        return
      }
      content = data.content
    } else if (suffix === 'zip') content = await importZip(new Uint8Array(await selected.arrayBuffer()))
    else if (suffix === 'md') {
      const { deck, notes } = parseDeck(await selected.text())
      content = { decks: [deck], notes, media: [] }
    } else
      throw new Error(
        es
          ? 'Elige un archivo ZIP, Markdown, JSON, SQLite o CSV.'
          : 'Choose a ZIP, Markdown, JSON, SQLite or CSV file.',
      )
    await mergeContent(content, await db.backup(), (...args) => db.importContent(...args))
    onChange()
    setMessage(
      es
        ? `Importación completada · ${content.notes.length} notas.`
        : `Import complete · ${content.notes.length} notes.`,
    )
  }
  async function restore() {
    if (!pending) return
    await replaceLibrary(() =>
      'snapshot' in pending ? db.restoreBackup(pending.snapshot) : db.importSqlite(pending.sqlite),
    )
    setFolder('')
    setConflicts([])
    setChoices({})
    setVersions({})
    setPending(null)
    onChange()
    setMessage(es ? 'Biblioteca restaurada.' : 'Library restored.')
  }
  function showSync(result: SyncResult) {
    setConflicts(result.conflicts)
    setVersions(result.versions)
    setChoices({})
    if (result.read) onChange()
    if (!result.conflicts.length)
      setMessage(
        es
          ? `Carpeta sincronizada · ${result.read} leídos, ${result.written} escritos.`
          : `Folder synced · ${result.read} read, ${result.written} written.`,
      )
  }
  return (
    <div className="vault-view">
      <div className="page-title">
        <h1>{es ? 'Bóveda Markdown' : 'Markdown vault'}</h1>
      </div>
      <section className="panel vault-panel">
        <FolderSync aria-hidden="true" />
        <div>
          <h2>{es ? 'Carpeta local' : 'Local folder'}</h2>
          <p>
            {folder
              ? (es ? 'Carpeta vinculada' : 'Linked folder') + ' · ' + folder
              : window.showDirectoryPicker
                ? es
                  ? 'Edita tus mazos en Markdown y sincroniza los cambios con esta biblioteca.'
                  : 'Edit your decks as Markdown files and sync changes with this library.'
                : es
                  ? 'Usa el archivo ZIP para mover tus mazos y archivos multimedia en este navegador.'
                  : 'Use a Markdown ZIP to move decks and media in this browser.'}
          </p>
          {window.showDirectoryPicker && (
            <div className="vault-controls">
              {folder ? (
                <>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() => void run(async () => showSync(await syncFolder(db)))}
                  >
                    {es ? 'Sincronizar carpeta' : 'Sync folder'}
                  </button>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await unlinkFolder()
                        setFolder('')
                        setConflicts([])
                      })
                    }
                  >
                    {es ? 'Desvincular' : 'Unlink folder'}
                  </button>
                </>
              ) : (
                <button
                  className="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const dir = await window.showDirectoryPicker!({
                        id: 'deckforge-vault',
                        mode: 'readwrite',
                      })
                      await linkFolder(dir)
                      setFolder(dir.name)
                      showSync(await syncFolder(db))
                    })
                  }
                >
                  {es ? 'Vincular carpeta local' : 'Link local folder'}
                </button>
              )}
            </div>
          )}
          {conflicts.length > 0 && (
            <div className="vault-conflicts">
              <h3>{es ? 'Cambios en ambos sitios' : 'Changes on both sides'}</h3>
              <p>
                {es
                  ? 'Elige la versión que se conservará en cada archivo.'
                  : 'Choose which version to keep for each file.'}
              </p>
              {conflicts.map((path) => (
                <label key={path}>
                  {path}
                  <select
                    value={choices[path] || ''}
                    onChange={(event) => setChoices({ ...choices, [path]: event.target.value as Resolution })}
                  >
                    <option value="">{es ? 'Elegir versión' : 'Choose version'}</option>
                    <option value="local">{es ? 'Biblioteca' : 'Library'}</option>
                    <option value="disk">{es ? 'Carpeta' : 'Folder'}</option>
                  </select>
                </label>
              ))}
              <button
                className="button"
                disabled={busy || conflicts.some((path) => !choices[path])}
                onClick={() => void run(async () => showSync(await syncFolder(db, choices, true, versions)))}
              >
                {es ? 'Aplicar selección' : 'Apply selections'}
              </button>
            </div>
          )}
        </div>
      </section>
      <section className="panel vault-panel">
        <Download aria-hidden="true" />
        <div>
          <h2>{es ? 'Exportar biblioteca' : 'Export library'}</h2>
          <p>
            {format === 'zip'
              ? es
                ? 'Un archivo Markdown por mazo y una carpeta para los adjuntos.'
                : 'One Markdown file per deck, with attachments in a media folder.'
              : es
                ? 'Copia completa de tus mazos, archivos multimedia y progreso de estudio.'
                : 'A complete copy of your decks, media and study progress.'}
          </p>
          <div className="vault-controls">
            <label>
              {es ? 'Formato' : 'Format'}
              <select value={format} onChange={(event) => setFormat(event.target.value as Format)}>
                {Object.entries(formats).map(([key, title]) => (
                  <option key={key} value={key}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
            <button className="button primary" disabled={busy} onClick={() => void run(exportFile)}>
              <Archive size={16} />
              {es ? 'Exportar' : 'Export'}
            </button>
          </div>
        </div>
      </section>
      <section className="panel vault-panel">
        <Upload aria-hidden="true" />
        <div>
          <h2>{es ? 'Importar archivo' : 'Import a file'}</h2>
          <p>
            {es
              ? 'Los archivos Markdown añaden o actualizan notas y conservan sus repasos. También puedes restaurar una copia de seguridad.'
              : 'Markdown files add or update notes and preserve their reviews. You can also restore a library backup.'}
          </p>
          <input
            ref={file}
            type="file"
            accept=".zip,.md,.json,.sqlite,.csv"
            aria-label={es ? 'Archivo de bóveda' : 'Vault file'}
            hidden
            onChange={(event) => {
              const selected = event.target.files?.[0]
              event.target.value = ''
              if (selected) void run(() => importFile(selected))
            }}
          />
          <button className="button" disabled={busy} onClick={() => file.current?.click()}>
            {es ? 'Elegir archivo' : 'Choose file'}
          </button>
          {pending && (
            <div
              className="vault-restore"
              role="group"
              aria-label={es ? 'Restaurar copia' : 'Restore backup'}
            >
              <strong>{pending.name}</strong>
              <p>
                {es
                  ? 'Restaurar esta copia reemplazará la biblioteca y todo su historial de estudio en este dispositivo. Se desvinculará la carpeta local para conservar sus archivos.'
                  : 'Restoring this backup will replace the library and its entire study history on this device. The local folder will be unlinked to preserve its files.'}
              </p>
              <div className="vault-controls">
                <button className="button" disabled={busy} onClick={() => setPending(null)}>
                  {es ? 'Cancelar' : 'Cancel'}
                </button>
                <button className="button primary" disabled={busy} onClick={() => void run(restore)}>
                  {es ? 'Reemplazar biblioteca' : 'Replace library'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
      <p role="status">{busy ? (es ? 'Procesando…' : 'Working…') : message}</p>
      {error && (
        <p role="alert" className="vault-error">
          {error}
        </p>
      )}
    </div>
  )
}
