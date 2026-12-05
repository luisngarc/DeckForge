import { expect, test } from '@playwright/test'

test('bookmarks link the shelf and the title page and survive reload', async ({ page }) => {
  await page.goto('/')
  const tile = page.locator('.deck-tile').filter({ hasText: 'System Design' })
  await tile.getByRole('button', { name: 'Bookmark deck · System Design' }).click()
  await page.getByRole('button', { name: /Bookmarked 1/ }).click()
  await expect(page.locator('.deck-tile')).toHaveCount(1)
  await tile.locator('.tile-name').click()
  const mark = page.locator('.book-title-leaf').getByRole('button', { name: 'Bookmark deck · System Design' })
  await expect(mark).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(mark).toHaveAttribute('aria-pressed', 'true')
  await mark.click()
  await page.goto('/#today')
  await expect(tile.locator('.deck-bookmark')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.deck-tile')).toHaveCount(3)
})

test('sound and movement preferences persist and control the actual card', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => {
    let starts = 0
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.dataset.audioStarts = String(starts)
    })
    for (const node of [OscillatorNode.prototype, AudioBufferSourceNode.prototype]) {
      const original = node.start
      node.start = function (...args: unknown[]) {
        document.documentElement.dataset.audioStarts = String(++starts)
        return Reflect.apply(original, this, args)
      }
    }
  })
  await page.goto('/#settings')
  const sound = page.getByRole('checkbox', { name: 'Library sounds' })
  await expect(sound).not.toBeChecked()
  await expect(page.locator('html')).toHaveAttribute('data-audio-starts', '0')
  await sound.check()
  await expect.poll(() => page.locator('html').getAttribute('data-audio-starts')).not.toBe('0')
  const volume = page.getByRole('slider', { name: /Volume/ })
  for (let step = 0; step < 5; step++) await volume.press('ArrowRight')
  await page.getByLabel('Animations').selectOption('reduce')
  await page.reload()
  await expect(sound).toBeChecked()
  await expect(page.getByRole('slider', { name: /Volume/ })).toHaveValue('65')
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce')
  await page.getByLabel('Sample sound').selectOption('chime')
  await page.getByRole('button', { name: 'Listen' }).click()
  await expect.poll(() => page.locator('html').getAttribute('data-audio-starts')).not.toBe('0')
  await sound.uncheck()
  const count = await page.locator('html').getAttribute('data-audio-starts')
  await page.evaluate(() => (location.hash = 'deck/demo-systems'))
  await expect(page.locator('.book-turn')).toHaveCSS('display', 'none')
  await page.getByRole('button', { name: 'Study deck' }).click()
  await page.locator('.df-reveal').click()
  await expect(page.locator('.df-study-card')).toHaveAttribute('data-face', 'back')
  expect(await page.locator('.df-study-card').evaluate((el) => el.getAnimations().length)).toBe(0)
  await expect(page.locator('html')).toHaveAttribute('data-audio-starts', count!)
})
