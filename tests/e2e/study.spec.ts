import { expect, test } from '@playwright/test'

test('keyboard study, atomic undo, and persisted reviews', async ({ page }) => {
  await page.goto('/#study/demo-systems')
  const question = page.locator('.df-study-card .df-question')
  await expect(question).not.toBeEmpty()
  const front = await question.innerText()
  await page.keyboard.press('Space')
  const ratings = page.locator('.df-grade')
  await expect(ratings).toHaveCount(4)
  for (const interval of await ratings.locator('small').allTextContents())
    expect(interval).toMatch(/^\d+(?:\.\d+)?(?:m|h|d|mo|y)$/)
  await page.keyboard.press('3')
  await expect(question).not.toHaveText(front)
  await expect(page.getByRole('button', { name: /Undo/ })).toBeEnabled()
  await page.keyboard.press('z')
  await expect(question).toHaveText(front)
  await expect(page.locator('.df-grade')).toHaveCount(0)
  await page.keyboard.press('Space')
  await page.keyboard.press('4')
  await expect(page.getByRole('button', { name: /Undo/ })).toBeEnabled()
  await page.reload()
  await expect(question).not.toBeEmpty()
  await expect(question).not.toHaveText(front)
})

test('split editor, Cloze keyboard shortcut, KaTeX, FTS and card filters', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New card', exact: true }).click()
  const modal = page.getByRole('dialog', { name: 'New card' })
  const front = modal.getByRole('textbox', { name: 'Front', exact: true })
  await front.fill('Quasars emit light. $x^2$')
  await front.evaluate((input: HTMLTextAreaElement) => {
    input.focus()
    input.setSelectionRange(0, 7)
  })
  await page.keyboard.press('Meta+Shift+c')
  await expect(front).toHaveValue('{{c1::Quasars}} emit light. $x^2$')
  await expect(modal.locator('.df-preview-card .katex')).toBeVisible()
  await modal.getByLabel('Tags (comma-separated)').fill('astronomy')
  await modal.getByRole('button', { name: 'Save card' }).click()
  await expect(modal).toHaveCount(0)
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: 'Search or run a command' })
  await palette.getByRole('combobox').fill('quasar')
  await expect(palette.getByRole('option', { name: /Quasars/ })).toBeVisible()
  await palette.getByRole('combobox').press('Enter')
  await expect(page.getByRole('textbox', { name: 'Front', exact: true })).toHaveValue(/Quasars/)
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.goto('/#browser')
  await page.getByLabel('Search cards').fill('#astronomy')
  await expect(page.locator('.df-browser-row')).toHaveCount(1)
  await page.getByRole('button', { name: /Suspend card/ }).click()
  await page.getByRole('button', { name: 'Suspended', exact: true }).click()
  await expect(page.locator('.df-browser-row')).toHaveCount(1)
  await page.getByRole('button', { name: /Resume card/ }).click()
  await expect(page.locator('.df-browser-row')).toHaveCount(0)
  await page.goto('/#cram//astronomy')
  await expect(page.locator('.df-study-card .cloze')).toHaveText('[…]')
  await page.keyboard.press('Space')
  await expect(page.locator('.df-study-card .cloze')).toHaveText('Quasars')
  await page.keyboard.press('3')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await page.goto('/#cram//astronomy')
  await page.reload()
  await expect(page.locator('.df-study-card .cloze')).toHaveText('[…]')
})

test('the installed app reloads offline and completes a deck with local resources', async ({
  page,
  context,
  baseURL,
}) => {
  const hosts = new Set<string>()
  context.on('request', (request) => {
    const url = new URL(request.url())
    if (['https:', 'http:'].includes(url.protocol)) hosts.add(url.origin)
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: /Start studying/ })).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }),
      )
  })
  await context.setOffline(true)
  await page.goto('/#study/demo-typescript')
  await page.reload()
  await expect(page.locator('.df-question')).not.toBeEmpty()
  await expect(page.locator('.df-question pre code').first()).toBeVisible()
  const layout = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: innerWidth,
  }))
  expect(layout.content).toBeLessThanOrEqual(layout.viewport)
  const total = Number((await page.locator('.df-mini-progress span').innerText()).split('/')[1])
  for (let i = 0; i < total; i++) {
    await page.getByRole('button', { name: 'Show answer' }).click()
    await page.locator('.grade-4').click()
  }
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  expect([...hosts]).toEqual([new URL(baseURL!).origin])
})
