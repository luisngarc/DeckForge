import { checkImportSize } from '../engine/importBudget'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'

const textLimit = 8 * 1024 * 1024

/** Cap the text and layout objects before retaining them in the reader or selection layer. */
export async function readPageText(
  stream: ReadableStream<TextContent>,
  consume: (chunk: TextContent) => void,
  remaining = textLimit,
) {
  const reader = stream.getReader()
  let characters = 0
  let items = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return characters
      items += value.items.length
      if (items > 100_000) throw Error('PDF exceeds the page layout limit.')
      for (const item of value.items) {
        if ('str' in item) characters += item.str.length + 1
      }
      if (characters > remaining) throw Error('PDF exceeds the text extraction limit.')
      consume(value)
    }
  } catch (error) {
    await reader.cancel(error).catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
}
export interface SourcePage {
  pageNumber: number
  text: string
  charCount: number
}
export interface SourceChunk {
  text: string
  pages: number[]
}

export async function extractPdf(file: File, signal: AbortSignal): Promise<SourcePage[]> {
  checkImportSize(file.size)
  const { reader } = await import('./pdf-runtime')
  const pdfjs = await reader()
  signal.throwIfAborted()
  const task = pdfjs.getDocument({
    data: await file.arrayBuffer(),
    useSystemFonts: false,
    disableFontFace: true,
    maxImageSize: 16_777_216,
    useWasm: false,
  })
  const cancel = () => {
    void task.destroy().catch(() => {})
  }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    signal.throwIfAborted()
    const pdf = await task.promise
    if (pdf.numPages > 5000) throw Error('PDF exceeds 5,000 pages.')
    let characters = 0
    const pages = []
    for (let number = 1; number <= pdf.numPages; number++) {
      signal.throwIfAborted()
      const page = await pdf.getPage(number)
      const parts: string[] = []
      characters += await readPageText(page.streamTextContent(), (chunk) => {
        signal.throwIfAborted()
        for (const item of chunk.items)
          if ('str' in item) parts.push(item.str + (item.hasEOL ? '\n' : ' '))
      }, textLimit - characters)
      const text = parts.join('').trim()
      pages.push({ pageNumber: number, text, charCount: text.length })
      page.cleanup()
    }
    return pages
  } finally {
    signal.removeEventListener('abort', cancel)
    await task.destroy()
  }
}
export const estimateTokens = (text: string) => Math.ceil(text.length / 4)

export function chunkPages(pages: SourcePage[], maxWords = 3000): SourceChunk[] {
  if (!Number.isInteger(maxWords) || maxWords < 1) throw Error('Chunk size must be a positive integer.')
  const chunks: SourceChunk[] = []
  let paragraphs: string[] = [],
    numbers: number[] = [],
    count = 0
  function finish() {
    if (count) chunks.push({ text: paragraphs.join('\n\n'), pages: numbers })
    paragraphs = []
    numbers = []
    count = 0
  }
  for (const page of pages) {
    for (const paragraph of page.text.split(/\n\s*\n/).filter((part) => part.trim())) {
      const words = paragraph.trim().split(/\s+/)
      // Preserve source paragraphs when they fit; split oversized paragraphs at word boundaries.
      if (count && count + words.length > maxWords) finish()
      for (let index = 0; index < words.length; index += maxWords) {
        const part = words.slice(index, index + maxWords)
        if (!numbers.includes(page.pageNumber)) {
          numbers.push(page.pageNumber)
          if (page.pageNumber) paragraphs.push('[p. ' + page.pageNumber + ']')
        }
        paragraphs.push(words.length <= maxWords ? paragraph.trim() : part.join(' '))
        count += part.length
        if (count >= maxWords) finish()
      }
    }
  }
  finish()
  return chunks
}

/** Distribute a small card budget across the selected material, including both ends. */
export function planBatches(chunks: SourceChunk[], quantity: number) {
  if (!Number.isInteger(quantity) || quantity <= 0 || !chunks.length) return []
  const count = Math.min(chunks.length, quantity)
  return Array.from({ length: count }, (_, i) => ({
    chunk: chunks[count === 1 ? 0 : Math.round((i * (chunks.length - 1)) / (count - 1))],
    requested: Math.floor(quantity / count) + Number(i < quantity % count),
  }))
}
