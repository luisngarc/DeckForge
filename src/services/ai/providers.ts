import { readLimitedText } from './readLimitedText'
import { z } from 'zod'
import { parseBatch } from './types'
import type { Provider } from './keyVault'

const message = z.object({ content: z.string() })
const openAiResult = z.object({ choices: z.array(z.object({ message })).nonempty() })
const claudeResult = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
})
const geminiResult = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({
          parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })),
        }),
      }),
    )
    .nonempty(),
})
const ollamaResult = z.object({ message })

interface GenerationRequest {
  provider: Provider
  model: string
  key: string
  instructions: string
  source: string
  signal: AbortSignal
}
export async function generateBatch({
  provider,
  model,
  key,
  instructions,
  source,
  signal,
}: GenerationRequest) {
  if (!model.trim() || (provider !== 'Ollama' && !key.trim()))
    throw Error('A model and provider credentials are required.')
  const messages = [
    { role: 'system', content: instructions },
    { role: 'user', content: source },
  ]
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  let body: object
  let url: string
  switch (provider) {
    case 'Ollama':
      url = 'http://localhost:11434/api/chat'
      body = { model, messages, stream: false, format: 'json' }
      break
    case 'Anthropic':
      url = 'https://api.anthropic.com/v1/messages'
      headers['x-api-key'] = key
      headers['anthropic-version'] = '2023-06-01'
      headers['anthropic-dangerous-direct-browser-access'] = 'true'
      body = { model, max_tokens: 8192, system: instructions, messages: [messages[1]] }
      break
    case 'Gemini':
      url =
        'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(model) +
        ':generateContent'
      headers['x-goog-api-key'] = key
      body = {
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: 'user', parts: [{ text: source }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }
      break
    default:
      url =
        provider === 'OpenAI'
          ? 'https://api.openai.com/v1/chat/completions'
          : 'https://openrouter.ai/api/v1/chat/completions'
      headers.Authorization = 'Bearer ' + key
      body = { model, messages, response_format: { type: 'json_object' } }
  }
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
  })
  // Error text from a remote endpoint can contain request data; keep it out of the UI.
  if (!response.ok) throw Error(provider + ' · HTTP ' + response.status)
  const data: unknown = JSON.parse(await readLimitedText(response))
  let content: string
  switch (provider) {
    case 'Ollama':
      content = ollamaResult.parse(data).message.content
      break
    case 'Anthropic':
      content = claudeResult
        .parse(data)
        .content.filter((part) => part.type === 'text')
        .map((part) => part.text)
        .join('')
      break
    case 'Gemini':
      content = geminiResult
        .parse(data)
        .candidates[0].content.parts.filter((part) => !part.thought)
        .map((part) => part.text)
        .join('')
      break
    default:
      content = openAiResult.parse(data).choices[0].message.content
  }
  return parseBatch(content)
}
