import { expect, test, type Page } from '@playwright/test'

// Exercise a host that cannot send isolation headers.
test.use({ serviceWorkers: 'block' })
test.beforeEach(async ({ context, baseURL }) => {
  await context.route(new URL('/', baseURL).toString(), async (route) => {
    const response = await route.fetch()
    const headers = { ...response.headers() }
    delete headers['cross-origin-opener-policy']
    delete headers['cross-origin-embedder-policy']
    await route.fulfill({ response, headers })
  })
})
test('two tabs on IndexedDB preserve both edits and reload the same library', async ({
  context,
  page,
  baseURL,
}) => {
  const second = await context.newPage()
  const origin = new URL('/', baseURL).toString()
  await Promise.all([page.goto(origin), second.goto(origin)])
  async function create(tab: Page, name: string) {
    await expect(tab.getByRole('heading', { name: 'Study desk' })).toBeVisible()
    expect(await tab.evaluate(() => crossOriginIsolated)).toBe(false)
    await tab.locator('.library-section').getByRole('button', { name: 'New deck' }).click()
    await tab.getByRole('textbox', { name: 'Deck name', exact: true }).fill(name)
    await tab.getByRole('button', { name: 'Save deck' }).click()
    await expect(tab.getByRole('heading', { name })).toBeVisible()
  }
  await Promise.all([create(page, 'Algebra'), create(second, 'Topology')])
  await page.goto(origin)
  await page.reload()
  const decks = page.locator('.deck-grid')
  await expect(decks.getByRole('button', { name: 'Algebra', exact: true })).toBeVisible()
  await expect(decks.getByRole('button', { name: 'Topology', exact: true })).toBeVisible()
  await expect(page.locator('.local-status')).toContainText('IndexedDB')
  await second.close()
})

test('grades survive reopening from the journal and pagehide checkpoints it', async ({ context, page }) => {
  await page.goto('/#study/demo-systems')
  const question = page.locator('.df-question')
  await expect(question).not.toBeEmpty()
  const front = await question.innerText()
  await page.keyboard.press('Enter')
  await page.keyboard.press('4')
  await expect(page.getByRole('button', { name: /Undo/ })).toBeEnabled()
  const pending = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve, reject) => {
          const open = indexedDB.open('deckforge-storage')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const conn = open.result
            const read = conn.transaction('library').objectStore('library').get('grades')
            read.onsuccess = () => {
              resolve(read.result?.length ?? 0)
              conn.close()
            }
            read.onerror = () => {
              reject(read.error)
              conn.close()
            }
          }
        }),
    )
  expect(await pending()).toBe(1)
  const second = await context.newPage()
  await second.goto('/#study/demo-systems')
  await expect(second.locator('.df-question')).not.toBeEmpty()
  await expect(second.locator('.df-question')).not.toHaveText(front)
  await second.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await expect.poll(pending).toBe(0)
  await second.reload()
  await expect(second.locator('.df-question')).not.toBeEmpty()
  await expect(second.locator('.df-question')).not.toHaveText(front)

  // The other tab only checkpointed the image. Keep the active session's undo history.
  const next = await question.innerText()
  await page.keyboard.press('Enter')
  await page.keyboard.press('4')
  await expect(page.getByRole('button', { name: /Undo/ })).toBeEnabled()
  expect(await pending()).toBe(1)
  await second.reload()
  await expect(second.locator('.df-question')).not.toBeEmpty()
  await expect(second.locator('.df-question')).not.toHaveText(next)
  await page.keyboard.press('z')
  await expect(question).toHaveText(next)
  await expect(page.getByRole('button', { name: /Undo/ })).toBeEnabled()
  await page.keyboard.press('z')
  await expect(question).toHaveText(front)
})
