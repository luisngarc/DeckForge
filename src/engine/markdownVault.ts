import { checkImportSize, zipEntryFilter } from './importBudget'
import { mediaFromFile, validatePath } from './mediaFile'
export { validatePath } from './mediaFile'
import { parse, stringify } from 'yaml'
import { z } from 'zod'
import type { Backup, DeckInput, Media, NoteInput } from '../db/types'
import { contentHash } from './contentHash'

export interface VaultContent {
  decks: DeckInput[]
  notes: NoteInput[]
  media: Media[]
}
type Identified<T> = T & { id: string }
const metaSchema = z.object({
  format_version: z.literal(1),
  escaped_structural_lines: z.boolean().optional(),
  deck: z.string().min(1),
  slug: z.string().min(1),
  deck_id: z.string().min(1).optional(),
  parent_id: z.string().nullable().optional(),
  description: z.string().optional(),
  desired_retention: z.number().min(0.75).max(0.97).optional(),
  maximum_interval: z.number().int().min(1).max(36500).optional(),
  bury_siblings: z.boolean().optional(),
  leech_threshold: z.number().int().min(1).max(100).optional(),
  new_cards_per_day: z.number().int().nonnegative().optional(),
  max_reviews_per_day: z.number().int().nonnegative().optional(),
})
const comment = /^<!-- card:id=(\S+) type=(basic|reversed|cloze) tags=([^ ]*)(?: source=(\S*))? -->$/
const structural = /^(\\*)(?=## (?:Q|A|Extra)$|---$|<!-- card:id=)/
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })

/** Track fenced blocks so literal examples of vault syntax are ordinary card content. */
function outsideFences(lines: string[], consume: (line: string, structural: boolean) => void) {
  let fence = ''
  for (const line of lines) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    const outside = !fence
    if (marker && !fence) fence = marker[1]
    else if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim())
      fence = ''
    consume(line, outside && !marker)
  }
}

function escapeBody(body: string) {
  return body
    .split('\n')
    .map((line) => line.replace(structural, '\\$1'))
    .join('\n')
}

export function serializeDeck(
  deck: Identified<DeckInput> & { slug: string },
  notes: Array<Identified<NoteInput>>,
): string {
  const header = stringify(
    {
      deck: deck.name,
      slug: deck.slug,
      deck_id: deck.id,
      parent_id: deck.parent_id ?? null,
      description: deck.description ?? '',
      desired_retention: deck.desired_retention ?? 0.9,
      maximum_interval: deck.maximum_interval ?? 36500,
      bury_siblings: deck.bury_siblings ?? true,
      leech_threshold: deck.leech_threshold ?? 8,
      new_cards_per_day: deck.new_cards_per_day ?? 20,
      max_reviews_per_day: deck.max_reviews_per_day ?? 200,
      format_version: 1,
      escaped_structural_lines: true,
    },
    { lineWidth: 0 },
  ).trimEnd()
  const records = [...notes]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((note) => {
      const tags = (note.tags ?? []).map(encodeURIComponent).join(',')
      const source = note.source_ref == null ? '' : ' source=' + encodeURIComponent(note.source_ref)
      const lines = [
        `<!-- card:id=${encodeURIComponent(note.id)} type=${note.note_type} tags=${tags}${source} -->`,
      ]
      if (note.note_type !== 'cloze') lines.push('## Q')
      lines.push(escapeBody(note.front_md))
      if (note.note_type !== 'cloze' || note.back_md) lines.push('', '## A', escapeBody(note.back_md))
      if (note.extra_md) lines.push('', '## Extra', escapeBody(note.extra_md))
      return lines.join('\n')
    })
  return '---\n' + header + '\n---\n\n' + records.join('\n\n---\n\n') + '\n'
}

export function parseDeck(markdown: string): {
  deck: Identified<DeckInput> & { slug: string }
  notes: Array<Identified<NoteInput>>
} {
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'))
  if (!match) throw new Error('Missing deck frontmatter.')
  const meta = metaSchema.parse(parse(match[1], { maxAliasCount: 0 }))
  validatePath(meta.slug)
  const deck = {
    id: meta.deck_id ?? 'vault:' + meta.slug,
    name: meta.deck,
    slug: meta.slug,
    parent_id: meta.parent_id ?? null,
    description: meta.description ?? '',
    desired_retention: meta.desired_retention ?? 0.9,
    maximum_interval: meta.maximum_interval ?? 36500,
    bury_siblings: meta.bury_siblings ?? true,
    leech_threshold: meta.leech_threshold ?? 8,
    new_cards_per_day: meta.new_cards_per_day ?? 20,
    max_reviews_per_day: meta.max_reviews_per_day ?? 200,
  }
  const normalized = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const body = normalized.slice(match[0].length).replace(/^\n/, '').replace(/\n$/, '')
  const notes: Array<Identified<NoteInput>> = []
  let current: Identified<NoteInput> | undefined
  let section: 'front_md' | 'back_md' | 'extra_md' = 'front_md'
  const buffer: string[] = []
  const seen = new Set<string>()
  const flush = () => {
    if (current) current[section] = buffer.join('\n')
    buffer.length = 0
  }
  function readLine(line: string, outside: boolean) {
    const marker = outside && comment.exec(line)
    if (marker) {
      if (current && buffer.slice(-3).join('\n') === '\n---\n') buffer.splice(-3)
      flush()
      const id = decodeURIComponent(marker[1])
      if (seen.has(id)) throw new Error('Duplicate card id: ' + id)
      seen.add(id)
      current = {
        id,
        deck_id: deck.id,
        note_type: marker[2] as NoteInput['note_type'],
        front_md: '',
        back_md: '',
        extra_md: '',
        tags: marker[3] ? marker[3].split(',').map(decodeURIComponent) : [],
        source_ref: marker[4] === undefined ? null : decodeURIComponent(marker[4]),
      }
      notes.push(current)
      section = 'front_md'
      return
    }
    if (!current) {
      if (line.trim()) throw new Error('Expected a card marker before the question.')
      return
    }
    if (outside && ['## Q', '## A', '## Extra'].includes(line)) {
      if (buffer.at(-1) === '') buffer.pop()
      flush()
      section = line === '## Q' ? 'front_md' : line === '## A' ? 'back_md' : 'extra_md'
    } else {
      buffer.push(outside && line.startsWith('\\') && structural.test(line) ? line.slice(1) : line)
    }
  }
  const lines = body.split('\n')
  if (meta.escaped_structural_lines) lines.forEach((line) => readLine(line, true))
  else outsideFences(lines, readLine)
  flush()
  return { deck, notes }
}

