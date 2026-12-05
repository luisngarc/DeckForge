import { expect, test } from '@playwright/test'

test('note metadata becomes editable after the stored note arrives', async ({ page }) => {
  await page.goto('/#study/demo-systems')
  await expect(page.locator('.df-study-card .df-question')).not.toBeEmpty()
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage
    const ready = new Promise<void>((resolve) => {
      window.addEventListener('release-note-read', () => resolve(), { once: true })
    })
    Worker.prototype.postMessage = function (message, options?: Transferable[] | StructuredSerializeOptions) {
      const deliver = () => send.call(this, message, Array.isArray(options) ? { transfer: options } : options)
      if (message.method !== 'note') return deliver()
      Worker.prototype.postMessage = send
      void ready.then(deliver)
    }
  })
  await page.keyboard.press('e')
  const editor = page.getByRole('dialog', { name: 'Edit card' })
  const tags = editor.getByLabel('Tags (comma-separated)')
  await expect(tags).toBeDisabled()
  await expect(editor.getByRole('combobox', { name: 'Deck', exact: true })).toBeDisabled()
  await expect(editor.getByRole('combobox', { name: 'Note type', exact: true })).toBeDisabled()
  await page.evaluate(() => window.dispatchEvent(new Event('release-note-read')))
  await tags.fill('stored-label')
  await editor.getByRole('button', { name: 'Save card', exact: true }).click()
  await expect(editor).toHaveCount(0)
  await page.goto('/#cram//stored-label')
  await expect(page.locator('.df-study-card .df-question')).not.toBeEmpty()
})

test('the paper follows the editor, the real card and a reloaded session', async ({ page }) => {
  await page.goto('/#study/demo-systems')
  await page.locator('.df-study-card .df-question').waitFor()
  await page.keyboard.press('e')
  const editor = page.getByRole('dialog', { name: 'Edit card' })
  await editor.getByRole('radio', { name: 'Sage' }).check()
  const stockColor = await editor.locator('.df-preview-card').evaluate((node) => getComputedStyle(node).backgroundColor)
  await page.keyboard.press('Escape')
  const study = page.locator('.df-study-card')
  await expect(study).toHaveCSS('background-color', stockColor)
  await page.reload()
  await expect(study).toHaveCSS('background-color', stockColor)
  await page.getByRole('button', { name: 'More options' }).click()
  await expect(page.getByRole('radio', { name: 'Sage' })).toBeChecked()
  await page.getByRole('radio', { name: 'Midnight' }).check()
  await expect(study).not.toHaveCSS('background-color', stockColor)
})

test('the folded corner lets go, turns by dragging and also works from the keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#study/demo-systems')
  const card = page.locator('.df-study-card')
  const corner = card.getByRole('button', { name: 'Turn from the corner' })
  await corner.waitFor()
  await corner.hover()
  const box = (await corner.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 20, y, { steps: 4 })
  await expect.poll(() => card.evaluate((node) => (node as HTMLElement).style.transform)).toContain('rotateY')
  await page.mouse.up()
  await expect(card).toHaveAttribute('data-face', 'front')
  await expect.poll(() => card.evaluate((node) => node.getAnimations().some((a) => a.playState === 'running'))).toBe(false)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 80, y, { steps: 8 })
  await page.mouse.up()
  await expect(card).toHaveAttribute('data-face', 'back')
  await page.keyboard.press('e')
  const preview = page.locator('.df-preview-card')
  const proofCorner = preview.getByRole('button', { name: 'Turn from the corner' })
  await proofCorner.focus()
  await proofCorner.press('Enter')
  await expect(preview).toHaveAttribute('data-face', 'back')
  await proofCorner.press('Space')
  await expect(preview).toHaveAttribute('data-face', 'front')
})

test('the editor opens at a central seam and the preview is its right-hand leaf', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#study/demo-systems')
  await page.locator('.df-study-card .df-question').waitFor()
  await page.keyboard.press('e')
  const book = page.getByRole('dialog', { name: 'Edit card' })
  await expect(book.locator('.editor-front-board')).toHaveCSS('animation-name', 'unfold-notebook')
  const left = await book.locator('.df-editor-fields').boundingBox()
  const right = await book.locator('.df-editor-preview').boundingBox()
  const seam = await book.locator('.editor-sewing').boundingBox()
  expect(Math.abs(right!.x - (left!.x + left!.width))).toBeLessThan(2)
  expect(Math.abs(right!.x - (seam!.x + seam!.width / 2))).toBeLessThan(2)
  if (isMobile) {
    const back = book.getByLabel('Back', { exact: true })
    await back.focus()
    await book.locator('.editor-preview-jump').click()
    await expect(book.locator('.df-preview-card')).toBeInViewport({ ratio: 0.9 })
    await book.locator('.editor-write-jump').click()
    await expect(back).toBeFocused()
    await expect(back).toBeInViewport()
  } else {
    await expect(book.locator('.df-preview-card')).toBeInViewport()
  }
})

test('grading turns the outgoing page, undo turns back and reduced motion skips both', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#study/demo-systems')
  const question = page.locator('.df-study-card .df-question')
  await expect(question).not.toBeEmpty()
  const first = await question.innerText()
  await page.locator('.df-stage-main').evaluate((stage) => {
    const entries: string[] = []
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof HTMLElement) || !node.matches('.turn-window')) continue
          const leaf = node.querySelector('.turn-leaf')
          if (leaf && node.inert) entries.push(getComputedStyle(leaf).animationName)
        }
      }
      stage.dataset.turns = entries.join(',')
    }).observe(stage, { childList: true, subtree: true })
  })
  await page.locator('.df-reveal').click()
  await expect(page.locator('.df-study-card')).toHaveAttribute('data-face', 'back')
  await page.locator('.df-grade').nth(2).click()
  await expect(question).not.toHaveText(first)
  const stage = page.locator('.df-stage-main')
  await expect(stage).toHaveAttribute('data-turns', 'advance-leaf')
  await expect(page.locator('.df-study-bar button[title^="Undo"]')).toBeEnabled()
  await page.keyboard.press('z')
  await expect(question).toHaveText(first)
  await expect(stage).toHaveAttribute('data-turns', 'advance-leaf,retrace-leaf')
  await expect(page.locator('.turn-window')).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('.df-reveal').click()
  await page.keyboard.press('3')
  await expect(question).not.toHaveText(first)
  await expect(stage).toHaveAttribute('data-turns', 'advance-leaf,retrace-leaf')
})
