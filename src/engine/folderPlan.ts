import { parseDeck, serializeDeck, type VaultFiles } from './markdownVault'
import { sha256 } from './contentHash'
import type { HashPair, Resolution } from './folderSync'

type Entry = { path: string; data: Uint8Array; hash: string; deck?: ReturnType<typeof parseDeck> }
type Pair = { local?: Entry; disk: Entry[]; prior?: { path: string; hash: HashPair } }
type Baseline = Record<string, HashPair>
interface Plan {
  conflicts: string[]
  versions: Record<string, string>
  fromDisk: VaultFiles
  writes: VaultFiles
  removes: Map<string, string>
  baseline: Baseline
  localBefore: Map<string, string | undefined>
}

/** One-sided deletions keep the surviving copy, including cards with review history. */
export function syncDirection(
  local?: string,
  disk?: string,
  baseline?: HashPair,
): 'local' | 'disk' | 'same' | 'conflict' {
  if (local === disk) return 'same'
  if (!disk) return 'local'
  if (!local) return 'disk'
  if (baseline && local === baseline.local && disk === baseline.disk) return 'same'
  if (baseline && local === baseline.local) return 'disk'
  if (baseline && disk === baseline.disk) return 'local'
  return 'conflict'
}

export async function planFolderSync(
  local: VaultFiles,
  disk: VaultFiles,
  localHashes: Map<string, string>,
  diskHashes: Map<string, string>,
  baseline: Baseline,
  choices: Record<string, Resolution>,
  expectedVersions: Record<string, string>,
): Promise<Plan> {
  const pairs = new Map<string, Pair>()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const localIdsBySlug = new Map<string, string>()
  function index(files: VaultFiles, hashes: Map<string, string>, side: 'local' | 'disk') {
    for (const [path, data] of files) {
      const deck = path.startsWith('decks/') ? parseDeck(decoder.decode(data)) : undefined
      if (deck && side === 'local') localIdsBySlug.set(deck.deck.slug, deck.deck.id)
      const deckId = deck?.deck.id.startsWith('vault:')
        ? (localIdsBySlug.get(deck.deck.slug) ?? deck.deck.id)
        : deck?.deck.id
      const id = deckId ? 'deck:' + deckId : 'file:' + path
      const pair = pairs.get(id) ?? { disk: [] }
      pairs.set(id, pair)
      const entry = { path, data, deck, hash: hashes.get(path)! }
      if (side === 'local') pair.local = entry
      else pair.disk.push(entry)
    }
  }
  index(local, localHashes, 'local')
  index(disk, diskHashes, 'disk')
  for (const [path, item] of Object.entries(baseline)) {
    if (item.deckId) {
      const pair = pairs.get('deck:' + item.deckId)
      if (pair) pair.prior = { path, hash: item }
    }
  }
  const plan: Plan = {
    conflicts: [],
    versions: {},
    fromDisk: new Map(),
    writes: new Map(),
    removes: new Map(),
    baseline: {},
    localBefore: new Map(),
  }
  const claimed = new Set<string>()
  for (const pair of pairs.values()) {
    const library = pair.local
    let remote = pair.disk[0]
    // If the previous pass copied the new name and stopped before removing the old one,
    // a matching destination and unchanged old file make the cleanup safe to retry.
    if (pair.disk.length > 1) {
      const destination = pair.disk.find((file) => file.path === library?.path && file.hash === library?.hash)
      const old = pair.disk.find((file) => file !== destination && baseline[file.path]?.disk === file.hash)
      if (pair.disk.length !== 2 || !destination || !old)
        throw new Error(
          'Multiple vault files contain the same deck: ' + pair.disk.map((entry) => entry.path).join(', '),
        )
      plan.removes.set(old.path, old.hash)
      remote = destination
    }
    const originalPath =
      pair.prior?.path ?? [library?.path, remote?.path].find((path) => path && baseline[path])
    const original = originalPath ? baseline[originalPath] : undefined
    const declared = remote?.deck ? 'decks/' + remote.deck.deck.slug + '.md' : remote?.path
    // A folder rename may move the file with its original frontmatter intact.
    const remotePath =
      originalPath && remote?.path !== originalPath && declared === originalPath ? remote.path : declared
    const moved = Boolean(library && remote && (library.path !== remote.path || remote.path !== remotePath))
    let direction = syncDirection(library?.hash, remote?.hash, original)
    if (moved && library && remote) {
      const localChanged = !original || library.path !== originalPath || library.hash !== original.local
      const diskChanged = !original || remote.path !== originalPath || remote.hash !== original.disk
      direction = localChanged && diskChanged ? 'conflict' : diskChanged ? 'disk' : 'local'
    }
    const key = originalPath ?? library?.path ?? remote.path
    if (direction === 'conflict') {
      const version = JSON.stringify([library?.path, library?.hash, remote?.path, remote?.hash])
      plan.versions[key] = version
      if (choices[key] && version === expectedVersions[key]) direction = choices[key]
      else {
        plan.conflicts.push(key)
        continue
      }
    }
    const fromDisk = direction === 'disk'
    const target = fromDisk ? remotePath! : library!.path
    if (claimed.has(target)) throw new Error('Two decks resolve to ' + target)
    claimed.add(target)
    let bytes = fromDisk ? remote.data : library!.data
    let hash = fromDisk ? remote.hash : library!.hash
    if (fromDisk && remote.deck && remotePath !== declared) {
      const renamed = { ...remote.deck.deck, slug: target.slice('decks/'.length, -'.md'.length) }
      bytes = new TextEncoder().encode(serializeDeck(renamed, remote.deck.notes))
      hash = await sha256(bytes)
    }
    if (fromDisk) {
      plan.fromDisk.set(target, bytes)
      plan.localBefore.set(library?.path ?? target, library?.hash)
    }
    // A target belonging to another stable ID must never be replaced by a move.
    if (disk.has(target) && remote?.path !== target)
      throw new Error('The move destination is occupied: ' + target)
    if (local.has(target) && library?.path !== target)
      throw new Error('A different deck uses the path ' + target)
    if (direction !== 'same' && diskHashes.get(target) !== hash) plan.writes.set(target, bytes)
    if (remote && remote.path !== target) plan.removes.set(remote.path, remote.hash)
    plan.baseline[target] = {
      deckId: (library?.deck ?? remote?.deck)?.deck.id,
      local: library?.hash,
      disk: direction === 'same' ? remote.hash : hash,
    }
  }
  return plan
}
