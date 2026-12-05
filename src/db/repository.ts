import type { BindableValue, Database, Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import type {
  Backup,
  BrowseSort,
  BulkAction,
  DatabaseAPI,
  Card,
  Deck,
  DeckInput,
  Grade,
  ImportedSchedule,
  Library,
  Media,
  Note,
  NoteInput,
  ReviewLog,
  StudyCard,
} from './types'
import { deckSlug } from '../engine/deckSlug'
import { clozeOrdinals } from '../engine/cloze'
import { contentHash, sha256 } from '../engine/contentHash'
import { demoDecks, demoNotes } from '../engine/demoDecks'
import { localDayBounds, outcomes } from '../engine/fsrsScheduler'
import { studyStats, localDate, subtree } from './stats'
import { openMemoryImage, ordinaryTables } from './sqliteImage'
import { validatePath } from '../engine/mediaFile'
import schema from './migrations/001_init.sql?raw'
import reviewDays from './migrations/002_review_days.sql?raw'
import reviewUndo from './migrations/004_review_undo.sql?raw'
import deckOptions from './migrations/003_deck_options.sql?raw'

const deckColumns =
  'id,name,slug,description,parent_id,desired_retention,new_cards_per_day,max_reviews_per_day,maximum_interval,bury_siblings,leech_threshold'
const cardColumns = [
  'id',
  'note_id',
  'deck_id',
  'ordinal',
  'state',
  'due_at',
  'stability',
  'difficulty',
  'elapsed_days',
  'scheduled_days',
  'reps',
  'lapses',
  'last_review_at',
  'suspended',
  'buried_until',
  'created_at',
  'updated_at',
] as const
const logColumns = [
  'id',
  'card_id',
  'rating',
  'state_before',
  'stability_before',
  'difficulty_before',
  'due_before',
  'scheduled_days',
  'elapsed_days',
  'duration_ms',
  'reviewed_at',
] as const
const archivedLogColumns = [...logColumns, 'local_day'] as const
type NoteRow = Omit<Note, 'tags'> & { tags_json: string }
type StudyingRow = Card & { note: string; retention: number; maximum_interval: number; bury_siblings: number }
const joinStudy = ' FROM cards c JOIN notes n ON n.id=c.note_id JOIN decks d ON d.id=c.deck_id '
const studyNote = `json_object('id',n.id,'deck_id',n.deck_id,'front_md',n.front_md,'back_md',n.back_md,'extra_md',n.extra_md,
    'source_ref',n.source_ref,'note_type',n.note_type,'tags',json(n.tags_json),'content_hash',n.content_hash)`
const studyFields =
  'c.*,d.desired_retention AS retention,d.maximum_interval,d.bury_siblings,' + studyNote + ' AS note'
// Cross the WASM/JS boundary once per result set, including nested note content.
const studyJson =
  'json_object(' +
  cardColumns.map((k) => "'" + k + "',c." + k).join(',') +
  ",'retention',d.desired_retention,'maximum_interval',d.maximum_interval,'bury_siblings',json(CASE d.bury_siblings WHEN 1 THEN 'true' ELSE 'false' END),'note'," +
  studyNote +
  ')'
const noteFields = 'id,deck_id,note_type,front_md,back_md,extra_md,tags_json,source_ref,content_hash'

function parseNote(row: NoteRow): Note {
  const { tags_json, ...note } = row
  return { ...note, tags: JSON.parse(tags_json) }
}
function parseStudy(row: StudyingRow): StudyCard {
  return { ...row, bury_siblings: Boolean(row.bury_siblings), note: JSON.parse(row.note) }
}
function fts(text: string) {
  return (text.match(/[\p{L}\p{N}_]+/gu) ?? []).map((token) => '"' + token + '"*').join(' AND ')
}
function finiteRange(value: number, min: number, max: number, integer = false) {
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value)))
    throw Error('A number in the collection is out of range.')
  return value
}
function validDate(date: string) {
  if (!date || !Number.isFinite(Date.parse(date))) throw Error('Invalid date in collection.')
  return new Date(date).toISOString()
}
function interleave<T>(first: T[], second: T[]) {
  const result: T[] = []
  for (let i = 0; i < Math.max(first.length, second.length); i++) {
    if (i < first.length) result.push(first[i])
    if (i < second.length) result.push(second[i])
  }
  return result
}

type RepositoryAPI = {
  [K in keyof DatabaseAPI]: (
    ...args: Parameters<DatabaseAPI[K]>
  ) => Awaited<ReturnType<DatabaseAPI[K]>> | ReturnType<DatabaseAPI[K]>
}
// A committed grade can be journaled in IndexedDB without copying the SQLite image.
interface UndoSnapshot {
  card: Card
  siblings: Card[]
  at: string
  addedLeech: boolean
}
export interface ReviewWrite {
  undo?: UndoSnapshot
  card: Card
  log: ReviewLog
  siblings: string[]
  until: string
  leechTag?: { tags: string[]; hash: string; updatedAt: string }
}
export class Repository implements RepositoryAPI {
  lastReviewWrite?: ReviewWrite

