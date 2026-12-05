// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { cleanAnkiField, prepareAnkiContent } from '../../src/engine/ankiContent'
import { renderCard } from '../../src/engine/cardRenderer'
describe('imported note content', () => {
  it('keeps safe emphasis and local attachments while removing external embeds and inert script tags', async () => {
    const html =
      '<b>Sample</b><br><img src="diagram.png" alt="chart" onerror=""><iframe></iframe><script type="application/json">{}</script><img src="https://example.invalid/unused"><style>.demo{}</style>[sound:local.ogg]'
    const field = cleanAnkiField(html, new Set(['diagram.png', 'local.ogg']))
    expect(field.changed).toBe(true)
    expect(field.markdown).toContain('**Sample**')
    expect(field.markdown).toContain('![chart](media://diagram.png)')
    expect(field.markdown).toContain('![Audio](media://local.ogg)')
    expect(field.markdown).not.toMatch(/script|iframe|onerror|example\.invalid|<style>/)
    const shown = await renderCard(field.markdown, { media: async (n) => 'blob:https://local.test/' + n })
    expect(shown).toContain('<strong>Sample</strong>')
    expect(shown).toContain('<audio')
  })
  it('counts unique cloze ordinals and skips empty sanitized prompts', async () => {
    const raw = {
      format: 'anki2',
      decks: [],
      media: [],
      schedules: [],
      skipped: 0,
      notes: [
        {
          id: 'one',
          deck_id: 'd',
          type: 'cloze' as const,
          fields: ['{{c1::a}} {{c2::b}} {{c1::c}}'],
          tags: [],
          source_ref: 'anki:1',
        },
        {
          id: 'empty',
          deck_id: 'd',
          type: 'basic' as const,
          fields: ['<iframe></iframe>'],
          tags: [],
          source_ref: 'anki:2',
        },
      ],
    }
    const result = await prepareAnkiContent(raw)
    expect(result.notes).toHaveLength(1)
    expect(result.cardCount).toBe(2)
    expect(result.skipped).toBe(1)
  })
})
