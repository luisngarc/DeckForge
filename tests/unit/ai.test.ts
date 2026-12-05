import { afterEach, describe, expect, it, vi } from 'vitest'
import { chunkPages, planBatches, estimateTokens, readPageText } from '../../src/services/pdfExtractor'
import type { TextContent, TextItem } from 'pdfjs-dist/types/src/display/api'
import { generateBatch } from '../../src/services/ai/providers'
import { providers } from '../../src/services/ai/keyVault'
import { nearlyIdentical, parseBatch, tokens } from '../../src/services/ai/types'

const source = { pageNumber: 4, text: 'Alpha beta.\n\nGamma delta epsilon zeta.', charCount: 37 }
const valid = { note_type: 'basic', front_md: 'Why use spacing?', back_md: 'It distributes sessions.' }
const json = JSON.stringify({ cards: [valid] })
describe('PDF source selection', () => {
  it('cancels the PDF text stream before delivering a chunk beyond the remaining budget', async () => {
    const cancel = vi.fn()
    const stream = new ReadableStream<TextContent>({
      start(controller) {
        for (const str of ['a', 'b']) {
          const item: TextItem = { str, dir: 'ltr', transform: [], width: 1, height: 1, fontName: '', hasEOL: false }
          controller.enqueue({ items: [item], lang: null, styles: {} })
        }
      },
      cancel,
    })
    const consume = vi.fn()
    await expect(readPageText(stream, consume, 3)).rejects.toThrow('text extraction limit')
    expect(consume).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(stream.locked).toBe(false)
  })
  it('chunks on page and paragraph boundaries, preserving page labels and words', () => {
    const chunks = chunkPages([source, { ...source, pageNumber: 5, text: 'Eta.' }], 3)
    expect(chunks.map((chunk) => chunk.pages)).toEqual([[4], [4], [4, 5]])
    expect(chunks.map((chunk) => chunk.text)).toEqual([
      '[p. 4]\n\nAlpha beta.',
      '[p. 4]\n\nGamma delta epsilon',
      '[p. 4]\n\nzeta.\n\n[p. 5]\n\nEta.',
    ])
    expect(estimateTokens('four!')).toBe(2)
  })
  it('skips blank pages and preserves Markdown code indentation within a paragraph', () => {
    expect(chunkPages([{ ...source, text: '  \n' }])).toEqual([])
    expect(chunkPages([{ ...source, text: 'Code:\n```ts\n  const a = 1\n```' }])[0].text).toContain(
      '  const a = 1',
    )
  })
})
describe('AI batch and review validation', () => {
  it('accepts JSON and JSON fenced in Markdown', () => {
    expect(parseBatch(json)[0].tags).toEqual([])
    expect(parseBatch('```json\n' + json + '\n```')).toEqual(parseBatch(json))
  })
  it('rejects invalid JSON, empty answers and cloze cards without a deletion', () => {
    expect(() => parseBatch('Sorry!')).toThrow()
    expect(() => parseBatch(JSON.stringify({ cards: [{ ...valid, back_md: '' }] }))).toThrow()
    expect(() => parseBatch(JSON.stringify({ cards: [{ ...valid, note_type: 'cloze' }] }))).toThrow()
  })
  it('flags reordered near-identical fronts but keeps unrelated questions', () => {
    expect(
      nearlyIdentical(tokens('Why does practice help recall?'), tokens('Why does recall practice help?')),
    ).toBe(true)
    expect(nearlyIdentical(tokens('What is entropy?'), tokens('What is Kubernetes?'))).toBe(false)
  })
})
describe('provider adapters', () => {
  afterEach(() => vi.unstubAllGlobals())
  it.each(providers)('sends only the selected source to %s and validates the reply', async (provider) => {
    const body =
      provider === 'Ollama'
        ? { message: { content: json } }
        : provider === 'Anthropic'
          ? { content: [{ type: 'text', text: json }] }
          : provider === 'Gemini'
            ? { candidates: [{ content: { parts: [{ text: json }] } }] }
            : { choices: [{ message: { content: json } }] }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)))
    vi.stubGlobal('fetch', fetchMock)
    const result = await generateBatch({
      provider,
      model: 'fixture-model',
      key: 'test-local-only',
      source: 'page two only',
      instructions: 'Return JSON',
      signal: new AbortController().signal,
    })
    expect(result[0].front_md).toBe(valid.front_md)
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).not.toContain('test-local-only')
    expect(options.body).toContain('page two only')
    expect(options.body).not.toContain('test-local-only')
    expect(JSON.stringify(options.headers).includes('test-local-only')).toBe(provider !== 'Ollama')
    expect(options.redirect).toBe('error')
    expect(options.credentials).toBe('omit')
  })
})

it('keeps the approved card budget across long sources', () => {
  const sections = Array.from({ length: 7 }, (_, i) => ({ text: String(i), pages: [i + 1] }))
  expect(planBatches(sections, 3).map((b) => [b.chunk.text, b.requested])).toEqual([
    ['0', 1],
    ['3', 1],
    ['6', 1],
  ])
  expect(planBatches(sections.slice(0, 3), 8).map((b) => b.requested)).toEqual([3, 3, 2])
})

it('stops reading a chunked provider response at its byte limit', async () => {
  const { readLimitedText } = await import('../../src/services/ai/readLimitedText')
  const cancel = vi.fn()
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('first'))
      controller.enqueue(new TextEncoder().encode('second'))
    },
    cancel,
  }))
  await expect(readLimitedText(response, 8)).rejects.toThrow('response-too-large')
  expect(cancel).toHaveBeenCalledOnce()
})
