import { describe, it, expect, vi } from 'vitest'
import { contentHash } from '../../src/engine/contentHash'
import {
  serializeDeck,
  parseDeck,
  exportZip,
  importZip,
  mergeContent,
  validatePath,
} from '../../src/engine/markdownVault'
import { exportCsv, exportJson, importCsv, importJson } from '../../src/engine/portableBackup'
import { syncDirection } from '../../src/engine/folderSync'
import type { Backup, Deck, Note } from '../../src/db/types'

const deck: Deck = {
  id: 'a',
  name: 'Math: λ',
  slug: 'science/math',
  description: 'Read and recall',
  parent_id: null,
  desired_retention: 0.91,
  new_cards_per_day: 11,
  max_reviews_per_day: 99,
  total: 3,
  due: 0,
  new_count: 3,
}
const base: Note = {
  id: '1',
  deck_id: 'a',
  note_type: 'basic',
  front_md: '**Question**\n\n## A\n\n```md\n## Extra\n---\n```\n',
  back_md: '="x", $x^2$\n\n',
  extra_md: '![](media://s.png)',
  tags: ['math', 'with space', 'comma,tag'],
  source_ref: 'PDF p. 3',
  content_hash: '',
}
const notes: Note[] = [
  base,
  { ...base, id: '2', note_type: 'reversed', front_md: "'input", back_md: 'terminus\n---\n' },
  {
    ...base,
    id: '3',
    note_type: 'cloze',
    front_md: '{{c1::a::hint}} × {{c2::b}}',
    back_md: '',
    extra_md: '',
    source_ref: null,
  },
]
const backup: Backup = {
  version: 1,
  decks: [deck],
  notes,
  cards: [],
  review_logs: [],
  media: [{ filename: 's.png', mime_type: 'image/png', data: Uint8Array.of(0, 17, 255) }],
}

