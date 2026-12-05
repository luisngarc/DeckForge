import { expect, test } from '@playwright/test'
import { fileURLToPath } from 'node:url'

test('PDF pages go to the chosen provider and only approved drafts enter the deck', async ({ page }) => {
  await page.goto('/#generate')
  await page.getByRole('button', { name: 'PDF', exact: true }).click()
  await page
    .getByLabel('Choose PDF file')
    .setInputFiles(fileURLToPath(new URL('../fixtures/study-notes.pdf', import.meta.url)))
  await expect(page.getByLabel('Last page')).toHaveValue('2')
  await page.getByLabel('First page').fill('2')
  await page.getByRole('combobox', { name: 'Provider', exact: true }).selectOption('OpenAI')
  await page.getByLabel('Model name').fill('fixture-model')
  await page.getByLabel('API key (this tab)').fill('test-key-local-only')
  const drafts = ['Accepted quasar question', 'Edited quasar question', 'Discarded quasar question'].map(
    (front_md) => ({
      note_type: 'basic',
      front_md,
      back_md: 'From the selected page.',
      extra_md: 'p. 2',
      tags: ['fixture'],
    }),
  )
  // Stub the browser fetch boundary. On WebKit a service worker can consume a
  // request before Playwright's page route gets a chance to intercept it.
  await page.evaluate((cards) => {
    const original = window.fetch
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href)
      if (url.origin === location.origin) return original(input, init)
      if (url.href !== 'https://api.openai.com/v1/chat/completions')
        throw Error('Unexpected provider request')
      const body = JSON.parse(String(init?.body))
      document.documentElement.dataset.fixtureSource = body.messages[1].content
      return Response.json({ choices: [{ message: { content: JSON.stringify({ cards }) } }] })
    }
  }, drafts)
  await page.getByRole('button', { name: 'Generate drafts' }).click()
  await expect(page.getByRole('heading', { name: 'Review inbox' })).toBeVisible()
  const source = await page.locator('html').getAttribute('data-fixture-source')
  expect(source).toContain('Retrieval practice')
  expect(source).not.toContain('Contents only')
  await page.keyboard.press('a')
  await page.keyboard.press('e')
  await page.getByRole('textbox', { name: 'Front', exact: true }).fill('Revised quasar definition?')
  await page.getByRole('button', { name: 'Apply edits' }).click()
  await page.keyboard.press('a')
  await page.keyboard.press('d')
  await page.getByRole('button', { name: /Save approved cards/ }).click()
  await expect(page.getByRole('status')).toContainText('Cards saved')
  await page.goto('/#browser')
  await page.getByLabel('Search cards').fill('#fixture')
  await expect(page.locator('.df-browser-row')).toHaveCount(2)
  await expect(page.locator('.df-browser-list')).toContainText('Revised quasar definition?')
  await expect(page.locator('.df-browser-list')).not.toContainText('Discarded quasar')
})
test('example inbox works without a key or provider request', async ({ page }) => {
  const external: string[] = []
  page.on('request', (req) => {
    if (/api\.openai|anthropic|generativelanguage|11434|openrouter/.test(req.url())) external.push(req.url())
  })
  await page.goto('/#generate')
  await page.getByRole('button', { name: /Try example notes/ }).click()
  await expect(page.getByRole('heading', { name: 'Review inbox' })).toBeVisible()
  await expect(page.locator('.df-inbox-meta')).toContainText('3 remaining')
  await page.keyboard.press('a')
  await page.keyboard.press('d')
  await page.keyboard.press('d')
  await page.getByRole('button', { name: /Save approved cards/ }).click()
  await expect(page.getByRole('status')).toContainText('Cards saved')
  expect(external).toEqual([])
})
