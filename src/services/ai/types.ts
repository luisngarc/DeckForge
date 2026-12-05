import { z } from 'zod'
import { clozeOrdinals } from '../../engine/cloze'

export const GeneratedCardSchema = z
  .object({
    note_type: z.enum(['basic', 'cloze']),
    front_md: z.string().trim().min(5).max(1000),
    back_md: z.string().trim().max(1500).default(''),
    extra_md: z.string().trim().max(400).optional(),
    tags: z.array(z.string().trim().min(1).max(32)).max(5).default([]),
  })
  .strict()
  .refine((card) => (card.note_type === 'basic' ? !!card.back_md : !!clozeOrdinals(card.front_md).length), {
    message: 'A basic card needs an answer and a cloze card needs a numbered deletion.',
  })
export const AiCardBatchSchema = z.object({ cards: z.array(GeneratedCardSchema).min(1).max(40) }).strict()
export type GeneratedCard = z.infer<typeof GeneratedCardSchema>
export function parseBatch(text: string): GeneratedCard[] {
  const match = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i.exec(text.trim())
  return AiCardBatchSchema.parse(JSON.parse(match ? match[1] : text)).cards
}

export function tokens(text: string) {
  return new Set(
    text
      .toLowerCase()
      .normalize('NFKC')
      .match(/[\p{L}\p{N}]+/gu) ?? [],
  )
}
export function nearlyIdentical(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size || Math.min(a.size, b.size) / Math.max(a.size, b.size) < 0.78) return false
  let common = 0
  for (const word of a) if (b.has(word)) common++
  return common / (a.size + b.size - common) >= 0.78
}
