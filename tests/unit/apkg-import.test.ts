import { beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import initSqlite, { type Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { readAnkiPackage } from '../../src/engine/apkgImporter'
import { mediaManifest } from '../../src/engine/ankiProto'
import { Repository } from '../../src/db/repository'
import { execute } from '../../src/db/dispatch'
let sqlite: Sqlite3Static
beforeAll(async () => {
  sqlite = await initSqlite()
})
const load = (name: string) =>
  new Uint8Array(readFileSync(new URL('../fixtures/' + name + '.apkg', import.meta.url)))
describe('Anki collection archives', () => {
  it.each(['anki2', 'anki21', 'anki21b'])('reads %s with local media and review intervals', (format) => {
    const pkg = readAnkiPackage(load('sample-' + format), sqlite)
    expect(pkg.format).toBe(format)
    expect(pkg.decks).toHaveLength(1)
    expect(pkg.notes.map((n) => n.type)).toEqual(['basic', 'reversed', 'cloze'])
    expect(pkg.notes[0].fields[1]).toContain('[sound:voice.ogg]')
    expect(pkg.media.map((m) => m.filename)).toEqual(['diagram.png', 'voice.ogg'])
    expect(pkg.media[0].data.subarray(0, 4)).toEqual(Uint8Array.of(137, 80, 78, 71))
    expect(pkg.schedules.map((s) => s.ordinal)).toEqual([0, 0, 1, 1, 2])
    expect(pkg.schedules[0]).toMatchObject({ stability: 12, difficulty: 5.4, reps: 8, lapses: 2 })
  })
  it('only seeds FSRS for a new imported card and preserves later progress on reimport', async () => {
    const pkg = readAnkiPackage(load('sample-anki21b'), sqlite)
    const repo = new Repository(new sqlite.oo1.DB(':memory:', 'c'), sqlite, 'IndexedDB')
    try {
      await repo.initialize()
      const note = pkg.notes[0]
      const clean = {
        id: note.id,
        deck_id: note.deck_id,
        note_type: note.type,
        front_md: 'Sample',
        back_md: 'Pixel',
      }
      await execute(repo, 'importContent', [pkg.decks, [clean], pkg.media, pkg.schedules])
      expect(repo.cardsForNote(note.id)[0]).toMatchObject({ state: 2, reps: 8, lapses: 2 })
      await execute(repo, 'importContent', [
        pkg.decks,
        [{ ...clean, front_md: 'Updated sample' }],
        pkg.media,
        [],
      ])
      expect(repo.cardsForNote(note.id)[0]).toMatchObject({ state: 2, reps: 8, lapses: 2 })
    } finally {
      repo.sql.close()
    }
  })
  it('handles a thousand-note archive and fails closed on truncated manifest fields', () => {
    expect(readAnkiPackage(load('thousand-cards'), sqlite).notes).toHaveLength(1000)
    expect(() => mediaManifest(Uint8Array.of(10, 4, 10))).toThrow()
  })
})

it('counts content across all Zstandard frames in an entry', async () => {
  const { zstdCompressSync } = await import('node:zlib')
  const { expandFrames } = await import('../../src/engine/zstdFrames')
  const frames = Buffer.concat([zstdCompressSync(Buffer.from('one')), zstdCompressSync(Buffer.from('two'))])
  expect(new TextDecoder().decode(expandFrames(frames, 6))).toBe('onetwo')
  expect(() => expandFrames(frames, 5)).toThrow('limit')
})
