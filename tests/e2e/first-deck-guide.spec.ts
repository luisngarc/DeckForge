import { expect, test } from '@playwright/test'
import { fileURLToPath } from 'node:url'

test('first visit connects a provider and turns personal notes into a new deck on the study desk', async ({
  page,
}) => {
  await page.goto('/')
  const guide = page.getByRole('region', { name: 'Connect your AI', exact: true })
  const next = guide.getByRole('button', { name: 'Continue to my notes' })
  await expect(next).toBeVisible()
  await expect(next).toBeDisabled()
  await expect(guide.getByRole('link', { name: /Get a key from OpenAI/ })).toHaveAttribute('target', '_blank')
  await guide.getByRole('combobox', { name: 'Provider', exact: true }).selectOption('Gemini')
  await expect(guide.getByRole('link', { name: /Get a key from Gemini/ })).toHaveAttribute(
    'href',
    'https://aistudio.google.com/apikey',
  )
  await guide.getByRole('combobox', { name: 'Provider', exact: true }).selectOption('OpenAI')

  await page.evaluate(() => {
    const original = window.fetch
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href)
      if (url.origin === location.origin) return original(input, init)
      if (
        url.origin !== 'https://api.openai.com' ||
        new Headers(init?.headers).get('Authorization') !== 'Bearer test-setup-only'
      )
        throw Error('Unexpected request')
      if (url.pathname === '/v1/models' && !init?.body)
        return Response.json({ data: [{ id: 'sample-chat' }] })
      if (url.pathname !== '/v1/chat/completions') throw Error('Unexpected provider endpoint')
      const body = JSON.parse(String(init?.body))
      document.documentElement.dataset.guideInput = body.messages[1].content
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                cards: [
                  {
                    note_type: 'basic',
                    front_md: 'When did the exhibition open?',
                    back_md: 'In May.',
                    tags: [],
                  },
                  { note_type: 'basic', front_md: 'What colour is the label?', back_md: 'Green.', tags: [] },
                ],
              }),
            },
          },
        ],
      })
    }
  })
  await guide.getByLabel('API key (this tab)').fill('test-setup-only')
  await guide.getByRole('button', { name: 'Find models' }).click()
  await guide.getByLabel('Model name').selectOption('sample-chat')
  await next.click()
  await expect(guide.getByLabel('New deck name')).toBeVisible()
  const name = 'Exhibition notebook'
  const notes = 'The exhibition opened in May. The labels were printed in green.'
  await guide.getByLabel('New deck name').fill(name)
  await guide.getByLabel('Text or Markdown').fill(notes)
  await guide.getByRole('button', { name: 'Back to connection' }).click()
  await next.click()
  await expect(guide.getByLabel('Text or Markdown')).toHaveValue(notes)
  await expect(page.locator('.deck-tile').filter({ hasText: name })).toHaveCount(0)
  await guide.getByRole('button', { name: 'Generate drafts' }).click()
  await expect(guide.getByRole('heading', { name: 'Choose the cards to keep' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute(
    'data-guide-input',
    new RegExp('exhibition opened in May'),
  )
  await guide.getByRole('button', { name: 'Approve' }).click()
  await guide.getByRole('button', { name: 'Discard' }).click()
  await expect(page.locator('.deck-tile').filter({ hasText: name })).toHaveCount(0)
  await guide.getByRole('button', { name: /Create my deck/ }).click()
  await expect(guide.getByRole('heading', { name: 'Your deck is ready' })).toBeVisible()
  await guide.getByRole('button', { name: 'Open my deck' }).click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
  await expect(page.locator('.df-browser-row')).toHaveCount(1)
  await expect(page.locator('.df-browser-row')).toContainText('When did the exhibition open?')
  await page.goto('/')
  await expect(guide.getByRole('button', { name: 'Open guide' })).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('.deck-tile').filter({ hasText: name })).toHaveCount(1)
})

