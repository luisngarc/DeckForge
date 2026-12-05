import { z } from 'zod'
import type { Backup, DeckInput, Media, NoteType } from '../db/types'
import type { VaultContent } from './markdownVault'

const id = z.string().min(1)
const count = z.number().int().nonnegative()
const isoDate = z.string().refine((value) => Number.isFinite(Date.parse(value)), 'Invalid date')
const type = z.enum(['basic', 'reversed', 'cloze'])
const deck = z.object({
  id,
  name: id,
  slug: id,
  parent_id: id.nullable(),
  description: z.string(),
  desired_retention: z.number().min(0.75).max(0.97),
  maximum_interval: z.number().int().min(1).max(36500).optional(),
  bury_siblings: z.boolean().optional(),
  leech_threshold: z.number().int().min(1).max(100).optional(),
  new_cards_per_day: count,
  max_reviews_per_day: count,
  total: count.default(0),
  due: count.default(0),
  new_count: count.default(0),
})
const note = z.object({
  id,
  deck_id: id,
  note_type: type,
  front_md: z.string(),
  back_md: z.string(),
  extra_md: z.string(),
  tags: z.array(z.string()),
  source_ref: z.string().nullable(),
  content_hash: z.string(),
})
const card = z.object({
  id,
  note_id: id,
  deck_id: id,
  ordinal: count,
  state: count.max(3),
  due_at: isoDate,
  stability: z.number().nonnegative(),
  difficulty: z.number().nonnegative(),
  elapsed_days: count,
  scheduled_days: count,
  reps: count,
  lapses: count,
  last_review_at: isoDate.nullable(),
  suspended: count.max(1),
  buried_until: z.string().nullable(),
  created_at: isoDate,
  updated_at: isoDate,
})
const log = z.object({
  id,
  card_id: id,
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  state_before: count.max(3),
  stability_before: z.number(),
  difficulty_before: z.number(),
  due_before: isoDate,
  scheduled_days: count,
  elapsed_days: count,
  duration_ms: count,
  reviewed_at: isoDate,
  local_day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
})
const jsonSchema = z.object({
  version: z.literal(1),
  decks: z.array(deck),
  notes: z.array(note),
  cards: z.array(card),
  review_logs: z.array(log),
  media: z.array(z.object({ filename: id, mime_type: id, data: z.string() })),
})
function encode(data: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192))
  return btoa(binary)
}
function decode(asset: { filename: string; mime_type: string; data: string }): Media {
  return { ...asset, data: Uint8Array.from(atob(asset.data), (c) => c.charCodeAt(0)) }
}
export function exportJson(backup: Backup): string {
  return JSON.stringify(
    { ...backup, media: backup.media.map((media) => ({ ...media, data: encode(media.data) })) },
    null,
    2,
  )
}
export function importJson(text: string): Backup {
  const validated = jsonSchema.parse(JSON.parse(text))
  return { ...validated, media: validated.media.map(decode) }
}