  constructor(
    readonly sql: Database,
    readonly sqlite: Sqlite3Static,
    readonly storage: Library['storage'],
    readonly clock = () => new Date(),
  ) {}

  private rows<T>(sql: string, params: BindableValue[] = []): T[] {
    return this.sql.selectObjects(sql, params.length ? params : undefined) as unknown as T[]
  }
  private exec(sql: string, bind: BindableValue[] = []) {
    this.sql.exec({ sql, bind: bind.length ? bind : undefined })
  }
  private number(sql: string, params: BindableValue[] = []) {
    return Number(this.sql.selectValue(sql, params.length ? params : undefined) ?? 0)
  }

  async initialize() {
    this.sql.exec('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=3500')
    const version = this.number('PRAGMA user_version')
    if (version > 4) throw Error('This collection requires a newer version of DeckForge.')
    if (version < 4) {
      this.sql.exec('BEGIN IMMEDIATE')
      try {
        if (version === 0) this.sql.exec(schema)
        if (version < 2) this.sql.exec(reviewDays)
        if (version < 3) this.sql.exec(deckOptions)
        this.sql.exec(reviewUndo)
        if (version === 0) await this.resetDemo()
        this.sql.exec('COMMIT')
      } catch (error) {
        this.sql.exec('ROLLBACK')
        throw error
      }
    }
  }

  library(): Library {
    const now = this.clock().toISOString()
    const { start, end } = localDayBounds(this.clock())
    const counts = this.rows<Deck>(
      `WITH activity AS (
        SELECT c.deck_id,sum(l.state_before=0) used_new,sum(l.state_before=2) used_review
        FROM review_logs l JOIN cards c ON c.id=l.card_id WHERE l.reviewed_at>=? AND l.reviewed_at<? GROUP BY c.deck_id
      ), available AS (
        SELECT deck_id,count(*) total,
          sum(state=0 AND suspended=0 AND coalesce(buried_until,'')<=?) fresh,
          sum(state=2 AND suspended=0 AND due_at<=? AND coalesce(buried_until,'')<=?) reviews,
          sum(state IN (1,3) AND suspended=0 AND due_at<=? AND coalesce(buried_until,'')<=?) learning
        FROM cards GROUP BY deck_id
      )
      SELECT d.*,coalesce(total,0) total,
        min(coalesce(fresh,0),max(0,d.new_cards_per_day-coalesce(used_new,0))) new_count,
        coalesce(learning,0)+min(coalesce(reviews,0),max(0,d.max_reviews_per_day-coalesce(used_review,0))) due
      FROM decks d LEFT JOIN available ON available.deck_id=d.id LEFT JOIN activity ON activity.deck_id=d.id ORDER BY d.rowid`,
      [start, end, now, now, now, now, now],
    )
    return {
      storage: this.storage,
      decks: counts.map((deck) => ({
        ...deck,
        bury_siblings: Boolean(deck.bury_siblings ?? true),
        maximum_interval: deck.maximum_interval ?? 36500,
        leech_threshold: deck.leech_threshold ?? 8,
      })),
      reviewedToday: this.number('SELECT COUNT(*) FROM review_logs WHERE reviewed_at>=? AND reviewed_at<?', [
        start,
        end,
      ]),
    }
  }

