import { createStore, delMany, get, set } from 'idb-keyval'
import type { Media, NoteInput } from '../db/types'

export interface EditorDraft {
  note: NoteInput
  tags: string
  files: string[]
  saved: number
  noteId?: string
}
const prefix = 'deckforge-draft:'
const assets = createStore('deckforge-editor', 'attachments')
export const draftKey = (id: string, editing: boolean) => prefix + (editing ? 'edit:' : 'new:') + id
export function readDraft(key: string): EditorDraft | undefined {
  try {
    const draft = JSON.parse(localStorage.getItem(key) || 'null')
    if (draft?.note?.id && Array.isArray(draft.files)) return draft
  } catch {
    /* Ignore incomplete or obsolete drafts. */
  }
}
export function latestDraft() {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(prefix))
    .map(readDraft)
    .filter((d): d is EditorDraft => !!d)
    .sort((a, b) => b.saved - a.saved)[0]
}
export const saveDraftAsset = (media: Media) => set(media.filename, media, assets)
export const loadDraftAsset = (filename: string) => get<Media>(filename, assets)
export function clearDraft(key: string, files: string[]) {
  localStorage.removeItem(key)
  return delMany(files, assets)
}