export type VaultFiles = Map<string, Uint8Array>
export function vaultFiles(backup: Pick<Backup, 'notes' | 'decks' | 'media'>): VaultFiles {
  const files: VaultFiles = new Map()
  const byDeck = new Map<string, typeof backup.notes>()
  for (const note of backup.notes) {
    const notes = byDeck.get(note.deck_id) || []
    notes.push(note)
    byDeck.set(note.deck_id, notes)
  }
  for (const deck of backup.decks) {
    const path = 'decks/' + validatePath(deck.slug) + '.md'
    if (files.has(path)) throw new Error('Duplicate deck path: ' + path)
    files.set(path, encoder.encode(serializeDeck(deck, byDeck.get(deck.id) || [])))
  }
  for (const media of backup.media) {
    mediaFromFile(media.filename, media.data)
    files.set('media/' + media.filename, media.data)
  }
  return files
}

export function isVaultFile(path: string) {
  return (path.startsWith('decks/') && path.endsWith('.md')) || /^media\/[^/]+$/.test(path)
}

export function readVaultFiles(files: VaultFiles): VaultContent {
  const content: VaultContent = { decks: [], notes: [], media: [] }
  const deckIds = new Set<string>(),
    noteIds = new Set<string>(),
    slugs = new Set<string>()
  for (const [path, data] of files) {
    if (!isVaultFile(path)) continue
    validatePath(path)
    if (path.startsWith('media/')) {
      content.media.push(mediaFromFile(path.slice('media/'.length), data))
      continue
    }
    const { deck, notes } = parseDeck(decoder.decode(data))
    if (deckIds.has(deck.id) || slugs.has(deck.slug)) throw new Error('Duplicate deck: ' + deck.name)
    slugs.add(deck.slug)
    deckIds.add(deck.id)
    for (const note of notes) {
      if (noteIds.has(note.id)) throw new Error('Duplicate note: ' + note.id)
      noteIds.add(note.id)
    }
    content.decks.push(deck)
    content.notes.push(...notes)
  }
  if (!content.decks.length && !content.media.length)
    throw new Error('The vault has no deck files or attachments.')
  return content
}

export async function exportZip(backup: Backup): Promise<Uint8Array> {
  const { zipSync } = await import('fflate')
  return zipSync(Object.fromEntries(vaultFiles(backup)), { level: 4, mtime: new Date(2000, 0, 1) })
}
export async function importZip(bytes: Uint8Array): Promise<VaultContent> {
  checkImportSize(bytes.length)
  const { unzipSync } = await import('fflate')
  const files = unzipSync(bytes, {
    filter: zipEntryFilter((path) => {
      if (!isVaultFile(path)) return false
      validatePath(path)
      return true
    }),
  })
  return readVaultFiles(new Map(Object.entries(files)))
}

/** Content-only imports match the slug of a pre-existing, manually authored deck. */
export async function mergeContent(
  incoming: VaultContent,
  local: Backup,
  write: (decks: DeckInput[], notes: NoteInput[], media: Media[]) => Promise<void>,
) {
  const ids = new Map<string, string>()
  const slugs = new Map(local.decks.map((deck) => [deck.slug, deck.id]))
  for (const deck of incoming.decks) {
    if (deck.id?.startsWith('vault:') && deck.slug && slugs.has(deck.slug))
      ids.set(deck.id, slugs.get(deck.slug)!)
  }
  const decks = incoming.decks.map((deck) => ({
    ...deck,
    id: ids.get(deck.id!) ?? deck.id,
    parent_id: ids.get(deck.parent_id!) ?? deck.parent_id,
  }))
  const existing = new Map(local.notes.map((note) => [note.id, note]))
  const notes = await Promise.all(
    incoming.notes.map(async (note) => {
      const candidate = { ...note, deck_id: ids.get(note.deck_id) ?? note.deck_id }
      const previous = note.id ? existing.get(note.id) : undefined
      return previous?.deck_id === candidate.deck_id &&
        previous.content_hash === (await contentHash(candidate))
        ? null
        : candidate
    }),
  )
  await write(
    decks,
    notes.filter((note) => note !== null),
    incoming.media,
  )
}