const csvHeader = [
  'deck',
  'front',
  'back',
  'type',
  'tags',
  'extra',
  'id',
  'deck_id',
  'source',
  'deck_settings',
  'record',
  'data',
]
// Include locale-specific formula prefixes and controls some spreadsheet importers trim.
const spreadsheetPrefix = /^(?:['\t\r\n]|\s*[=+@＝＋－＠-])/
function cells(row: string[]): string {
  // Apostrophe-escape formula cells for spreadsheet programs. Double an intentional leading
  // apostrophe so importing our CSV recovers the author's exact Markdown.
  return row
    .map((value) => {
      const safe = spreadsheetPrefix.test(value) ? "'" + value : value
      return '"' + safe.replaceAll('"', '""') + '"'
    })
    .join(',')
}

export function exportCsv(backup: Backup): string {
  const decks = new Map(backup.decks.map((item) => [item.id, item]))
  const rows = [cells(csvHeader)]
  for (const note of backup.notes) {
    const current = decks.get(note.deck_id)!
    rows.push(
      cells([
        current.name,
        note.front_md,
        note.back_md,
        note.note_type,
        JSON.stringify(note.tags),
        note.extra_md,
        note.id,
        current.id,
        note.source_ref ?? '',
        '',
        'note',
        JSON.stringify({ source_ref: note.source_ref, content_hash: note.content_hash }),
      ]),
    )
  }
  const addRecord = (record: string, data: unknown) =>
    rows.push(cells([...Array<string>(10).fill(''), record, JSON.stringify(data)]))
  for (const item of backup.decks) addRecord('deck', item)
  for (const item of backup.cards) addRecord('card', item)
  for (const item of backup.review_logs) addRecord('review', item)
  for (const item of backup.media) addRecord('media', { ...item, data: encode(item.data) })
  // A format record distinguishes an empty full backup from a generic CSV of notes.
  addRecord('format', { version: 1 })
  return rows.join('\r\n') + '\r\n'
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  const source = text.replace(/^\uFEFF/, '')
  let row: string[] = [],
    cell = '',
    quoted = false,
    closed = false
  const finish = () => {
    row.push(cell)
    cell = ''
    closed = false
  }
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (source[i + 1] === '"') {
        cell += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (c === ',') finish()
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && source[i + 1] === '\n') i++
      finish()
      rows.push(row)
      row = []
    } else if (c === '"' && !cell && !closed) quoted = true
    else if (closed || c === '"') throw new Error('Invalid quoted CSV field.')
    else cell += c
  }
  if (quoted) throw new Error('Unclosed quoted CSV field.')
  if (row.length || cell || closed) {
    finish()
    rows.push(row)
  }
  return rows
}

export type CsvImport = { backup: Backup } | { content: VaultContent }
export function importCsv(text: string): CsvImport {
  const [header, ...rows] = parseCsv(text)
  if (!header?.includes('front') || !header.includes('back'))
    throw new Error('CSV needs front and back columns.')
  const complete =
    csvHeader.every((column) => header.includes(column)) &&
    rows.some((row) => row[header.indexOf('record')] === 'format')
  const content: VaultContent = { decks: [], notes: [], media: [] }
  const decks = new Map<string, DeckInput>()
  const full = {
    version: 1,
    decks: [] as unknown[],
    notes: [] as unknown[],
    cards: [] as unknown[],
    review_logs: [] as unknown[],
    media: [] as unknown[],
  }
  for (const row of rows) {
    if (row.every((s) => s === '')) continue
    if (row.length !== header.length) throw new Error('CSV column count does not match the header.')
    const get = (column: string) => {
      const value = row[header.indexOf(column)] ?? ''
      return complete && value.startsWith("'") && spreadsheetPrefix.test(value.slice(1)) ? value.slice(1) : value
    }
    const kind = complete ? get('record') : 'note'
    if (kind !== 'note') {
      const data: unknown = JSON.parse(get('data'))
      switch (kind) {
        case 'format':
          z.object({ version: z.literal(1) }).parse(data)
          break
        case 'deck':
          full.decks.push(data)
          break
        case 'card':
          full.cards.push(data)
          break
        case 'review':
          full.review_logs.push(data)
          break
        case 'media':
          full.media.push(data)
          break
        default:
          throw new Error('Unknown CSV record: ' + kind)
      }
      continue
    }
    const deckName = get('deck') || 'CSV import'
    const deckId = get('deck_id') || 'csv:' + deckName
    if (!decks.has(deckId)) decks.set(deckId, { id: deckId, name: deckName })
    const tagCell = get('tags')
    const tags = tagCell.startsWith('[')
      ? z.array(z.string()).parse(JSON.parse(tagCell))
      : tagCell.split(/[,\s]+/).filter(Boolean)
    const noteType: NoteType = type.parse(get('type') || 'basic')
    const value = {
      id: get('id') || crypto.randomUUID(),
      deck_id: deckId,
      note_type: noteType,
      front_md: get('front'),
      back_md: get('back'),
      extra_md: get('extra'),
      tags,
      source_ref: get('source') || null,
    }
    if (!value.front_md.trim()) throw new Error('Missing question in CSV.')
    if (complete)
      full.notes.push({
        ...value,
        ...z
          .object({ source_ref: z.string().nullable(), content_hash: z.string() })
          .parse(JSON.parse(get('data'))),
      })
    else content.notes.push(value)
  }
  if (complete) return { backup: importJson(JSON.stringify(full)) }
  content.decks.push(...decks.values())
  if (!content.notes.length) throw new Error('CSV has no notes.')
  return { content }
}
