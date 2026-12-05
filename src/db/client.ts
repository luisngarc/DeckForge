import type { DatabaseAPI } from './types'

let worker: Worker | undefined
let sequence = 0
const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (reason: Error) => void }>()
function flushOnExit() {
  worker?.postMessage({ flush: true })
}
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushOnExit()
  })
  window.addEventListener('pagehide', flushOnExit)
}
function connection() {
  if (worker) return worker
  const channel = new Worker(new URL('./worker.ts', import.meta.url), {
    type: 'module',
    name: 'DeckForge SQLite',
  })
  channel.onmessage = ({ data }) => {
    const pending = waiting.get(data.id)
    if (!pending) return
    waiting.delete(data.id)
    if (data.error) pending.reject(new Error(data.error))
    else pending.resolve(data.result)
  }
  channel.onerror = (event) => {
    for (const request of waiting.values())
      request.reject(new Error(event.message || 'The local database worker could not start.'))
    waiting.clear()
    channel.terminate()
    worker = undefined
  }
  return (worker = channel)
}
export const db = new Proxy({} as DatabaseAPI, {
  get(_target, method: keyof DatabaseAPI) {
    return (...args: unknown[]) =>
      new Promise((resolve, reject) => {
        const channel = connection(),
          id = ++sequence
        waiting.set(id, { resolve, reject })
        try {
          channel.postMessage({ id, method, args })
        } catch (error) {
          waiting.delete(id)
          reject(error)
        }
      })
  },
})
