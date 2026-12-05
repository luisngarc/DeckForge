import type { Media } from '../db/types'
import { sha256 } from './contentHash'
import type { SourcePage } from '../services/pdfExtractor'

export interface PdfSource {
  name: string
  asset?: string
  pages: number[]
  start?: number
  quote?: string
}
const prefix = 'deckforge-pdf:'
export const sourceRef = (source: PdfSource) => prefix + JSON.stringify(source)
export function pdfSource(ref?: string | null): PdfSource | undefined {
  if (!ref) return
  if (ref.startsWith(prefix)) {
    try {
      const s = JSON.parse(ref.slice(prefix.length))
      if (
        typeof s?.name === 'string' &&
        (s.quote === undefined || typeof s.quote === 'string') &&
        (s.start === undefined || (Number.isSafeInteger(s.start) && s.start >= 0)) &&
        /^source-[a-f0-9]{64}\.pdf$/.test(s.asset) &&
        Array.isArray(s.pages) &&
        s.pages.length &&
        s.pages.every((p: unknown) => Number.isInteger(p) && Number(p) > 0)
      )
        return s
    } catch {
      /* Unrecognized source metadata. */
    }
  }
  const old = /^pdf:(.+)#p(\d+(?:,\d+)*)$/.exec(ref)
  if (old) return { name: old[1], pages: old[2].split(',').map(Number) }
}
export async function packPdf(file: File, pages: SourcePage[]) {
  const data = new Uint8Array(await file.arrayBuffer())
  const asset = 'source-' + (await sha256(data)) + '.pdf'
  const attachments: Media[] = [
    { filename: asset, mime_type: 'application/pdf', data },
    {
      filename: asset + '.json',
      mime_type: 'application/json',
      data: new TextEncoder().encode(JSON.stringify(pages.map((p) => p.text))),
    },
  ]
  return { name: file.name, asset, attachments }
}
