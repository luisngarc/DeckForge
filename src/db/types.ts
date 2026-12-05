export type NoteType = 'basic' | 'reversed' | 'cloze'
export type Grade = 1 | 2 | 3 | 4
interface DeckScheduling {
  maximum_interval?: number
  bury_siblings?: boolean
  leech_threshold?: number
}
export interface DeckInput extends DeckScheduling {
  id?: string
  name: string
  description?: string
  parent_id?: string | null
  desired_retention?: number
  new_cards_per_day?: number
  max_reviews_per_day?: number
  slug?: string
}
export interface Deck extends Required<Omit<DeckInput, keyof DeckScheduling>>, DeckScheduling {
  total: number
  due: number
  new_count: number
}
export interface NoteInput {
  id?: string
  deck_id: string
  note_type: NoteType
  front_md: string
  back_md: string
  extra_md?: string
  tags?: string[]
  source_ref?: string | null
}
export interface Note extends Required<NoteInput> {
  content_hash: string
}
export interface Card {
  id: string
  note_id: string
  deck_id: string
  ordinal: number
  state: number
  due_at: string
  stability: number
  difficulty: number
  elapsed_days: number
  scheduled_days: number
  reps: number
  lapses: number
  last_review_at: string | null
  suspended: number
  buried_until: string | null
  created_at: string
  updated_at: string
}
export interface StudyCard extends Card {
  note: Note
  retention: number
  maximum_interval?: number
  bury_siblings?: boolean
}
export interface ReviewLog {
  id: string
  card_id: string
  rating: Grade
  state_before: number
  stability_before: number
  difficulty_before: number
  due_before: string
  scheduled_days: number
  elapsed_days: number
  duration_ms: number
  reviewed_at: string
  local_day?: string | null
}
export interface Media {
  filename: string
  mime_type: string
  data: Uint8Array
}
export interface Backup {
  version: 1
  decks: Deck[]
  notes: Note[]
  cards: Card[]
  review_logs: ReviewLog[]
  media: Media[]
}
export interface Library {
  storage: 'OPFS' | 'IndexedDB'
  decks: Deck[]
  reviewedToday: number
}
export interface StudyStats {
  days: { date: string; count: number }[]
  forecast: { date: string; learning: number; review: number }[]
  maturity: { new: number; learning: number; young: number; mature: number; suspended: number }
  retention: number | null
  target: number
  streak: number
  meanDurationMs: number
}
export interface ImportedSchedule {
  note_id: string
  ordinal: number
  stability: number
  difficulty: number
  reps: number
  lapses: number
  due_at: string
  scheduled_days: number
}
export type BrowseSort = 'recent' | 'due' | 'lapses'
export type BulkAction =
  | { kind: 'suspend'; suspended: boolean }
  | { kind: 'tag'; tag: string }
  | { kind: 'move'; deckId: string }
export interface DatabaseAPI {
  stats(deckId?: string): Promise<StudyStats>
  library(): Promise<Library>
  saveDeck(deck: DeckInput): Promise<string>
  deleteDeck(id: string): Promise<void>
  resetDemo(): Promise<void>
  saveNote(note: NoteInput): Promise<string>
  notes(deckId?: string, query?: string): Promise<Note[]>
  note(id: string): Promise<Note | null>
  browse(
    deckId: string | undefined,
    query: string,
    offset: number,
    limit: number,
    sort?: BrowseSort,
  ): Promise<{ cards: StudyCard[]; total: number }>
  bulkEdit(cardIds: string[], action: BulkAction): Promise<void>
  studyCards(ids: string[]): Promise<StudyCard[]>
  examLoad(deckIds: string[]): Promise<{ days: { day: string; amount: number }[]; meanDurationMs: number }>
  studyQueue(deckId?: string): Promise<{ cards: StudyCard[]; recheckAt: string }>
  nextDue(deckId?: string): Promise<string | null>
  search(query: string, limit?: number): Promise<Note[]>
  queue(deckId?: string, cram?: boolean, tag?: string, limit?: number): Promise<StudyCard[]>
  grade(
    cardId: string,
    rating: Grade,
    previewTime: string,
    durationMs: number,
  ): Promise<{ logId: string; leech: boolean; due: string }>
  undo(logId: string): Promise<boolean>
  suspend(cardId: string, suspended: boolean): Promise<void>
  bury(cardId: string): Promise<void>
  cardsForNote(noteId: string): Promise<Card[]>
  storeMedia(media: Media): Promise<string>
  media(filename: string): Promise<Media | null>
  backup(): Promise<Backup>
  importContent(
    decks: DeckInput[],
    notes: NoteInput[],
    media?: Media[],
    schedules?: ImportedSchedule[],
    mediaReplacements?: Record<string, string>,
    expected?: { noteHashes: Record<string, string | null> },
  ): Promise<void>
  restoreBackup(backup: Backup): Promise<void>
  exportSqlite(): Promise<Uint8Array>
  importSqlite(bytes: Uint8Array): Promise<void>
}
