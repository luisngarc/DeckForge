import { Repository } from './repository'
import type { DatabaseAPI } from './types'

export const mutations = new Set<keyof DatabaseAPI>([
  'bulkEdit',
  'saveDeck',
  'deleteDeck',
  'resetDemo',
  'saveNote',
  'grade',
  'undo',
  'suspend',
  'bury',
  'storeMedia',
  'importContent',
  'restoreBackup',
  'importSqlite',
])
export async function execute<K extends keyof DatabaseAPI>(
  repo: Repository,
  method: K,
  args: Parameters<DatabaseAPI[K]>,
) {
  const write = mutations.has(method)
  if (write) repo.sql.exec('BEGIN IMMEDIATE')
  try {
    const fn = repo[method] as (...params: Parameters<DatabaseAPI[K]>) => unknown
    const result = await fn.apply(repo, args)
    if (write) repo.sql.exec('COMMIT')
    return result
  } catch (error) {
    if (write) repo.sql.exec('ROLLBACK')
    throw error
  }
}
