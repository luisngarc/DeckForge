import { expect, test } from '@playwright/test'

test('a deck opens as a book and its study and editor cards turn on reveal', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.locator('.tile-name').first().click()
  const book = page.locator('.deck-book')
  await expect(book.getByRole('heading', { name: 'System Design' })).toBeVisible()
  await expect(book.locator('.book-turn')).toHaveCSS('animation-name', 'open-deck-cover')
  await book.getByRole('button', { name: 'Study deck' }).click()
  const card = page.locator('.df-study-card')
  await expect(card).toHaveAttribute('data-face', 'front')
  await expect(card.locator('.df-question')).not.toBeEmpty()
  await expect(page.locator('.study-card-slot > .book-turn')).toHaveCount(0)
  await expect(card.locator('.df-answer')).toHaveCount(0)
  // Collect the physical turns, including ones that finish before a slow browser can poll the DOM.
  await card.evaluate((el) => {
    const animate = el.animate.bind(el)
    el.animate = (frames, options) => {
      const animation = animate(frames, options)
      const transforms = (animation.effect as KeyframeEffect).getKeyframes().map((f) => String(f.transform))
      el.dataset.turns = (el.dataset.turns ?? '') + transforms.join(' ')
      return animation
    }
  })
  await page.locator('.df-reveal').click()
  await expect(card).toHaveAttribute('data-face', 'back')
  await expect(card).toHaveAttribute('data-turns', /rotateY\(90deg\).*rotateY\(-90deg\)/)
  await expect(card.locator('.df-answer')).not.toBeEmpty()
  await page.keyboard.press('e')
  const editor = page.getByRole('dialog', { name: 'Edit card' })
  const proof = editor.locator('.df-preview-card')
  await expect(proof.locator('.df-question')).not.toBeEmpty()
  await editor.getByRole('button', { name: 'Show answer' }).click()
  await expect(proof).toHaveAttribute('data-face', 'back')
  await editor.getByRole('button', { name: 'Hide answer' }).click()
  await expect(proof).toHaveAttribute('data-face', 'front')
  await expect(proof.locator('.df-answer')).toHaveCount(0)
})

test('reduced motion opens the same book and reveals immediately by keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#deck/demo-math')
  const book = page.locator('.deck-book')
  await expect(book.locator('.book-turn')).toHaveCSS('display', 'none')
  await book.getByRole('button', { name: 'Study deck' }).click()
  const card = page.locator('.df-study-card')
  await expect(card.locator('.df-faces')).toBeVisible()
  await page.keyboard.press('Space')
  await expect(card).toHaveAttribute('data-face', 'back')
  expect(await card.evaluate((el) => el.getAnimations().length)).toBe(0)
  await page.keyboard.press('3')
  await expect(card).toHaveAttribute('data-face', 'front')
})