  saveDeck(input: DeckInput): string {
    const parts = input.name
      .trim()
      .split(/\s*::\s*/)
      .filter(Boolean)
    if (!parts.length) throw Error('A deck needs a name.')
    let parent = input.parent_id
    for (const name of parts.slice(0, -1)) {
      const match = this.sql.selectValue('SELECT id FROM decks WHERE parent_id IS ? AND name=?', [
        parent ?? null,
        name,
      ])
      parent = typeof match === 'string' ? match : this.saveDeck({ name, parent_id: parent })
    }
    const id = input.id || crypto.randomUUID(),
      name = parts.at(-1)!
    const old = this.rows<Deck>('SELECT * FROM decks WHERE id=?', [id])[0]
    if (parent === undefined) parent = old?.parent_id ?? null
    if (parent && this.number(subtree + 'SELECT count(*) FROM tree WHERE id=?', [id, parent]))
      throw Error('A deck cannot contain itself.')
    const parentSlug = parent ? this.sql.selectValue('SELECT slug FROM decks WHERE id=?', [parent]) : ''
    const slug =
      input.slug ??
      (old && old.name === name && old.parent_id === parent
        ? old.slug
        : [parentSlug, deckSlug(name)].filter(Boolean).join('/'))
    validatePath(slug)
    const now = this.clock().toISOString()
    this.exec(
      `INSERT INTO decks(${deckColumns},created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,slug=excluded.slug,description=excluded.description,
      parent_id=excluded.parent_id,desired_retention=excluded.desired_retention,new_cards_per_day=excluded.new_cards_per_day,
      max_reviews_per_day=excluded.max_reviews_per_day,maximum_interval=excluded.maximum_interval,
      bury_siblings=excluded.bury_siblings,leech_threshold=excluded.leech_threshold,updated_at=excluded.updated_at`,
      [
        id,
        name,
        slug,
        input.description ?? old?.description ?? '',
        parent,
        finiteRange(input.desired_retention ?? old?.desired_retention ?? 0.9, 0.75, 0.97),
        finiteRange(
          input.new_cards_per_day ?? old?.new_cards_per_day ?? 20,
          0,
          Number.MAX_SAFE_INTEGER,
          true,
        ),
        finiteRange(
          input.max_reviews_per_day ?? old?.max_reviews_per_day ?? 200,
          0,
          Number.MAX_SAFE_INTEGER,
          true,
        ),
        finiteRange(input.maximum_interval ?? old?.maximum_interval ?? 36500, 1, 36500, true),
        Number(input.bury_siblings ?? old?.bury_siblings ?? true),
        finiteRange(input.leech_threshold ?? old?.leech_threshold ?? 8, 1, 100, true),
        now,
        now,
      ],
    )
    if (old && old.slug !== slug)
      this.exec(
        subtree +
          `UPDATE decks SET slug=?||substr(slug,length(?)+1),updated_at=?
      WHERE id IN tree AND id<>? AND substr(slug,1,length(?)+1)=?||'/'`,
        [id, slug, old.slug, now, id, old.slug, old.slug],
      )
    return id
  }
  deleteDeck(id: string) {
    this.exec('DELETE FROM decks WHERE id=?', [id])
  }

  async resetDemo() {
    for (const deck of demoDecks) {
      if (this.number('SELECT count(*) FROM decks WHERE id=?', [deck.id])) continue
      this.saveDeck(deck)
      for (const note of demoNotes.filter((n) => n.deck_id === deck.id)) await this.saveNote(note)
    }
  }

  async saveNote(input: NoteInput) {
    if (!input.front_md.trim()) throw Error('A card needs a question.')
    const ordinals =
      input.note_type === 'cloze'
        ? clozeOrdinals(input.front_md)
        : input.note_type === 'reversed'
          ? [0, 1]
          : [0]
    if (!ordinals.length) throw Error('Add at least one numbered cloze deletion.')
    const id = input.id || crypto.randomUUID(),
      now = this.clock().toISOString(),
      hash = await contentHash(input)
    const old = this.note(id)
    if (old?.content_hash === hash && old.deck_id === input.deck_id) return id
    this.exec(
      `INSERT INTO notes(${noteFields},created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET deck_id=excluded.deck_id,note_type=excluded.note_type,front_md=excluded.front_md,
      back_md=excluded.back_md,extra_md=excluded.extra_md,tags_json=excluded.tags_json,source_ref=excluded.source_ref,
      content_hash=excluded.content_hash,updated_at=excluded.updated_at`,
      [
        id,
        input.deck_id,
        input.note_type,
        input.front_md,
        input.back_md,
        input.extra_md ?? '',
        JSON.stringify(input.tags ?? []),
        input.source_ref ?? null,
        hash,
        now,
        now,
      ],
    )
    const existing = this.cardsForNote(id)
    for (const card of existing) {
      if (!ordinals.includes(card.ordinal)) this.exec('DELETE FROM cards WHERE id=?', [card.id])
      else if (card.deck_id !== input.deck_id)
        this.exec('UPDATE cards SET deck_id=?,updated_at=? WHERE id=?', [input.deck_id, now, card.id])
    }
    for (const ordinal of ordinals) {
      if (!existing.some((c) => c.ordinal === ordinal))
        this.exec(
          'INSERT INTO cards(id,note_id,deck_id,ordinal,due_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
          [crypto.randomUUID(), id, input.deck_id, ordinal, now, now, now],
        )
    }
    return id
  }

