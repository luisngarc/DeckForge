export type Provider = 'Ollama' | 'OpenAI' | 'Anthropic' | 'Gemini' | 'OpenRouter'
export const providers: Provider[] = ['Ollama', 'OpenAI', 'Anthropic', 'Gemini', 'OpenRouter']

// Session-scoped credentials are never part of a library object or a backup.
export function readKey(provider: Provider) {
  if (provider === 'Ollama') return ''
  return sessionStorage.getItem('deckforge:byok:' + provider) ?? ''
}
export function writeKey(provider: Provider, key: string) {
  if (provider === 'Ollama') return
  const name = 'deckforge:byok:' + provider
  if (key.trim()) sessionStorage.setItem(name, key.trim())
  else sessionStorage.removeItem(name)
}

export function selectedProvider(): Provider {
  const value = sessionStorage.getItem('deckforge-ai-provider') as Provider
  return providers.includes(value) ? value : providers.find((p) => Boolean(readKey(p))) ?? 'OpenAI'
}
export function readModel(provider: Provider) {
  return sessionStorage.getItem('deckforge-ai-model:' + provider) ?? ''
}
