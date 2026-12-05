import { mediaFromFile } from './mediaFile'
import { unzipSync } from 'fflate'
import { expandFrames } from './zstdFrames'
import { checkImportSize, collectionByteLimit as budget, zipEntryFilter } from './importBudget'
import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import type { DeckInput, ImportedSchedule, Media, NoteType } from '../db/types'
import { openMemoryImage, ordinaryTables } from '../db/sqliteImage'
import { protoFields, mediaManifest } from './ankiProto'
import { clozeOrdinals } from './cloze'

export type ImportPhase = 'unzip' | 'collection' | 'media' | 'sanitize'
interface AnkiCard {
  nid: number
  did: number
  ord: number
  type: number
  due: number
  ivl: number
  factor: number
  reps: number
  lapses: number
}
export interface RawAnkiNote {
  id: string
  deck_id: string
  type: NoteType
  fields: string[]
  tags: string[]
  source_ref: string
}
export interface AnkiPackage {
  format: string
  decks: DeckInput[]
  notes: RawAnkiNote[]
  media: Media[]
  schedules: ImportedSchedule[]
  skipped: number
}
const decoder = new TextDecoder('utf-8', { fatal: true })
function legacyMedia(bytes: Uint8Array): { index: string; name: string; size?: number }[] {
  const parsed: unknown = JSON.parse(decoder.decode(bytes))
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new Error('Invalid Anki media manifest.')
  return Object.entries(parsed).map(([index, name]) => {
    if (!/^\d+$/.test(index) || typeof name !== 'string') throw new Error('Invalid Anki media mapping.')
    return { index, name }
  })
}
function makeDeck(name: string, decks: Map<string, DeckInput>) {
  const parts = name
    .split(/::|\u001f/)
    .map((x) => x.trim())
    .filter(Boolean)
  if (!parts.length) parts.push('Imported deck')
  let parent: string | null = null
  for (let i = 0; i < parts.length; i++) {
    const path = parts.slice(0, i + 1)
    const id = 'anki-deck:' + JSON.stringify(path)
    if (!decks.has(id))
      decks.set(id, {
        id,
        name: parts[i],
        parent_id: parent,
        slug: 'anki/' + path.map((part) => encodeURIComponent(part).replaceAll('.', '%2E')).join('/'),
      })
    parent = id
  }
  return parent!
}
export function readAnkiPackage(
  bytes: Uint8Array,
  sqlite: Sqlite3Static,
  progress: (phase: ImportPhase) => void = () => {},
  now = new Date(),
): AnkiPackage {
  checkImportSize(bytes.length)
  progress('unzip')
  const files = unzipSync(bytes, {
    filter: zipEntryFilter((name) => /^(?:collection\.anki(?:2|21|21b)|media|\d+)$/.test(name)),
  })
  const format = ['anki21b', 'anki21', 'anki2'].find((ext) => Object.hasOwn(files, 'collection.' + ext))
  if (!format) throw new Error('This archive has no supported Anki collection.')
  progress('collection')
  const modern = format === 'anki21b',
    packed = files['collection.' + format]
  const image = modern ? expandFrames(packed, budget) : packed
  let size = image.byteLength
  const source = openMemoryImage(sqlite, image, true)
  const decks = new Map<string, DeckInput>(),
    notes: RawAnkiNote[] = [],
    schedules: ImportedSchedule[] = []
  let skipped = 0
  try {
    const tableNames = ordinaryTables(source)
    if (!['col', 'notes', 'cards'].every((name) => tableNames.has(name)))
      throw new Error('Invalid Anki collection tables.')
    const deckNames = new Map<number, string>(),
      models = new Map<number, { cloze: boolean; templates: number }>()
    if (tableNames.has('decks') && tableNames.has('notetypes') && tableNames.has('templates')) {
      for (const row of source.selectObjects('SELECT id,name FROM decks'))
        deckNames.set(Number(row.id), String(row.name))
      for (const row of source.selectObjects('SELECT id,config FROM notetypes')) {
        const config = row.config as Uint8Array
        models.set(Number(row.id), {
          cloze: protoFields(config).some((field) => field.id === 1 && field.value === 1),
          templates: 0,
        })
      }
      for (const row of source.selectObjects('SELECT ntid,count(*) cnt FROM templates GROUP BY ntid')) {
        const model = models.get(Number(row.ntid))
        if (model) model.templates = Number(row.cnt)
      }
    } else {
      const row = source.selectObject('SELECT decks,models FROM col LIMIT 1')
      const deckRows = JSON.parse(String(row?.decks || '{}')) as Record<string, { name: string }>
      for (const [id, deck] of Object.entries(deckRows)) deckNames.set(Number(id), deck.name)
      const modelRows = JSON.parse(String(row?.models || '{}')) as Record<
        string,
        { type: number; tmpls: unknown[] }
      >
      for (const [id, model] of Object.entries(modelRows))
        models.set(Number(id), { cloze: model.type === 1, templates: model.tmpls?.length || 0 })
    }
    const created = Number(source.selectValue('SELECT crt FROM col LIMIT 1'))
    const elapsed = Math.floor((now.getTime() / 1000 - created) / 86400)
    const byNote = new Map<number, AnkiCard[]>()
    for (const c of source.selectObjects(
      'SELECT nid,did,ord,type,due,ivl,factor,reps,lapses FROM cards ORDER BY nid,ord',
    ) as unknown as AnkiCard[]) {
      const siblings = byNote.get(c.nid) ?? []
      siblings.push(c)
      byNote.set(c.nid, siblings)
    }
    for (const row of source.selectObjects('SELECT id,guid,mid,flds,tags FROM notes ORDER BY id')) {
      const siblings = byNote.get(Number(row.id)),
        fields = String(row.flds).split('\x1f')
      if (!siblings?.length || !fields[0]?.trim()) {
        skipped++
        continue
      }
      const destination = makeDeck(deckNames.get(siblings[0].did) || 'Imported deck', decks)
      const model = models.get(Number(row.mid))
      const clozes = clozeOrdinals(fields[0])
      const type = clozes.length ? 'cloze' : model?.templates === 2 ? 'reversed' : 'basic'
      if (model?.cloze && !clozes.length) {
        skipped++
        continue
      }
      const id = 'anki-note:' + String(row.guid || row.id)
      notes.push({
        id,
        deck_id: destination,
        type,
        fields,
        tags: String(row.tags ?? '')
          .trim()
          .split(/\s+/)
          .filter(Boolean),
        source_ref: 'anki:' + row.id,
      })
      for (const c of siblings) {
        if (c.type !== 2 || !(c.ivl > 0)) continue
        const ordinal = type === 'cloze' ? c.ord + 1 : c.ord
        if (
          (type === 'cloze' && !clozes.includes(ordinal)) ||
          (type === 'basic' && ordinal !== 0) ||
          (type === 'reversed' && ordinal > 1)
        )
          continue
        const days = Math.min(36500, Math.max(1, c.ivl)),
          dueDays = created > 0 ? Math.max(0, Math.min(36500, c.due - elapsed)) : days
        schedules.push({
          note_id: id,
          ordinal,
          stability: days,
          difficulty: Math.min(10, Math.max(1, 5 + (2500 - c.factor) / 500)),
          reps: c.reps,
          lapses: c.lapses,
          scheduled_days: days,
          due_at: new Date(now.getTime() + dueDays * 86400000).toISOString(),
        })
      }
    }
  } finally {
    source.close()
  }
  progress('media')
  const media: Media[] = []
  if (files.media) {
    const manifestBytes = modern ? expandFrames(files.media, budget - size) : files.media
    size += manifestBytes.length
    const entries = modern ? mediaManifest(manifestBytes) : legacyMedia(manifestBytes)
    const names = new Set<string>()
    for (const entry of entries) {
      if (
        !entry.name ||
        /[\\/:\u0000-\u001f]/.test(entry.name) ||
        ['.', '..'].includes(entry.name) ||
        names.has(entry.name)
      )
        throw new Error('Invalid or duplicate attachment name.')
      names.add(entry.name)
      if (!Object.hasOwn(files, entry.index)) throw new Error('Missing media file: ' + entry.name)
      const data = modern ? expandFrames(files[entry.index], budget - size) : files[entry.index]
      size += data.byteLength
      if (size > budget || (entry.size !== undefined && data.length !== entry.size))
        throw new Error('Invalid attachment size.')
      media.push(mediaFromFile(entry.name, data))
    }
  }
  return { format, decks: [...decks.values()], notes, media, schedules, skipped }
}
