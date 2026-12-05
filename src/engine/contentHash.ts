import type { NoteInput } from '../db/types'

export async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('')
}

export function contentHash(note: NoteInput): Promise<string> {
  const fields = [
    note.note_type,
    note.front_md,
    note.back_md,
    note.extra_md ?? '',
    note.tags ?? [],
    note.source_ref ?? null,
  ]
  return sha256(new TextEncoder().encode(JSON.stringify(fields)))
}
