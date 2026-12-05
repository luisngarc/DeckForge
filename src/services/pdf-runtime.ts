import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
let caching: Promise<void> | undefined

async function cacheForReading() {
  const cache = await caches.open('deckforge-optional-assets')
  // An import can start before the installing service worker controls this tab.
  // Both hashed URLs are required to draw the cited page on an offline reload.
  const urls = [import.meta.url, workerUrl]
  const cached = await Promise.all(urls.map((url) => cache.match(url, { ignoreVary: true })))
  const missing = urls.filter((_, index) => !cached[index])
  if (missing.length) await cache.addAll(missing)
}

export async function reader() {
  if (import.meta.env.PROD && 'caches' in globalThis) {
    caching ??= cacheForReading().catch(() => {
      // Storage limits still allow reading the current document online.
      caching = undefined
    })
    await caching
  }
  return pdfjs
}
