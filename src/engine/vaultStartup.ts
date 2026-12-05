import type { DatabaseAPI } from '../db/types'

const flag = 'deckforge:vault-linked'
export function markFolderLink(value: boolean) {
  try {
    localStorage.setItem(flag, value ? 'yes' : 'no')
  } catch {
    /* IndexedDB remains the source of truth. */
  }
}

/** Old installations predate the fast marker. Probe their existing IDB handle once. */
export function scheduleVaultSync(db: DatabaseAPI, onChange: () => void) {
  let stopped = false
  const timer = window.setTimeout(async () => {
    try {
      if (localStorage.getItem(flag) === 'no') return
      if (localStorage.getItem(flag) !== 'yes') {
        const { get } = await import('idb-keyval')
        const found = Boolean(await get('deckforge.vault-folder.v1'))
        markFolderLink(found)
        if (!found || stopped) return
      }
      const { linkedFolder, syncFolder } = await import('./folderSync')
      const link = await linkedFolder()
      if (!link) {
        markFolderLink(false)
        return
      }
      if (stopped || (await link.dir.queryPermission({ mode: 'readwrite' })) !== 'granted') return
      const result = await syncFolder(db, {}, false)
      if (!stopped && result.read) onChange()
      // The vault panel reconciles again when opened and offers per-file resolution.
    } catch {
      /* The linked folder and baseline are retained for the panel's retry with actionable errors. */
    }
  }, 250)
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