test('the guide can be dismissed, reopened and used with a local model', async ({ page }) => {
  await page.goto('/')
  const guide = page.getByRole('region', { name: 'Connect your AI', exact: true })
  await guide.getByRole('button', { name: 'Close guide' }).click()
  await page.reload()
  await guide.getByRole('button', { name: 'Open guide' }).click()
  await guide.getByRole('combobox', { name: 'Provider', exact: true }).selectOption('Ollama')
  await expect(guide.getByLabel('API key (this tab)')).toHaveCount(0)
  await guide.getByLabel('Model name').fill('local-study')
  await guide.getByRole('button', { name: 'Continue to my notes' }).click()
  await guide.getByLabel('New deck name').fill('System Design')
  await expect(guide.getByLabel('New deck name')).toHaveAttribute('aria-invalid', 'true')
  await guide.getByLabel('Text or Markdown').fill('Personal study material.')
  await expect(guide.getByRole('button', { name: 'Generate drafts' })).toBeDisabled()
  await guide.getByLabel('New deck name').fill('My offline notes')
  await expect(guide.getByRole('button', { name: 'Generate drafts' })).toBeEnabled()
  await guide.getByRole('button', { name: 'Close guide' }).click()
  await guide.getByRole('button', { name: 'Open guide' }).click()
  await expect(guide.getByLabel('Text or Markdown')).toHaveValue('Personal study material.')
})

test('a PDF can be revised after discarding all drafts and studied as a new deck', async ({ page }) => {
  await page.goto('/')
  const guide = page.getByRole('region', { name: 'Connect your AI', exact: true })
  await guide.getByRole('combobox', { name: 'Provider', exact: true }).selectOption('Ollama')
  await guide.getByLabel('Model name').fill('local-study')
  await guide.getByRole('button', { name: 'Continue to my notes' }).click()
  await guide.getByLabel('New deck name').fill('Reading seminar')
  await guide.getByRole('button', { name: 'PDF', exact: true }).click()
  await guide
    .getByLabel('Choose PDF file')
    .setInputFiles(fileURLToPath(new URL('../fixtures/study-notes.pdf', import.meta.url)))
  await expect(guide.getByLabel('Last page')).toHaveValue('2')
  await guide.getByLabel('First page').fill('2')
  await page.evaluate(() => {
    const original = window.fetch
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href)
      if (url.origin === location.origin) return original(input, init)
      if (url.href !== 'http://localhost:11434/api/chat') throw Error('Unexpected provider request')
      const source = JSON.parse(String(init?.body)).messages[1].content
      if (!source.includes('Retrieval practice') || source.includes('Contents only'))
        throw Error('Wrong PDF pages')
      const cards = [
        {
          note_type: 'basic',
          front_md: 'Which method does the seminar cover?',
          back_md: 'Retrieval practice.',
          tags: [],
        },
      ]
      return Response.json({ message: { content: JSON.stringify({ cards }) } })
    }
  })
  await guide.getByRole('button', { name: 'Generate drafts' }).click()
  await guide.getByRole('button', { name: 'Discard' }).click()
  await expect(guide.getByText('You discarded every card.', { exact: false })).toBeVisible()
  await expect(guide.getByRole('button', { name: /Create my deck/ })).toHaveCount(0)
  await expect(page.locator('.deck-tile').filter({ hasText: 'Reading seminar' })).toHaveCount(0)
  await guide.getByRole('button', { name: 'Back to source' }).click()
  await expect(guide.getByLabel('First page')).toHaveValue('2')
  await guide.getByRole('button', { name: 'Generate drafts' }).click()
  await guide.getByRole('button', { name: 'Approve' }).click()
  await guide.getByRole('button', { name: /Create my deck/ }).click()
  await guide.getByRole('button', { name: 'Start reviewing' }).click()
  await expect(page.getByText('Which method does the seminar cover?', { exact: true }).first()).toBeVisible()
})