describe('portable vault', () => {
  it('round-trips deck settings, Basic/Reversed/Cloze, separators in prose, fences, tags and trailing whitespace', () => {
    const encoded = serializeDeck(deck, notes)
    const result = parseDeck(encoded)
    expect(result.deck).toMatchObject({
      id: deck.id,
      slug: deck.slug,
      parent_id: null,
      desired_retention: 0.91,
    })
    expect(result.notes).toEqual(notes.map(({ content_hash: _, ...note }) => note))
    expect(serializeDeck(result.deck, result.notes)).toBe(encoded)
  })
  it('preserves unfinished fences, literal boundaries and subsequent notes through ZIP', async () => {
    const tricky = [
      {
        ...base,
        front_md: [
          'What does this print?',
          '```ts',
          '## A',
          '\\## Extra',
          '---',
          '<!-- card:id=example type=basic tags= -->',
          'let value=2',
        ].join('\n'),
        back_md: 'Two',
        extra_md: '\`\`\`sql\nSELECT 2',
      },
      { ...base, id: 'after', front_md: 'The next card', back_md: 'Its own answer' },
    ]
    const restored = await importZip(await exportZip({ ...backup, notes: tricky }))
    expect(restored.notes).toEqual(tricky.map(({ content_hash: _, ...note }) => note))
  })
  it('reads legacy fenced examples containing unescaped section names', () => {
    const md = [
      '---',
      'deck: Original',
      'slug: original',
      'format_version: 1',
      '---',
      '',
      '<!-- card:id=one type=basic tags= -->',
      '## Q',
      '```md',
      '## A',
      '---',
      '```',
      '',
      '## A',
      'Answer',
    ].join('\n')
    expect(parseDeck(md).notes[0]).toMatchObject({ front_md: '```md\n## A\n---\n```', back_md: 'Answer' })
  })
  it('accepts hand-authored canonical frontmatter from the specification', () => {
    const md =
      '---\ndeck: Computer Science / System Design\nslug: cs/system-design\nformat_version: 1\n---\n\n<!-- card:id=one type=cloze tags=sql -->\n{{c1::MVCC}} avoids locks.\n'
    expect(parseDeck(md).notes[0]).toMatchObject({
      id: 'one',
      note_type: 'cloze',
      front_md: '{{c1::MVCC}} avoids locks.',
    })
  })
  it('rejects duplicate IDs, lossy files and unsafe file paths', () => {
    const md = serializeDeck(deck, [base, base])
    expect(() => parseDeck(md)).toThrow('Duplicate card')
    expect(() => parseDeck('plain notes')).toThrow()
    expect(() => validatePath('cs/../../other')).toThrow()
    expect(() => validatePath('C:\\Temp')).toThrow()
  })
  it('preserves local media bytes in a ZIP', async () => {
    const restored = await importZip(await exportZip(backup))
    expect(restored.media).toEqual(backup.media)
    expect(restored.notes[0].extra_md).toBe('![](media://s.png)')
  })
  it('updates externally edited note content by stable ID and skips an identical SHA-256', async () => {
    const known = { ...base, content_hash: await contentHash(base) }
    const write = vi.fn().mockResolvedValue(undefined)
    const incoming = {
      decks: [deck],
      notes: [
        { ...base, front_md: 'Revised question' },
        { ...notes[1], content_hash: await contentHash(notes[1]) },
      ],
      media: [],
    }
    await mergeContent(
      incoming,
      { ...backup, notes: [known, { ...notes[1], content_hash: await contentHash(notes[1]) }] },
      write,
    )
    expect(write.mock.calls[0][1]).toHaveLength(1)
    expect(write.mock.calls[0][1][0]).toMatchObject({ id: '1', front_md: 'Revised question' })
    expect(await contentHash({ ...known, front_md: 'Revised question' })).not.toBe(known.content_hash)
  })
  it('round-trips full JSON and spreadsheet-safe CSV without executing formulas or losing quotes', () => {
    expect(importJson(exportJson(backup))).toEqual(backup)
    const csv = exportCsv(backup)
    expect(csv).toContain(`"'=""x"",`)
    expect(importCsv(csv)).toEqual({ backup })
    expect(importCsv('front,back\r\n"why, now?","one\ntwo"\r\n')).toMatchObject({
      content: { notes: [{ front_md: 'why, now?', back_md: 'one\ntwo' }] },
    })
    expect(() => importCsv('front,back\n"oops,yes')).toThrow()
  })
  it('refuses to overwrite concurrent edits and does not propagate single-sided deletion', () => {
    const saved = { local: 'a', disk: 'b' }
    expect(syncDirection('a', 'new', saved)).toBe('disk')
    expect(syncDirection('new', 'b', saved)).toBe('local')
    expect(syncDirection('new', 'changed', saved)).toBe('conflict')
    expect(syncDirection('new', 'changed')).toBe('conflict')
    expect(syncDirection('a', 'b', saved)).toBe('same')
    expect(syncDirection('a', undefined, saved)).toBe('local')
    expect(syncDirection(undefined, 'b', saved)).toBe('disk')
  })
})

it('accounts for stored archive entries and rejects repeated filenames', async () => {
  const { zipEntryFilter } = await import('../../src/engine/importBudget')
  const filter = zipEntryFilter(() => true)
  const entry = { name: 'decks/math.md', compression: 0, size: 12, originalSize: 12 }
  expect(() => filter({ ...entry, originalSize: 10 })).toThrow('size')
  expect(filter(entry)).toBe(true)
  expect(() => filter(entry)).toThrow('Duplicate')
})

it('quotes control and locale-specific CSV prefixes while preserving note text', () => {
  for (const front_md of ['\ntext', '＝1', '  +1', "'＠topic"]) {
    const source = { ...backup, notes: [{ ...base, front_md }] }
    const csv = exportCsv(source)
    expect(csv).toContain('"\'' + front_md + '"')
    expect(importCsv(csv)).toEqual({ backup: source })
  }
})
