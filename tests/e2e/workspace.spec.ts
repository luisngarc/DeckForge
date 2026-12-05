import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'

test('vault exports omit session credentials and can be reopened', async ({ page }) => {
  await page.goto('/#vault')
  await page.evaluate(() =>
    sessionStorage.setItem('deckforge:byok:OpenAI', 'synthetic-private-session-marker'),
  )
  for (const format of ['zip', 'csv', 'json', 'sqlite']) {
    await page.getByRole('combobox', { name: 'Format', exact: true }).selectOption(format)
    const result = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const download = await result
    const bytes = await readFile((await download.path())!)
    expect(bytes.includes('synthetic-private-session-marker')).toBe(false)
    if (format === 'zip') {
      const files = unzipSync(bytes)
      const docs = Object.entries(files).filter(([name]) => name.endsWith('.md'))
      expect(docs).toHaveLength(3)
      for (const [, data] of docs) {
        expect(strFromU8(data)).toContain('<!-- card:id=')
        expect(strFromU8(data)).not.toContain('synthetic-private-session-marker')
      }
    }
    await page
      .getByLabel('Vault file')
      .setInputFiles({ name: 'backup.' + format, mimeType: 'application/octet-stream', buffer: bytes })
    if (format === 'zip') await expect(page.getByRole('status')).toContainText('Import complete')
    else {
      await page.getByRole('button', { name: 'Replace library' }).click()
      await expect(page.getByRole('status')).toContainText('Library restored')
    }
  }
  await page.goto('/#today')
  await expect(page.locator('.deck-tile')).toHaveCount(3)
})

test('nested deck settings, language and theme survive reload', async ({ page, isMobile }) => {
  await page.goto('/')
  await page.locator('.library-section').getByRole('button', { name: 'New deck' }).click()
  const form = page.getByRole('dialog', { name: 'New deck' })
  await form.getByLabel('Deck name').fill('Consensus')
  await form.getByLabel('Parent deck').selectOption({ label: 'System Design' })
  await form.getByLabel('Target retention (%)').fill('93')
  await form.getByRole('button', { name: 'Save deck' }).click()
  await expect(page.getByRole('heading', { name: 'Consensus' })).toBeVisible()
  await page.getByRole('button', { name: 'Edit deck' }).click()
  await expect(page.getByLabel('Target retention (%)')).toHaveValue('93')
  await page.getByRole('button', { name: 'Cancel' }).click()
  if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('combobox', { name: 'Theme', exact: true }).selectOption('light')
  await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('es')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('html')).toHaveAttribute('lang', 'es')
})
