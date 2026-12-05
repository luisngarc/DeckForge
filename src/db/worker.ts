import initSqlite from '@sqlite.org/sqlite-wasm'
import { createStore, get, getMany, set } from 'idb-keyval'
import { Repository, type ReviewWrite } from './repository'
import { execute, mutations } from './dispatch'
import { openMemoryImage } from './sqliteImage'
import type { DatabaseAPI, Library } from './types'

type Operation = keyof DatabaseAPI
const store = createStore('deckforge-storage', 'library')
const ready = initSqlite()
let repository: Repository | undefined
let revision: string | undefined
let serial = Promise.resolve()

let pendingGrades = 0
let flushTimer: ReturnType<typeof setTimeout> | undefined

type StorageWrite = { grade: ReviewWrite } | { image: Uint8Array; checkpoint: boolean }

// Only a logical mutation changes the revision. Repacking identical data in another
// tab must keep the active repository valid.
async function persist(write: StorageWrite) {
  const checkpoint = 'image' in write && write.checkpoint
  const next = checkpoint ? revision : crypto.randomUUID()
  const count = await store(
    'readwrite',
    (bucket) =>
      new Promise<number>((resolve, reject) => {
        const tx = bucket.transaction
        const check = bucket.get('revision')
        let length = 0
        tx.oncomplete = () => resolve(length)
        tx.onabort = () => reject(tx.error ?? Error('The library changed in another tab. Please retry.'))
        tx.onerror = () => reject(tx.error)
        check.onsuccess = () => {
          if (check.result !== revision) {
            tx.abort()
            return
          }
          if ('grade' in write) {
            // A peer may have folded older entries into the image at this same revision.
            const read = bucket.get('grades')
            read.onsuccess = () => {
              const grades: ReviewWrite[] = read.result ?? []
              length = grades.push(write.grade)
              bucket.put(grades, 'grades')
            }
          } else {
            bucket.put(write.image, 'image')
            bucket.delete('grades')
          }
          if (!checkpoint) {
            bucket.put(next, 'revision')
            bucket.put('IndexedDB', 'backend')
          }
        }
      }),
  )
  revision = next
  pendingGrades = count
}

async function flush(repo: Repository, checkpoint = false) {
  clearTimeout(flushTimer)
  await persist({ image: repo.exportSqlite(), checkpoint })
}
// If a host loses its isolation headers after using OPFS, copy the committed
// database to the fallback before switching the shared backend marker.
async function readOpfsImage(): Promise<Uint8Array> {
  const root = await navigator.storage.getDirectory()
  for (const suffix of ['-journal', '-wal']) {
    try {
      const journal = await (await root.getFileHandle('deckforge.sqlite3' + suffix)).getFile()
      const header = new Uint8Array(await journal.slice(0, 8).arrayBuffer())
      if (header.some((byte) => byte !== 0))
        throw Error('Open DeckForge with cross-origin isolation enabled once to recover your local database.')
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error
    }
  }
  const file = await (await root.getFileHandle('deckforge.sqlite3')).getFile()
  return new Uint8Array(await file.arrayBuffer())
}
async function connect() {
  const sqlite = await ready
  const mode = await get<Library['storage']>('backend', store)
  if (repository?.storage === 'OPFS') {
    if (mode === 'OPFS') return repository
    repository.sql.close()
    repository = undefined
  }
  if (mode !== 'IndexedDB' && self.crossOriginIsolated && sqlite.oo1.OpfsDb) {
    const db = new sqlite.oo1.OpfsDb('/deckforge.sqlite3', 'c')
    try {
      const repo = new Repository(db, sqlite, 'OPFS')
      await repo.initialize()
      await set('backend', 'OPFS', store)
      return (repository = repo)
    } catch (error) {
      db.close()
      throw error
    }
  }
  const opfsImage = mode === 'OPFS' ? await readOpfsImage() : undefined
  const savedRevision = await get<string>('revision', store)
  // Browsers without Web Locks also verify the revision during the atomic IDB write.
  if (repository && savedRevision === revision) return repository
  const [storedRevision, bytes, grades] = await getMany<string | Uint8Array | ReviewWrite[]>(
    ['revision', 'image', 'grades'],
    store,
  )
  repository?.sql.close()
  repository = undefined
  const db = openMemoryImage(sqlite, opfsImage ?? (bytes as Uint8Array | undefined))
  try {
    const repo = new Repository(db, sqlite, 'IndexedDB')
    revision = storedRevision as string | undefined
    await repo.initialize()
    const journal = Array.isArray(grades) ? grades : []
    pendingGrades = journal.length
    for (const grade of journal) repo.applyReview(grade)
    if (opfsImage && db.selectValue('PRAGMA quick_check') !== 'ok')
      throw Error('The OPFS copy failed its integrity check. Your original collection is intact.')
    if (opfsImage || !bytes) await flush(repo)
    return (repository = repo)
  } catch (error) {
    db.close()
    throw error
  }
}

async function serve(method: Operation, args: Parameters<DatabaseAPI[Operation]>) {
  const repo = await connect()
  const result = await execute(repo, method, args)
  if (repo.storage === 'IndexedDB' && mutations.has(method)) {
    try {
      if (method === 'grade' && repo.lastReviewWrite) {
        await persist({ grade: repo.lastReviewWrite })
        clearTimeout(flushTimer)
        flushTimer = setTimeout(requestFlush, pendingGrades >= 32 ? 0 : 15000)
      } else await flush(repo)
    } catch (error) {
      repo.sql.close()
      repository = undefined
      throw error
    }
  }
  return result
}
async function withLock<T>(work: () => Promise<T>): Promise<T> {
  return navigator.locks ? await navigator.locks.request('deckforge-database', work) : await work()
}
function requestFlush() {
  serial = serial
    .then(() =>
      withLock(async () => {
        if (!pendingGrades || !repository) return
        const repo = await connect()
        if (repo.storage === 'IndexedDB' && pendingGrades) await flush(repo, true)
      }),
    )
    .catch(() => {
      // Committed grade records remain durable. Retry compaction after the next operation.
    })
}
self.onmessage = (
  event: MessageEvent<{ id: number; method: Operation; args: Parameters<DatabaseAPI[Operation]> }>,
) => {
  if ('flush' in event.data) {
    requestFlush()
    return
  }
  const { id, method, args } = event.data
  serial = serial.then(async () => {
    try {
      const work = () => serve(method, args)
      const result = await withLock(work)
      self.postMessage({ id, result })
    } catch (error) {
      self.postMessage({ id, error: error instanceof Error ? error.message : String(error) })
    }
  })
}
