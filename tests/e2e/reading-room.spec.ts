import { test, expect } from '@playwright/test'

test('bookshelf, notebook and focus clock survive navigation and offline use', async ({ page, context }) => {
  await page.goto('/')
  const shelf = page.locator('.deck-grid')
  await expect(shelf).toHaveAttribute('data-layout', 'shelf')
  await page.getByRole('button', { name: 'List view' }).click()
  await page.reload()
  await expect(shelf).toHaveAttribute('data-layout', 'list')
  await page.getByRole('button', { name: 'Bookshelf view' }).click()
  await page.locator('.room-entry').click()
  await page.getByLabel('Reading notebook').fill('Review graph traversal before Friday.')
  await page.getByRole('button', { name: 'Break · 5 min' }).click()
  await expect(page.getByRole('timer')).toHaveText('05:00')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByRole('timer')).toHaveText(/04:/)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  const paused = await page.getByRole('timer').innerText()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((r) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => r(), { once: true }),
      )
  })
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('timer')).toHaveText(paused)
  await expect(page.getByLabel('Reading notebook')).toHaveValue('Review graph traversal before Friday.')
  await page.getByRole('button', { name: 'Rain', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Rain', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByLabel('Deck', { exact: true }).selectOption('demo-systems')
  await page.getByRole('button', { name: 'Open flashcards' }).click()
  await expect(page.locator('.df-study')).toHaveAttribute('data-room', 'true')
  await expect(page.getByRole('timer')).toHaveText(paused)
  await expect(page.getByRole('button', { name: 'Rain', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(page.locator('.df-ratings')).toBeVisible()
  await page.getByRole('button', { name: 'Exit' }).click()
  await expect(page.getByRole('heading', { name: 'Reading room', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Reset timer' }).click()
  await expect(page.getByRole('timer')).toHaveText('05:00')
  await page.getByRole('button', { name: 'Rain', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Rain', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
})
