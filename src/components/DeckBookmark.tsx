import { useSyncExternalStore } from 'react'
import { Bookmark } from 'lucide-react'
import type { Language } from '../i18n/strings'

const key = 'deckforge-deck-bookmarks'
const eventName = 'deckforge:bookmarks'
function subscribe(changed: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === key) changed()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener(eventName, changed)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(eventName, changed)
  }
}
function snapshot() {
  return localStorage.getItem(key) ?? '[]'
}
function ids(value: string): string[] {
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}
export function useDeckBookmarks() {
  return ids(useSyncExternalStore(subscribe, snapshot))
}
export function DeckBookmark({
  id,
  name,
  marked,
  lang,
}: {
  id: string
  name: string
  marked: boolean
  lang: Language
}) {
  const label = (lang === 'es' ? 'Marcar mazo' : 'Bookmark deck') + ' · ' + name
  return (
    <button
      type="button"
      className="deck-bookmark"
      aria-label={label}
      title={marked ? (lang === 'es' ? 'Quitar marcador' : 'Remove bookmark') : label}
      aria-pressed={marked}
      onClick={() => {
        const current = new Set(ids(snapshot()))
        if (current.has(id)) current.delete(id)
        else current.add(id)
        localStorage.setItem(key, JSON.stringify([...current]))
        window.dispatchEvent(new Event(eventName))
      }}
    >
      <Bookmark size={16} fill={marked ? 'currentColor' : 'none'} />
    </button>
  )
}
