import { readLimitedText } from './readLimitedText'
import type { Provider } from './keyVault'

const directories: Record<Provider, string> = {
  OpenAI: 'https://api.openai.com/v1/models',
  Anthropic: 'https://api.anthropic.com/v1/models',
  Gemini: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
  OpenRouter: 'https://openrouter.ai/api/v1/models',
  Ollama: 'http://localhost:11434/api/tags',
}

export async function listModels(provider: Provider, key: string, signal: AbortSignal): Promise<string[]> {
  const headers: Record<string, string> = {}
  if (provider === 'Anthropic') {
    headers['x-api-key'] = key
    headers['anthropic-version'] = '2023-06-01'
    headers['anthropic-dangerous-direct-browser-access'] = 'true'
  } else if (provider === 'Gemini') headers['x-goog-api-key'] = key
  else if (provider !== 'Ollama') headers.Authorization = 'Bearer ' + key
  async function get(url: string) {
    const response = await fetch(url, {
      headers,
      signal,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) throw new Error(String(response.status))
    return JSON.parse(await readLimitedText(response))
  }
  // The OpenRouter catalogue is public. Validate the credential on its own endpoint.
  if (provider === 'OpenRouter') await get('https://openrouter.ai/api/v1/key')
  const json = await get(directories[provider])
  const entries = json.data ?? json.models
  if (!Array.isArray(entries)) throw new Error('format')
  const ids = new Set<string>()
  for (const item of entries) {
    if (!item || (provider === 'Gemini' && !item.supportedGenerationMethods?.includes('generateContent')))
      continue
    const name = item.id ?? item.name
    if (typeof name === 'string') ids.add(provider === 'Gemini' ? name.replace(/^models\//, '') : name)
  }
  return [...ids].sort()
}
