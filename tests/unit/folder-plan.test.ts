import { describe, it, expect } from 'vitest'
import { planFolderSync } from '../../src/engine/folderPlan'
import { parseDeck, serializeDeck, type VaultFiles } from '../../src/engine/markdownVault'
import { sha256 } from '../../src/engine/contentHash'
import type { HashPair, Resolution } from '../../src/engine/folderSync'
const text = new TextDecoder()
const oldPath = 'decks/systems.md',
  newPath = 'decks/architecture.md'
function bytes(slug: string, front: string) {
  return new TextEncoder().encode(
    serializeDeck({ id: 'stable', name: slug, slug }, [
      { id: 'note', deck_id: 'stable', note_type: 'basic', front_md: front, back_md: 'Answer' },
    ]),
  )
}
const oldBytes = bytes('systems', 'Original'),
  renamed = bytes('architecture', 'Original')
async function plan(
  local: VaultFiles,
  disk: VaultFiles,
  base: Record<string, HashPair>,
  choices: Record<string, Resolution> = {},
  versions: Record<string, string> = {},
) {
  const hashes = async (files: VaultFiles) =>
    new Map(await Promise.all(Array.from(files, async ([key, value]) => [key, await sha256(value)] as const)))
  return planFolderSync(local, disk, await hashes(local), await hashes(disk), base, choices, versions)
}
describe('folder renames', () => {
  it('replaces the old path exactly once after a local rename, including a legacy baseline', async () => {
    const local = new Map([[newPath, renamed]]),
      disk:VaultFiles = new Map([[oldPath, oldBytes]])
    const original = await sha256(oldBytes)
    const first = await plan(local, disk, { [oldPath]: { local: original, disk: original } })
    expect(first.conflicts).toEqual([])
    expect(first.fromDisk.size).toBe(0)
    expect(first.writes.get(newPath)).toEqual(renamed)
    expect(first.removes.get(oldPath)).toBe(original)
    for (const [path, value] of first.writes) disk.set(path, value)
    for (const path of first.removes.keys()) disk.delete(path)
    const second = await plan(local, disk, first.baseline)
    expect(second.conflicts).toEqual([])
    expect([second.writes.size, second.removes.size, second.fromDisk.size]).toEqual([0, 0, 0])
    expect([...disk.keys()]).toEqual([newPath])
  })
  it('requires an explicit choice when the original file was also edited', async () => {
    const local = new Map([[newPath, renamed]]),
      disk = new Map([[oldPath, bytes('systems', 'Edited in folder')]])
    const original = await sha256(oldBytes),
      base = { [oldPath]: { local: original, disk: original, deckId: 'stable' } }
    const first = await plan(local, disk, base)
    expect(first.conflicts).toEqual([oldPath])
    expect([first.writes.size, first.removes.size, first.fromDisk.size]).toEqual([0, 0, 0])
    const keepLibrary = await plan(local, disk, base, { [oldPath]: 'local' }, first.versions)
    expect(keepLibrary.writes.has(newPath)).toBe(true)
    expect(keepLibrary.removes.has(oldPath)).toBe(true)
    const keepFolder = await plan(local, disk, base, { [oldPath]: 'disk' }, first.versions)
    expect(parseDeck(text.decode(keepFolder.fromDisk.get(oldPath))).notes[0].front_md).toBe(
      'Edited in folder',
    )
  })
  it('reconciles an external file-only move by stable ID', async () => {
    const original = await sha256(oldBytes)
    const result = await plan(new Map([[oldPath, oldBytes]]), new Map([[newPath, oldBytes]]), {
      [oldPath]: { local: original, disk: original, deckId: 'stable' },
    })
    expect(result.conflicts).toEqual([])
    expect(parseDeck(text.decode(result.fromDisk.get(newPath))).deck).toMatchObject({
      slug: 'architecture',
      id: 'stable',
    })
    expect(result.writes.has(oldPath)).toBe(false)
  })
})
