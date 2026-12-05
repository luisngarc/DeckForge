const prefix = 'deckforge-grown-tree:'
const changed = 'deckforge:grove'
export function growTree(deadline: number, minutes: number) {
  const key = prefix + deadline
  if (localStorage.getItem(key) !== null) return
  localStorage.setItem(key, String(minutes))
  window.dispatchEvent(new Event(changed))
}
export function readTrees() {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(prefix))
    .map((key) => Number(key.slice(prefix.length)))
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
}
export function watchGrove(listener: () => void) {
  const storage = (e: StorageEvent) => {
    if (!e.key || e.key.startsWith(prefix)) listener()
  }
  window.addEventListener('storage', storage)
  window.addEventListener(changed, listener)
  return () => {
    window.removeEventListener('storage', storage)
    window.removeEventListener(changed, listener)
  }
}
