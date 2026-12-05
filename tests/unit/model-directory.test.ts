import { afterEach, expect, it, vi } from 'vitest'
import { listModels } from '../../src/services/ai/modelDirectory'
import type { Provider } from '../../src/services/ai/keyVault'

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['OpenAI', { data: [{ id: 'one' }] }, 'Authorization', 'Bearer test-credential'],
  ['Anthropic', { data: [{ id: 'one' }] }, 'x-api-key', 'test-credential'],
  [
    'Gemini',
    {
      models: [
        { name: 'models/one', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/embed', supportedGenerationMethods: ['embedContent'] },
      ],
    },
    'x-goog-api-key',
    'test-credential',
  ],
  ['OpenRouter', { data: [{ id: 'one' }] }, 'Authorization', 'Bearer test-credential'],
  ['Ollama', { models: [{ name: 'one' }] }, 'Authorization', null],
] as const)(
  'discovers models for %s without sending notes or a credential in the URL',
  async (provider, body, header, value) => {
    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      expect(url).not.toContain('test-credential')
      expect(init.body).toBeUndefined()
      expect(new Headers(init.headers).get(header)).toBe(value)
      calls.push(url)
      return Response.json(url.endsWith('/key') ? { data: {} } : body)
    })
    expect(await listModels(provider as Provider, 'test-credential', new AbortController().signal)).toEqual([
      'one',
    ])
    expect(calls.length).toBe(provider === 'OpenRouter' ? 2 : 1)
  },
)
