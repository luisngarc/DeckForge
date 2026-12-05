import { useState } from 'react'
import { readKey, readModel, selectedProvider, writeKey, type Provider } from '../services/ai/keyVault'

export function useAiConnection() {
  const [provider, setProvider] = useState(selectedProvider)
  const [model, setModel] = useState(() => readModel(provider))
  const [apiKey, setApiKey] = useState(() => readKey(provider))

  function onProvider(next: Provider) {
    sessionStorage.setItem('deckforge-ai-provider', next)
    setProvider(next)
    setModel(readModel(next))
    setApiKey(readKey(next))
  }
  function onModel(value: string) {
    sessionStorage.setItem('deckforge-ai-model:' + provider, value)
    setModel(value)
  }
  function onKey(value: string) {
    writeKey(provider, value)
    setApiKey(value)
  }
  return { provider, model, apiKey, onProvider, onModel, onKey }
}

export type AiConnection = ReturnType<typeof useAiConnection>
