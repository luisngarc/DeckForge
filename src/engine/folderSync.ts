import { checkImportSize } from './importBudget'
import { get, set, del } from 'idb-keyval'
import type { DatabaseAPI } from '../db/types'
import { sha256 } from './contentHash'
import { markFolderLink } from './vaultStartup'
import { planFolderSync } from './folderPlan'
import {
  isVaultFile,
  mergeContent,
  readVaultFiles,
  validatePath,
  vaultFiles,
  type VaultFiles,
} from './markdownVault'

export interface VaultDirectory extends FileSystemDirectoryHandle {
  entries(): AsyncIterable<[string, FileSystemDirectoryHandle | FileSystemFileHandle]>
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
}
declare global {
  interface Window {
    showDirectoryPicker?: (options: { mode: 'readwrite'; id: string }) => Promise<VaultDirectory>
  }
}
export type HashPair = { local?: string; disk?: string; deckId?: string }
type Baseline = Record<string, HashPair>
interface Link {
  dir: VaultDirectory
  baseline: Baseline
}
const key = 'deckforge.vault-folder.v1'

export function linkedFolder() {
  return get<Link>(key)
}
let pendingLock: Promise<unknown> = Promise.resolve()
async function withFolderLock<T>(task: () => Promise<T>): Promise<T> {
  if (navigator.locks) return await navigator.locks.request('deckforge:folder-sync', task)
  const next = pendingLock.then(task, task)
  pendingLock = next.catch(() => undefined)
  return next
}
export function unlinkFolder() {
  return withFolderLock(async () => {
    await del(key)
    markFolderLink(false)
  })
}
export function linkFolder(dir: VaultDirectory) {
  return withFolderLock(async () => {
    const old = await linkedFolder()
    if (old && (await old.dir.isSameEntry(dir))) {
      markFolderLink(true)
      return old
    }
    const link: Link = { dir, baseline: {} }
    await set(key, link)
    markFolderLink(true)
    return link
  })
}

/** Both full backup formats use a SQLite transaction. Detach first so an interrupted
 * restore can never pair a new collection with an old folder on the next launch. */
export function replaceLibrary(restore: () => Promise<void>) {
  return withFolderLock(async () => {
    const original = await linkedFolder()
    if (original) {
      await del(key)
      markFolderLink(false)
    }
    try {
      await restore()
    } catch (error) {
      if (original) {
        await set(key, original)
        markFolderLink(true)
      }
      throw error
    }
  })
}

async function folderFiles(root: VaultDirectory): Promise<VaultFiles> {
  const files: VaultFiles = new Map()
  let bytes = 0
  async function visit(dir: VaultDirectory, prefix: string) {
    for await (const [name, handle] of dir.entries()) {
      if (!prefix && !['decks', 'media'].includes(name)) continue
      const path = prefix + name
      if (handle.kind === 'directory') {
        if (prefix !== 'media/') await visit(handle as VaultDirectory, path + '/')
      } else if (isVaultFile(path)) {
        validatePath(path)
        const file = await handle.getFile()
        bytes += file.size
        checkImportSize(bytes)
        files.set(path, new Uint8Array(await file.arrayBuffer()))
      }
    }
  }
  await visit(root, '')
  return files
}
const hashes = (files: VaultFiles) =>
  Promise.all(Array.from(files, async ([path, bytes]) => [path, await sha256(bytes)] as const)).then(
    (entries) => new Map(entries),
  )
export type Resolution = 'local' | 'disk'
export { syncDirection } from './folderPlan'

async function writeFile(root: VaultDirectory, path: string, data: Uint8Array, expected?: string) {
  const parts = validatePath(path).split('/')
  let dir: FileSystemDirectoryHandle = root
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true })
  const name = parts.at(-1)!
  let handle: FileSystemFileHandle | undefined
  try {
    handle = await dir.getFileHandle(name)
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e
  }
  const current = handle && (await sha256(new Uint8Array(await (await handle.getFile()).arrayBuffer())))
  if (current !== expected) throw new Error('File changed during sync: ' + path)
  handle ??= await dir.getFileHandle(name, { create: true })
  const stream = await handle.createWritable()
  try {
    await stream.write(new Uint8Array(data))
    await stream.close()
  } catch (error) {
    await stream.abort().catch(() => undefined)
    throw error
  }
}

export interface SyncResult {
  conflicts: string[]
  versions: Record<string, string>
  read: number
  written: number
}
export async function syncFolder(
  db: Pick<DatabaseAPI, 'backup' | 'importContent'>,
  choices: Record<string, Resolution> = {},
  requestPermission = true,
  expectedVersions: Record<string, string> = {},
): Promise<SyncResult> {
  async function sync(): Promise<SyncResult> {
    const link = await linkedFolder()
    if (!link) throw new Error('Choose a vault folder first.')
    const { dir, baseline } = link
    const options = { mode: 'readwrite' } as const
    if (
      (await dir.queryPermission(options)) !== 'granted' &&
      (!requestPermission || (await dir.requestPermission(options)) !== 'granted')
    ) {
      throw new Error('Folder access requires permission.')
    }
    const [backup, disk] = await Promise.all([db.backup(), folderFiles(dir)])
    const local = vaultFiles(backup)
    const [localHash, diskHash] = await Promise.all([hashes(local), hashes(disk)])
    const plan = await planFolderSync(local, disk, localHash, diskHash, baseline, choices, expectedVersions)
    if (plan.conflicts.length)
      return { conflicts: plan.conflicts, versions: plan.versions, read: 0, written: 0 }
    const incoming = plan.fromDisk.size ? readVaultFiles(plan.fromDisk) : null
    if (incoming) {
      const current = await hashes(vaultFiles(await db.backup()))
      for (const [path, expected] of plan.localBefore) {
        if (current.get(path) !== expected) throw new Error('Library changed during sync: ' + path)
      }
      const replacements: Record<string, string> = {}
      for (const asset of incoming.media) {
        const previous = localHash.get('media/' + asset.filename)
        if (previous) replacements[asset.filename] = previous
      }
      const hashesByNote = new Map(backup.notes.map((note) => [note.id, note.content_hash]))
      const noteHashes = Object.fromEntries(
        incoming.notes
          .filter((note) => note.id)
          .map((note) => [note.id!, hashesByNote.get(note.id!) ?? null]),
      )
      await mergeContent(incoming, backup, (decks, notes, media) =>
        db.importContent(decks, notes, media, [], replacements, { noteHashes }),
      )
    }
    // Copy first, then retire only the exact old file from the preflight read.
    for (const [path, data] of plan.writes) await writeFile(dir, path, data, diskHash.get(path))
    for (const [path, expected] of plan.removes) {
      const parts = validatePath(path).split('/')
      let parent: FileSystemDirectoryHandle = dir
      for (const part of parts.slice(0, -1)) parent = await parent.getDirectoryHandle(part)
      const name = parts.at(-1)!
      const file = await (await parent.getFileHandle(name)).getFile()
      if ((await sha256(new Uint8Array(await file.arrayBuffer()))) !== expected)
        throw new Error('File changed during rename: ' + path)
      await parent.removeEntry(name)
    }
    if (plan.fromDisk.size) {
      const after = await hashes(vaultFiles(await db.backup()))
      for (const path of plan.fromDisk.keys()) plan.baseline[path].local = after.get(path)
    }
    await set(key, { dir, baseline: plan.baseline })
    return { conflicts: [], versions: {}, read: plan.fromDisk.size, written: plan.writes.size }
  }
  return withFolderLock(sync)
}
