import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import initSqlite, { type Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import legacySchema from '../../src/db/migrations/001_init.sql?raw'
import { Repository } from '../../src/db/repository'
import { execute } from '../../src/db/dispatch'
import { prepareStudyQueue } from '../../src/engine/studySession'
import { formatInterval, outcomes, previewIntervals } from '../../src/engine/fsrsScheduler'
import type { DatabaseAPI, Grade } from '../../src/db/types'

const instant = '2025-03-03T13:42:00.000Z'
let sqlite: Sqlite3Static, repo: Repository
beforeAll(async () => {
  sqlite = await initSqlite()
})
beforeEach(async () => {
  repo = new Repository(new sqlite.oo1.DB(':memory:', 'c'), sqlite, 'IndexedDB', () => new Date(instant))
  await repo.initialize()
})
afterEach(() => repo.sql.close())
function call<K extends keyof DatabaseAPI>(method: K, ...args: Parameters<DatabaseAPI[K]>) {
  return execute(repo, method, args) as ReturnType<DatabaseAPI[K]>
}
describe('SQLite migration, study queue and FSRS-5', () => {
  it('creates three searchable decks and previews all four ratings without writing', () => {
    expect(repo.library().decks).toHaveLength(3)
    expect(repo.search('Bloom')[0].front_md).toContain('Bloom')
    expect(repo.search('"+:-')).toEqual([])
    const card = repo.queue()[0]
    for (const state of [0, 1, 2, 3]) {
      const intervals = previewIntervals({ ...card, state, stability: 1, difficulty: 5 }, instant)
      for (const grade of [1, 2, 3, 4] as Grade[])
        expect(intervals[grade]).toMatch(/^\d+(?:\.\d+)?(?:m|h|d|mo|y)$/)
    }
    expect(repo.library().reviewedToday).toBe(0)
    expect([10, 60, 1440, 8640].map((m) => formatInterval(m * 60000))).toEqual(['10m', '1h', '1d', '6d'])
  })
  it('resumes practice in deck order and excludes completed cards after an external edit', () => {
    const cards = repo.queue('demo-systems', true)
    const [reviewed, next, preferred] = cards
    const history = [{ cardId: reviewed.id, grade: 3 as const, previousProgress: 0 }]
    expect(prepareStudyQueue(cards, preferred.id, history)).toEqual([preferred, next, ...cards.slice(3)])
    expect(prepareStudyQueue(cards, reviewed.id, history)).toEqual(cards.slice(1))
    expect(prepareStudyQueue(cards, reviewed.id)).toBe(cards)
    expect(cards[0]).toBe(reviewed)
  })
  it('commits exactly the preview, buries siblings and undoes both rows exactly once', async () => {
    const note = await call('saveNote', {
      deck_id: 'demo-math',
      note_type: 'reversed',
      front_md: 'forward',
      back_md: 'reverse',
    })
    const card = repo.queue().find((c) => c.note_id === note)!
    const initial = repo.cardsForNote(note)
    const expected = outcomes(card, card.retention, instant)[4].card
    const { logId } = await call('grade', card.id, 4, instant, 1090)
    expect(repo.cardsForNote(note).find((c) => c.id === card.id)?.due_at).toBe(expected.due.toISOString())
    expect(repo.queue().some((c) => c.note_id === note)).toBe(false)
    expect(repo.library().reviewedToday).toBe(1)
    expect(await call('undo', logId)).toBe(true)
    expect(repo.cardsForNote(note)).toEqual(initial)
    expect(repo.library().reviewedToday).toBe(0)
    expect(await call('undo', logId)).toBe(false)
  })
  it('rolls back a failed grading operation', async () => {
    const card = repo.queue()[0]
    const before = repo.cardsForNote(card.note_id)
    await expect(call('grade', card.id, 3, instant, -1)).rejects.toThrow()
    expect(repo.cardsForNote(card.note_id)).toEqual(before)
    expect(repo.library().reviewedToday).toBe(0)
  })
  it('enforces separate daily budgets and excludes buried and suspended cards', async () => {
    const id = repo.saveDeck({ name: 'Limits', new_cards_per_day: 1, max_reviews_per_day: 1 })
    for (let i = 0; i < 5; i++)
      await repo.saveNote({ deck_id: id, note_type: 'basic', front_md: 'note ' + i, back_md: 'answer' })
    const cards = repo.browse(id, '', 0, 10).cards
    for (const c of cards.slice(2))
      repo.sql.exec({ sql: 'UPDATE cards SET state=2,stability=5,difficulty=5 WHERE id=?', bind: [c.id] })
    expect(repo.library().decks.find((d) => d.id === id)).toMatchObject({ due: 1, new_count: 1, total: 5 })
    const first = repo.queue(id)
    expect(first.map((c) => c.state)).toEqual([2, 0])
    for (const c of first) await call('grade', c.id, 3, instant, 1)
    expect(repo.queue(id)).toHaveLength(0)
    expect(repo.library().decks.find((d) => d.id === id)).toMatchObject({ due: 0, new_count: 0, total: 5 })
    repo.suspend(cards[1].id, true)
    expect(repo.browse(id, 'is:suspended', 0, 10).total).toBe(1)
    repo.bury(cards[3].id)
    expect(repo.browse(id, 'is:due', 0, 10).total).toBe(1)
    expect(repo.queue(id, true)).toHaveLength(4)
  })
  it('preserves progress across external edits and updates the FTS5 index', async () => {
    const c = repo.queue()[0]
    await call('grade', c.id, 3, instant, 100)
    const before = repo.cardsForNote(c.note_id)
    await call('importContent', [], [{ ...c.note, front_md: 'Revised unusual wording', tags: ['systems'] }])
    expect(repo.search('unusual').map((n) => n.id)).toEqual([c.note_id])
    expect(repo.search('CAP theorem').some((n) => n.id === c.note_id)).toBe(false)
    expect(repo.cardsForNote(c.note_id)).toEqual(before)
    expect(repo.library().reviewedToday).toBe(1)
  })
  it('flags a leech only at the configured lapse boundary and undoes the tag', async () => {
    const c = repo.queue()[0]
    repo.sql.exec({
      sql: 'UPDATE cards SET state=2,stability=5,difficulty=5,lapses=7,reps=10,last_review_at=? WHERE id=?',
      bind: ['2025-03-01T10:00:00.000Z', c.id],
    })
    const result = await call('grade', c.id, 1, instant, 55)
    expect(result.leech).toBe(true)
    expect(repo.note(c.note_id)?.tags).toContain('leech')
    await call('undo', result.logId)
    expect(repo.note(c.note_id)?.tags).not.toContain('leech')
  })
  it('restores a SQLite image through the canonical schema; invalid backups roll back', async () => {
    const c = repo.queue()[0]
    await call('grade', c.id, 4, instant, 100)
    await call('storeMedia', {
      filename: 'image.png',
      mime_type: 'image/png',
      data: new Uint8Array([0, 5, 255]),
    })
    const image = repo.exportSqlite(),
      before = repo.backup()
    await call('deleteDeck', c.deck_id)
    await call('importSqlite', image)
    expect(repo.backup().cards).toEqual(before.cards)
    expect(repo.backup().review_logs).toEqual(before.review_logs)
    expect(repo.media('image.png')?.data).toEqual(new Uint8Array([0, 5, 255]))
    await expect(call('restoreBackup', { ...before, cards: [] })).rejects.toThrow()
    expect(repo.backup().cards).toEqual(before.cards)
  })
  it('uses the SQLite table catalog independently of extra tables in a backup', async () => {
    repo.sql.exec('CREATE TABLE pragma_table_list (description TEXT)')
    const snapshot = repo.exportSqlite()
    const cards = repo.backup().cards
    await call('importSqlite', snapshot)
    expect(repo.backup().cards).toEqual(cards)
  })
  it('requires stored tables for imported collection data', async () => {
    const source = new sqlite.oo1.DB(':memory:', 'c')
    try {
      source.exec('PRAGMA user_version=1; CREATE VIEW notes AS SELECT 1 AS id')
      for (const table of ['decks', 'cards', 'review_logs', 'media_assets'])
        source.exec('CREATE TABLE ' + table + ' (id TEXT)')
      const before = repo.backup().notes
      await expect(call('importSqlite', sqlite.capi.sqlite3_js_db_export(source))).rejects.toThrow('supported')
      expect(repo.backup().notes).toEqual(before)
    } finally {
      source.close()
    }
  })
  it('rejects imported paths that would prevent vault backup or folder sync', async () => {
    const original = repo.backup()
    const media = [{ filename: 'unit:one.png', mime_type: 'image/png', data: Uint8Array.of(1) }]
    await expect(call('restoreBackup', { ...original, media })).rejects.toThrow('path')
    const decks = original.decks.map((deck) => ({ ...deck, slug: 'unit:one' }))
    await expect(call('restoreBackup', { ...original, decks })).rejects.toThrow('path')
    expect(repo.backup()).toEqual(original)
  })
  it('preserves the original local day and heatmap across time zones and both backup paths', async () => {
    const card = repo.queue()[0]
    await call('grade', card.id, 3, instant, 150)
    const source = repo.backup()
    const reviewedAt = '2025-03-03T02:30:00Z'
    const currentZoneDay = String(repo.sql.selectValue("SELECT date(?,'localtime')", [reviewedAt]))
    // Choose a real source time zone with a different civil day from this runtime.
    const originalZone = currentZoneDay === '2025-03-03' ? 'America/Los_Angeles' : 'Pacific/Kiritimati'
    const originalDay = new Intl.DateTimeFormat('en-CA', {
      timeZone: originalZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(reviewedAt))
    expect(originalDay).not.toBe(currentZoneDay)
    const log = { ...source.review_logs[0], reviewed_at: reviewedAt, local_day: originalDay }
    await call('restoreBackup', { ...source, review_logs: [log] })
    expect(repo.backup().review_logs[0]).toEqual(log)
    const image = repo.exportSqlite()
    await call('importSqlite', image)
    expect(repo.backup().review_logs[0]).toEqual(log)
    expect(repo.sql.selectObjects('SELECT day,reviews FROM review_days')).toEqual([
      { day: originalDay, reviews: 1 },
    ])
    const { local_day: _oldDay, ...legacyLog } = log
    await call('restoreBackup', { ...source, review_logs: [legacyLog] })
    expect(repo.backup().review_logs[0].local_day).toBe(currentZoneDay)
    await expect(
      call('restoreBackup', { ...source, review_logs: [{ ...log, local_day: '2025-02-31' }] }),
    ).rejects.toThrow()
    expect(repo.backup().review_logs[0].local_day).toBe(currentZoneDay)
  })
  it('respects per-deck interval, sibling and leech settings, including legacy defaults', async () => {
    const deck = repo.saveDeck({
      name: 'Custom',
      maximum_interval: 2,
      bury_siblings: false,
      leech_threshold: 3,
    })
    const id = await repo.saveNote({
      deck_id: deck,
      note_type: 'reversed',
      front_md: 'before',
      back_md: 'after',
    })
    const c = repo.queue(deck)[0]
    expect(c).toMatchObject({ maximum_interval: 2, bury_siblings: false })
    expect(previewIntervals(c, instant)[4]).toBe('2d')
    const result = await call('grade', c.id, 4, instant, 10)
    expect(repo.cardsForNote(id)[0].scheduled_days).toBe(2)
    expect(repo.queue(deck).map((row) => row.ordinal)).toEqual([1])
    await call('undo', result.logId)
    repo.sql.exec({
      sql: 'UPDATE cards SET state=2,stability=5,difficulty=5,lapses=2,reps=10,last_review_at=? WHERE id=?',
      bind: ['2025-03-01T10:00:00Z', c.id],
    })
    expect((await call('grade', c.id, 1, instant, 10)).leech).toBe(true)
  })
  it('upgrades a populated version-one image without changing its review or card', async () => {
    const db = new sqlite.oo1.DB(':memory:', 'c')
    db.exec(legacySchema)
    db.exec(`INSERT INTO decks(id,name,slug,created_at,updated_at) VALUES('legacy','Legacy','legacy','2024-01-01','2024-01-01');
      INSERT INTO notes(id,deck_id,note_type,front_md,back_md,content_hash,created_at,updated_at) VALUES('n','legacy','basic','Front','Back','v1','2024-01-01','2024-01-01');
      INSERT INTO cards(id,note_id,deck_id,state,reps,due_at,created_at,updated_at) VALUES('c','n','legacy',2,1,'2024-10-10','2024-01-01','2024-01-01');
      INSERT INTO review_logs(id,card_id,rating,state_before,stability_before,difficulty_before,due_before,scheduled_days,elapsed_days,reviewed_at)
      VALUES('log','c',3,0,0,0,'2024-01-02',4,0,'2024-01-02T12:00:00Z')`)
    const old = sqlite.capi.sqlite3_js_db_export(db)
    try {
      const legacy = new Repository(db, sqlite, 'IndexedDB', () => new Date(instant))
      await legacy.initialize()
      expect(legacy.library().decks[0]).toMatchObject({
        id: 'legacy',
        maximum_interval: 36500,
        bury_siblings: true,
        leech_threshold: 8,
      })
      expect(db.selectValue('SELECT reviews FROM review_days')).toBe(1)
      await call('importSqlite', old)
      expect(repo.cardsForNote('n')[0]).toMatchObject({ id: 'c', state: 2, reps: 1 })
      expect(repo.backup().review_logs[0].id).toBe('log')
    } finally {
      db.close()
    }
  })
  it('rejects stale vault changes and never applies partial writes', async () => {
    const c = repo.queue()[0]
    await expect(
      call(
        'importContent',
        [],
        [{ ...c.note, front_md: 'changed' }],
        [],
        [],
        {},
        { noteHashes: { [c.note.id]: 'old' } },
      ),
    ).rejects.toThrow('changed')
    expect(repo.note(c.note.id)).toEqual(c.note)
    await call(
      'importContent',
      [],
      [{ ...c.note, front_md: 'changed' }],
      [],
      [],
      {},
      { noteHashes: { [c.note.id]: c.note.content_hash } },
    )
    expect(repo.note(c.note.id)?.front_md).toBe('changed')
  })
  it('includes descendants and records local review stats and actual retention', async () => {
    const leaf = repo.saveDeck({ name: 'Engineering::Databases' })
    const root = repo.library().decks.find((d) => d.name === 'Engineering')!
    const id = await repo.saveNote({
      deck_id: leaf,
      note_type: 'basic',
      front_md: 'Nested',
      back_md: 'Answer',
    })
    const c = repo.queue(root.id)[0]
    expect(c.note_id).toBe(id)
    repo.sql.exec({
      sql: 'UPDATE cards SET state=2,stability=50,difficulty=5,reps=8,last_review_at=? WHERE id=?',
      bind: ['2025-02-01T13:42:00Z', c.id],
    })
    await call('grade', c.id, 4, instant, 1050)
    const stats = repo.stats()
    expect(stats.days).toHaveLength(365)
    expect(stats.days.at(-1)?.count).toBe(1)
    expect(stats.forecast).toHaveLength(14)
    expect(stats.streak).toBe(1)
    expect(stats.retention).toBe(1)
    expect(stats.meanDurationMs).toBe(1050)
    expect(stats.maturity.mature).toBe(1)
  })
  it('filters history, targets, maturity and forecast by deck and its descendants', async () => {
    const parent = repo.saveDeck({ name: 'Languages', desired_retention: 0.88 })
    const child = repo.saveDeck({ name: 'Spanish', parent_id: parent, desired_retention: 0.92 })
    const note = await repo.saveNote({ deck_id: child, note_type: 'basic', front_md: 'Uno', back_md: 'One' })
    const card = repo.cardsForNote(note)[0]
    await call('grade', card.id, 1, instant, 2200)
    await call('grade', repo.queue('demo-math')[0].id, 3, instant, 100)
    for (const id of [parent, child]) {
      const stats = repo.stats(id)
      expect(stats.days.at(-1)?.count).toBe(1)
      expect(stats.forecast[0].learning).toBe(1)
      expect(stats.meanDurationMs).toBe(2200)
      expect(stats.streak).toBe(1)
      expect(stats.maturity).toEqual({ new: 0, learning: 1, young: 0, mature: 0, suspended: 0 })
      expect(stats.retention).toBeNull()
    }
    expect(repo.stats(parent).target).toBeCloseTo(0.9)
    expect(repo.stats(child).target).toBeCloseTo(0.92)
    expect(repo.stats().days.at(-1)?.count).toBe(2)
    expect(repo.stats('demo-systems').days.at(-1)?.count).toBe(0)
    expect(repo.studyQueue(parent).recheckAt).toBe(repo.cardsForNote(note)[0].due_at)
  })

  it('applies card-level suspension and note-level moves and tags atomically, retaining schedules', async () => {
    const note = await repo.saveNote({
      deck_id: 'demo-math',
      note_type: 'reversed',
      front_md: 'Bulk front',
      back_md: 'Bulk back',
    })
    const cards = repo.cardsForNote(note)
    const ids = cards.map((c) => c.id)
    await call('bulkEdit', [ids[0]], { kind: 'suspend', suspended: true })
    expect(repo.cardsForNote(note).map((c) => c.suspended)).toEqual([1, 0])
    await call('bulkEdit', ids, { kind: 'tag', tag: '#batch' })
    expect(repo.note(note)?.tags).toEqual(['batch'])
    await call('bulkEdit', [ids[0]], { kind: 'move', deckId: 'demo-systems' })
    expect(repo.browse('demo-systems', '#batch', 0, 10).total).toBe(2)
    await call('bulkEdit', ids, { kind: 'suspend', suspended: false })
    expect(repo.cardsForNote(note)).toEqual(cards.map((c) => ({ ...c, deck_id: 'demo-systems' })))
    await expect(call('bulkEdit', ids, { kind: 'move', deckId: 'missing' })).rejects.toThrow()
    expect(repo.note(note)?.deck_id).toBe('demo-systems')
  })

  it('sorts the entire filtered result before slicing a page', async () => {
    const deck = repo.saveDeck({ name: 'Sorted' })
    for (const front of ['alpha', 'beta', 'gamma'])
      await repo.saveNote({ deck_id: deck, note_type: 'basic', front_md: front, back_md: 'a' })
    const cards = repo.queue(deck)
    repo.sql.exec({ sql: 'UPDATE cards SET lapses=4 WHERE id=?', bind: [cards[1].id] })
    repo.sql.exec({ sql: "UPDATE cards SET due_at='2024-01-01' WHERE id=?", bind: [cards[0].id] })
    const first = (sort: 'due' | 'lapses' | 'recent') =>
      repo.browse(deck, '', 0, 1, sort).cards[0].note.front_md
    expect(first('recent')).toBe('gamma')
    expect(first('lapses')).toBe('beta')
    expect(first('due')).toBe('alpha')
  })
})