  note(id: string) {
    const row = this.rows<NoteRow>('SELECT ' + noteFields + ' FROM notes WHERE id=?', [id])[0]
    return row ? parseNote(row) : null
  }
  notes(deckId?: string, query = '') {
    const bind: BindableValue[] = deckId ? [deckId] : []
    const where: string[] = []
    if (deckId) where.push('deck_id IN tree')
    if (query.trim()) {
      if (!fts(query)) return []
      where.push('rowid IN (SELECT rowid FROM notes_fts WHERE notes_fts MATCH ?)')
      bind.push(fts(query))
    }
    return this.rows<NoteRow>(
      (deckId ? subtree : '') +
        'SELECT ' +
        noteFields +
        ' FROM notes ' +
        (where.length ? 'WHERE ' + where.join(' AND ') : '') +
        ' ORDER BY rowid',
      bind,
    ).map(parseNote)
  }
  search(query: string, limit = 30) {
    const words = fts(query)
    if (!words) return []
    return this.rows<NoteRow>(
      'SELECT ' +
        noteFields
          .split(',')
          .map((col) => 'notes.' + col)
          .join(',') +
        ' FROM notes JOIN notes_fts f ON f.rowid=notes.rowid WHERE notes_fts MATCH ? ORDER BY rank LIMIT ?',
      [words, limit],
    ).map(parseNote)
  }
  cardsForNote(id: string) {
    return this.rows<Card>('SELECT * FROM cards WHERE note_id=? ORDER BY ordinal', [id])
  }
  nextDue(deckId?: string): string | null {
    const bind = deckId ? [deckId] : []
    return this.sql.selectValue(
      (deckId ? subtree : '') +
        `SELECT min(max(due_at,coalesce(buried_until,''))) FROM cards WHERE state<>0 AND suspended=0` +
        (deckId ? ' AND deck_id IN tree' : ''),
      bind.length ? bind : undefined,
    ) as string | null
  }
  browse(deckId: string | undefined, query: string, offset: number, limit: number, sort?: BrowseSort) {
    const bind: BindableValue[] = deckId ? [deckId] : []
    const terms: string[] = [],
      words: string[] = []
    if (deckId) terms.push('c.deck_id IN tree')
    const now = this.clock().toISOString()
    for (const token of query.trim().split(/\s+/)) {
      if (!token) continue
      if (token === 'is:suspended') terms.push('c.suspended=1')
      else if (token === '-is:suspended') terms.push('c.suspended=0')
      else if (token === 'is:lapsed') terms.push('c.lapses>0')
      else if (token === 'is:due') {
        terms.push("c.state<>0 AND c.suspended=0 AND c.due_at<=? AND coalesce(c.buried_until,'')<=?")
        bind.push(now, now)
      } else if (token === 'is:leech' || token.startsWith('#')) {
        terms.push('EXISTS (SELECT 1 FROM json_each(n.tags_json) WHERE value=? COLLATE NOCASE)')
        bind.push(token === 'is:leech' ? 'leech' : token.slice(1))
      } else words.push(token)
    }
    if (words.length) {
      const match = fts(words.join(' '))
      if (!match) return { total: 0, cards: [] }
      terms.push('n.rowid IN (SELECT rowid FROM notes_fts WHERE notes_fts MATCH ?)')
      bind.push(match)
    }
    const clause = joinStudy + (terms.length ? ' WHERE ' + terms.join(' AND ') : '')
    const prefix = deckId ? subtree : ''
    const order =
      sort === 'recent'
        ? 'n.updated_at DESC,n.rowid DESC,c.ordinal'
        : sort === 'due'
          ? "c.suspended,max(c.due_at,coalesce(c.buried_until,'')),c.rowid"
          : sort === 'lapses'
            ? 'c.lapses DESC,c.rowid'
            : 'n.rowid,c.ordinal'
    return {
      total: this.number(prefix + 'SELECT count(*)' + clause, bind),
      cards: this.rows<StudyingRow>(
        prefix + 'SELECT ' + studyFields + clause + ' ORDER BY ' + order + ' LIMIT ? OFFSET ?',
        [...bind, limit, offset],
      ).map(parseStudy),
    }
  }
  queue(deckId?: string, cram = false, tag?: string, limit?: number): StudyCard[] {
    const take = limit === undefined ? Number.MAX_SAFE_INTEGER : Math.max(0, Math.trunc(limit))
    if (cram) {
      const conditions = ['c.suspended=0'],
        bind: BindableValue[] = deckId ? [deckId] : []
      if (deckId) conditions.push('c.deck_id IN tree')
      if (tag) {
        conditions.push('EXISTS(SELECT 1 FROM json_each(n.tags_json) WHERE value=?)')
        bind.push(tag)
      }
      return this.rows<StudyingRow>(
        (deckId ? subtree : '') +
          'SELECT ' +
          studyFields +
          joinStudy +
          'WHERE ' +
          conditions.join(' AND ') +
          ' ORDER BY n.rowid,c.ordinal LIMIT ?',
        [...bind, take],
      ).map(parseStudy)
    }
    const now = this.clock().toISOString(),
      { start, end } = localDayBounds(this.clock())
    const decks = this.rows<Deck>(
      (deckId ? subtree : '') + 'SELECT * FROM decks' + (deckId ? ' WHERE id IN tree' : ''),
      deckId ? [deckId] : [],
    )
    const used = this.rows<{ deck_id: string; news: number; reviews: number }>(
      `SELECT c.deck_id,sum(l.state_before=0) news,sum(l.state_before=2) reviews
      FROM review_logs l JOIN cards c ON c.id=l.card_id WHERE l.reviewed_at>=? AND l.reviewed_at<? GROUP BY c.deck_id`,
      [start, end],
    )
    const learning: StudyCard[] = [],
      reviews: StudyCard[] = [],
      fresh: StudyCard[] = []
    for (const deck of decks) {
      const counts = used.find((row) => row.deck_id === deck.id)
      const candidates =
        "SELECT c.rowid FROM cards c WHERE c.deck_id=? AND c.suspended=0 AND coalesce(c.buried_until,'')<=? AND "
      const get = (condition: string, params: BindableValue[]): StudyCard[] => {
        // Select and limit IDs before assembling large Markdown payloads.
        const ordered = 'WITH ready AS MATERIALIZED (' + candidates + condition + ') '
        const json = this.sql.selectValue(
          ordered +
            'SELECT json_group_array(' +
            studyJson +
            ') ' +
            'FROM ready CROSS JOIN cards c ON c.rowid=ready.rowid JOIN notes n ON n.id=c.note_id JOIN decks d ON d.id=c.deck_id',
          [deck.id, now, ...params],
        )
        return JSON.parse(String(json))
      }
      learning.push(...get('c.state IN(1,3) AND c.due_at<=? ORDER BY c.due_at LIMIT ?', [now, take]))
      reviews.push(
        ...get('c.state=2 AND c.due_at<=? ORDER BY c.due_at LIMIT ?', [
          now,
          Math.min(take, Math.max(0, deck.max_reviews_per_day - (counts?.reviews ?? 0))),
        ]),
      )
      fresh.push(
        ...get('c.state=0 ORDER BY c.due_at,c.rowid LIMIT ?', [
          Math.min(take, Math.max(0, deck.new_cards_per_day - (counts?.news ?? 0))),
        ]),
      )
    }
    const cards = [...learning.sort((a, b) => a.due_at.localeCompare(b.due_at)), ...interleave(reviews, fresh)]
    return limit === undefined ? cards : cards.slice(0, take)
  }
  studyCards(ids: string[]) {
    return this.rows<StudyingRow>(
      'SELECT ' +
        studyFields +
        joinStudy +
        'JOIN json_each(?) selected ON selected.value=c.id WHERE c.suspended=0 ORDER BY selected.key',
      [JSON.stringify(ids)],
    ).map(parseStudy)
  }
  examLoad(deckIds: string[]) {
    const days = this.rows<{ day: string; amount: number }>(
      "SELECT CASE WHEN state=0 THEN 'new' ELSE date(max(due_at,coalesce(buried_until,'')),'localtime') END day,count(*) amount FROM cards WHERE deck_id IN (SELECT value FROM json_each(?)) AND suspended=0 GROUP BY day",
      [JSON.stringify(deckIds)],
    )
    const since = this.clock()
    since.setDate(since.getDate() - 29)
    const meanDurationMs = this.number(
      'SELECT avg(l.duration_ms) FROM review_logs l JOIN cards c ON c.id=l.card_id WHERE l.local_day>=? AND c.deck_id IN (SELECT value FROM json_each(?))',
      [localDate(since), JSON.stringify(deckIds)],
    )
    return { days, meanDurationMs }
  }
  studyQueue(deckId?: string) {
    const now = this.clock()
    const midnight = localDayBounds(now).end
    const eligibility = "max(due_at,coalesce(buried_until,''))"
    const future = this.sql.selectValue(
      (deckId ? subtree : '') +
        `SELECT min(${eligibility}) FROM cards WHERE state<>0 AND suspended=0 AND ${eligibility}>?` +
        (deckId ? ' AND deck_id IN tree' : ''),
      [...(deckId ? [deckId] : []), now.toISOString()],
    )
    return {
      cards: this.queue(deckId),
      recheckAt: typeof future === 'string' && future < midnight ? future : midnight,
    }
  }
  async bulkEdit(ids: string[], action: BulkAction) {
    if (!ids.length) return
    const selected = 'SELECT value FROM json_each(?)'
    const bind = JSON.stringify([...new Set(ids)])
    if (action.kind === 'suspend') {
      this.exec(`UPDATE cards SET suspended=?,updated_at=? WHERE id IN (${selected})`, [
        Number(action.suspended),
        this.clock().toISOString(),
        bind,
      ])
      return
    }
    const notes = this.rows<NoteRow>(
      `SELECT ${noteFields} FROM notes WHERE id IN
      (SELECT note_id FROM cards WHERE id IN (${selected}))`,
      [bind],
    )
    for (const row of notes) {
      const note = parseNote(row)
      if (action.kind === 'move') await this.saveNote({ ...note, deck_id: action.deckId })
      else {
        const tag = action.tag.trim().replace(/^#/, '')
        if (tag && !note.tags.includes(tag)) await this.saveNote({ ...note, tags: [...note.tags, tag] })
      }
    }
  }
  async grade(cardId: string, rating: Grade, previewTime: string, durationMs: number) {
    finiteRange(rating, 1, 4, true)
    const at = validDate(previewTime)
    const card = this.rows<Card>('SELECT * FROM cards WHERE id=?', [cardId])[0]
    if (
      !card ||
      card.updated_at > at ||
      card.suspended ||
      (card.buried_until && card.buried_until > at) ||
      (card.state !== 0 && card.due_at > at) ||
      (card.last_review_at && card.last_review_at >= at)
    )
      throw Error('This card has changed. Refresh the study session.')
    const deck = this.rows<Deck & { updated_at: string }>('SELECT * FROM decks WHERE id=?', [card.deck_id])[0]
    if (deck.updated_at > at) throw Error('Deck settings changed. Refresh the study session.')
    if (card.state === 0 || card.state === 2) {
      const limit = card.state === 0 ? deck.new_cards_per_day : deck.max_reviews_per_day
      const { start, end } = localDayBounds(new Date(at))
      const used = this.number(
        `SELECT count(*) FROM review_logs l JOIN cards c ON c.id=l.card_id
        WHERE c.deck_id=? AND l.reviewed_at>=? AND l.reviewed_at<? AND l.state_before=?`,
        [card.deck_id, start, end, card.state],
      )
      if (used >= limit) throw Error('The daily limit for this deck has been reached.')
    }
    const result = outcomes(card, deck.desired_retention, at, deck.maximum_interval)[rating].card
    const logId = crypto.randomUUID()
    const until = localDayBounds(new Date(at)).end
    const siblings = deck.bury_siblings
      ? this.rows<Card>("SELECT * FROM cards WHERE note_id=? AND id<>? AND coalesce(buried_until,'')<?", [
          card.note_id,
          card.id,
          until,
        ])
      : []
    const threshold = deck.leech_threshold ?? 8
    const leech =
      result.lapses > card.lapses && result.lapses >= threshold && (result.lapses - threshold) % 4 === 0
    const note = this.note(card.note_id)!
    const addedLeech = leech && !note.tags.includes('leech')
    const tags = addedLeech ? [...note.tags, 'leech'] : undefined
    const due = result.due.toISOString()
    const write: ReviewWrite = {
      undo: { card, siblings, at, addedLeech },
      card: {
        ...card,
        state: result.state,
        stability: result.stability,
        difficulty: result.difficulty,
        elapsed_days: result.elapsed_days,
        scheduled_days: result.scheduled_days,
        reps: result.reps,
        lapses: result.lapses,
        last_review_at: at,
        due_at: due,
        updated_at: at,
      },
      log: {
        id: logId,
        card_id: card.id,
        rating,
        state_before: card.state,
        stability_before: card.stability,
        difficulty_before: card.difficulty,
        due_before: card.due_at,
        scheduled_days: result.scheduled_days,
        elapsed_days: result.elapsed_days,
        duration_ms: finiteRange(Math.round(durationMs), 0, Number.MAX_SAFE_INTEGER, true),
        reviewed_at: at,
        local_day: localDate(new Date(at)),
      },
      siblings: siblings.map((sibling) => sibling.id),
      until,
      leechTag: tags
        ? { tags, hash: await contentHash({ ...note, tags }), updatedAt: this.clock().toISOString() }
        : undefined,
    }
    this.applyReview(write)
    this.lastReviewWrite = write
    return { logId, leech, due }
  }

  applyReview({ card, log, siblings, until, leechTag, undo }: ReviewWrite) {
    const fields = [
      'state',
      'stability',
      'difficulty',
      'elapsed_days',
      'scheduled_days',
      'reps',
      'lapses',
      'last_review_at',
      'due_at',
      'updated_at',
    ] as const
    this.exec('UPDATE cards SET ' + fields.map((key) => key + '=?').join(',') + ' WHERE id=?', [
      ...fields.map((key) => card[key]),
      card.id,
    ])
    this.exec(
      'INSERT INTO review_logs(' + archivedLogColumns.join(',') + ') VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
      archivedLogColumns.map((key) => log[key] ?? null),
    )
    if (undo)
      this.exec('INSERT INTO review_undo(log_id,snapshot) VALUES(?,?)', [log.id, JSON.stringify(undo)])
    if (siblings.length)
      this.exec('UPDATE cards SET buried_until=?,updated_at=? WHERE id IN (SELECT value FROM json_each(?))', [
        until,
        log.reviewed_at,
        JSON.stringify(siblings),
      ])
    if (leechTag)
      this.exec('UPDATE notes SET tags_json=?,content_hash=?,updated_at=? WHERE id=?', [
        JSON.stringify(leechTag.tags),
        leechTag.hash,
        leechTag.updatedAt,
        card.note_id,
      ])
  }

  async undo(logId: string) {
    const snapshot = this.sql.selectValue('SELECT snapshot FROM review_undo WHERE log_id=?', [logId])
    const s: UndoSnapshot | undefined = typeof snapshot === 'string' ? JSON.parse(snapshot) : undefined
    if (!s || this.sql.selectValue('SELECT id FROM review_logs ORDER BY rowid DESC LIMIT 1') !== logId)
      return false
    const current = this.rows<Card>('SELECT * FROM cards WHERE id=?', [s.card.id])[0]
    if (!current || current.updated_at !== s.at || current.reps !== s.card.reps + 1) return false
    this.exec(
      'UPDATE cards SET ' +
        cardColumns
          .filter((c) => c !== 'id')
          .map((c) => c + '=?')
          .join(',') +
        ' WHERE id=?',
      [...cardColumns.filter((c) => c !== 'id').map((key) => s.card[key]), s.card.id],
    )
    for (const sibling of s.siblings)
      this.exec('UPDATE cards SET buried_until=?,updated_at=? WHERE id=? AND updated_at=?', [
        sibling.buried_until,
        sibling.updated_at,
        sibling.id,
        s.at,
      ])
    if (s.addedLeech) {
      const note = this.note(s.card.note_id)!
      await this.saveNote({ ...note, tags: note.tags.filter((t) => t !== 'leech') })
    }
    this.exec('DELETE FROM review_logs WHERE id=?', [logId])
    return true
  }
  suspend(id: string, value: boolean) {
    this.exec('UPDATE cards SET suspended=?,updated_at=? WHERE id=?', [
      Number(value),
      this.clock().toISOString(),
      id,
    ])
  }
  bury(id: string) {
    this.exec('UPDATE cards SET buried_until=?,updated_at=? WHERE id=?', [
      localDayBounds(this.clock()).end,
      this.clock().toISOString(),
      id,
    ])
  }
  stats(deckId?: string) {
    return studyStats(this.sql, this.clock(), deckId)
  }
  media(filename: string) {
    return (
      this.rows<Media>('SELECT filename,mime_type,data FROM media_assets WHERE filename=?', [filename])[0] ??
      null
    )
  }
  storeMedia(asset: Media) {
    if (asset.filename.includes('/') || !(asset.data instanceof Uint8Array))
      throw Error('Invalid media file.')
    validatePath(asset.filename)
    const stored = this.media(asset.filename)
    if (stored) {
      if (stored.data.length !== asset.data.length || !stored.data.every((byte, i) => asset.data[i] === byte))
        throw Error('A different media file already uses the name ' + asset.filename + '.')
    } else
      this.exec(
        'INSERT INTO media_assets(id,filename,mime_type,data,byte_size,created_at) VALUES(?,?,?,?,?,?)',
        [
          crypto.randomUUID(),
          asset.filename,
          asset.mime_type,
          asset.data,
          asset.data.byteLength,
          this.clock().toISOString(),
        ],
      )
    return asset.filename
  }
  backup(): Backup {
    // v1 images predate the materialized local civil day. Restore derives it
    // from the original review timestamp when the collection doesn't carry it.
    const fields = this.number('PRAGMA user_version') >= 2 ? archivedLogColumns : logColumns
    return {
      version: 1,
      decks: this.library().decks,
      notes: this.notes(),
      cards: this.rows<Card>('SELECT ' + cardColumns.join(',') + ' FROM cards ORDER BY rowid'),
      review_logs: this.rows<ReviewLog>('SELECT ' + fields.join(',') + ' FROM review_logs ORDER BY rowid'),
      media: this.rows<Media>('SELECT filename,mime_type,data FROM media_assets ORDER BY rowid'),
    }
  }
  async importContent(
    decks: DeckInput[],
    notes: NoteInput[],
    media: Media[] = [],
    schedules: ImportedSchedule[] = [],
    mediaReplacements: Record<string, string> = {},
    expected?: { noteHashes: Record<string, string | null> },
  ) {
    for (const [id, hash] of Object.entries(expected?.noteHashes ?? {})) {
      if ((this.sql.selectValue('SELECT content_hash FROM notes WHERE id=?', [id]) ?? null) !== hash)
        throw Error('A note changed in another tab during synchronization. Please sync again.')
    }
    const waiting = new Map(decks.map((d, i) => [d.id ?? String(i), d]))
    while (waiting.size) {
      const before = waiting.size
      for (const [key, deck] of waiting) {
        if (deck.parent_id && waiting.has(deck.parent_id)) continue
        this.saveDeck(deck)
        waiting.delete(key)
      }
      if (before === waiting.size) throw Error('The deck hierarchy contains a cycle.')
    }
    const byNote = new Map<string, ImportedSchedule[]>()
    for (const schedule of schedules) {
      if (!byNote.has(schedule.note_id)) byNote.set(schedule.note_id, [])
      byNote.get(schedule.note_id)!.push(schedule)
    }
    for (const note of notes) {
      const schedules = note.id ? byNote.get(note.id) : undefined
      const old = schedules && note.id ? this.cardsForNote(note.id) : []
      const id = await this.saveNote(note)
      for (const s of schedules ?? []) {
        if (old.some((c) => c.ordinal === s.ordinal)) continue
        const days = finiteRange(s.scheduled_days, 1, 36500, true),
          due = validDate(s.due_at)
        this.exec(
          `UPDATE cards SET state=2,stability=?,difficulty=?,scheduled_days=?,reps=?,lapses=?,due_at=?,last_review_at=?
          WHERE note_id=? AND ordinal=?`,
          [
            finiteRange(s.stability, 0, Number.MAX_SAFE_INTEGER),
            finiteRange(s.difficulty, 1, 10),
            days,
            finiteRange(s.reps, 0, Number.MAX_SAFE_INTEGER, true),
            finiteRange(s.lapses, 0, Number.MAX_SAFE_INTEGER, true),
            due,
            new Date(Date.parse(due) - days * 86400000).toISOString(),
            id,
            s.ordinal,
          ],
        )
      }
    }
    for (const asset of media) {
      if (Object.hasOwn(mediaReplacements, asset.filename)) {
        const previous = this.media(asset.filename)
        if (!previous || (await sha256(previous.data)) !== mediaReplacements[asset.filename])
          throw Error('A media file changed during synchronization. Please sync again.')
        this.exec('DELETE FROM media_assets WHERE filename=?', [asset.filename])
      }
      this.storeMedia(asset)
    }
  }

  async restoreBackup(b: Backup) {
    if (b.version !== 1 || ![b.decks, b.notes, b.cards, b.review_logs, b.media].every(Array.isArray))
      throw Error('Invalid DeckForge backup.')
    this.exec('DELETE FROM decks')
    this.exec('DELETE FROM media_assets')
    await this.importContent(b.decks, b.notes, b.media)
    const generated = this.rows<Pick<Card, 'note_id' | 'ordinal' | 'deck_id'>>(
      'SELECT note_id,ordinal,deck_id FROM cards',
    )
    const key = (c: Pick<Card, 'note_id' | 'ordinal' | 'deck_id'>) =>
      JSON.stringify([c.note_id, c.ordinal, c.deck_id])
    const expected = new Set(generated.map(key))
    this.exec('DELETE FROM cards')
    for (const card of b.cards) {
      if (!expected.delete(key(card))) throw Error('Card does not match the note in this backup.')
      finiteRange(card.state, 0, 3, true)
      finiteRange(card.suspended, 0, 1, true)
      for (const field of [
        'stability',
        'difficulty',
        'reps',
        'lapses',
        'elapsed_days',
        'scheduled_days',
      ] as const)
        finiteRange(card[field], 0, Number.MAX_SAFE_INTEGER)
      validDate(card.due_at)
      validDate(card.created_at)
      validDate(card.updated_at)
      if (card.last_review_at) validDate(card.last_review_at)
      if (card.buried_until) validDate(card.buried_until)
      this.exec(
        'INSERT INTO cards(' +
          cardColumns.join(',') +
          ') VALUES(' +
          cardColumns.map(() => '?').join(',') +
          ')',
        cardColumns.map((key) => card[key]),
      )
    }
    if (expected.size) throw Error('The backup is missing scheduled cards.')
    for (const log of b.review_logs) {
      validDate(log.reviewed_at)
      if (
        log.local_day != null &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(log.local_day) ||
          validDate(log.local_day).slice(0, 10) !== log.local_day)
      )
        throw Error('Invalid local review day in backup.')
      this.exec(
        'INSERT INTO review_logs(' +
          archivedLogColumns.join(',') +
          ') VALUES(' +
          archivedLogColumns.map(() => '?').join(',') +
          ')',
        archivedLogColumns.map((key) => log[key] ?? null),
      )
    }
  }
  exportSqlite() {
    return this.sqlite.capi.sqlite3_js_db_export(this.sql)
  }
  async importSqlite(bytes: Uint8Array) {
    const source = openMemoryImage(this.sqlite, bytes, true)
    try {
      const tables = ['decks', 'notes', 'cards', 'review_logs', 'media_assets']
      const regular = ordinaryTables(source)
      if (
        ![1, 2, 3, 4].includes(Number(source.selectValue('PRAGMA user_version'))) ||
        !tables.every((name) => regular.has(name))
      )
        throw Error('This file is not a supported DeckForge collection.')
      const reader = new Repository(source, this.sqlite, this.storage, this.clock)
      await this.restoreBackup(reader.backup())
    } finally {
      source.close()
    }
  }
}
