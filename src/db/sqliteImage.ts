import type { Database, Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { checkImportSize, collectionByteLimit } from '../engine/importBudget'

/** Read SQLite's own catalog directly, even when an imported file contains a table called pragma_table_list. */
export function ordinaryTables(source: Database) {
  const rows = source.selectObjects('PRAGMA main.table_list')
  return new Set(rows.filter((row) => row.type === 'table').map((row) => String(row.name)))
}

/** SQLite owns the allocated byte array once deserialize succeeds (and frees it on error). */
export function openMemoryImage(sqlite: Sqlite3Static, bytes?: Uint8Array, readonly = false) {
  const db = new sqlite.oo1.DB(':memory:', 'c')
  if (!bytes) return db
  try {
    if (readonly) {
      checkImportSize(bytes.byteLength)
      const { capi } = sqlite
      db.checkRc(capi.sqlite3_db_config(db, capi.SQLITE_DBCONFIG_ENABLE_VIEW, 0, 0))
      capi.sqlite3_limit(db, capi.SQLITE_LIMIT_LENGTH, collectionByteLimit)
      db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON')
    }
    const pointer = sqlite.wasm.allocFromTypedArray(bytes)
    const flags =
      sqlite.capi.SQLITE_DESERIALIZE_FREEONCLOSE |
      (readonly ? sqlite.capi.SQLITE_DESERIALIZE_READONLY : sqlite.capi.SQLITE_DESERIALIZE_RESIZEABLE)
    const rc = sqlite.capi.sqlite3_deserialize(db, 'main', pointer, bytes.byteLength, bytes.byteLength, flags)
    if (rc !== 0) throw Error('Could not open the SQLite database.')
    return db
  } catch (error) {
    db.close()
    throw error
  }
}
