import { expect, test } from '@playwright/test'

test('the weekly agenda marks the exam and explains real overflow', async ({ page }) => {
  await page.goto('/#exam')
  await expect(page.locator('.agenda-day')).toHaveCount(7)
  await expect(page.locator('.exam-ribbon')).toHaveCount(0)
  await page.getByRole('button', { name: 'Exam day' }).click()
  const date = page.getByLabel('Exam date')
  await expect(
    page
      .locator('.agenda-day')
      .filter({ has: page.locator('.exam-ribbon') })
      .locator('time'),
  ).toHaveAttribute('datetime', await date.inputValue())
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  const today = await page.locator('time[aria-current="date"]').getAttribute('datetime')
  await date.fill(today!)
  await page.getByLabel('Minutes per day').fill('1')
  await expect(page.locator('.agenda-day')).toHaveCount(1)
  await expect(page.locator('.agenda-ink')).toContainText('over capacity')
  await expect(page.locator('.exam-ribbon')).toHaveText('Exam day')
  await page.getByLabel('Minutes per day').fill('120')
  await expect(page.locator('.agenda-ink')).toHaveCount(0)
})

test('catalogue dividers restore the deck, query and order offline and support renaming', async ({
  page,
  context,
}) => {
  await page.goto('/#browser')
  await page.getByLabel('Catalogue deck').selectOption('demo-systems')
  await page.getByRole('button', { name: 'Suspended', exact: true }).click()
  await page.getByLabel('Sort by').selectOption('lapses')
  await page.getByRole('button', { name: 'Save search' }).click()
  await page.getByLabel('Divider name').fill('Systems to revisit')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('button', { name: 'All cards', exact: true }).click()
  await expect(page.getByLabel('Search cards')).toHaveValue('')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((done) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => done(), { once: true }),
      )
  })
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Systems to revisit' }).click()
  await expect(page.getByLabel('Search cards')).toHaveValue('is:suspended')
  await expect(page.getByLabel('Catalogue deck')).toHaveValue('demo-systems')
  await expect(page.getByLabel('Sort by')).toHaveValue('lapses')
  await page.getByRole('button', { name: 'Edit divider' }).click()
  await page.getByLabel('Divider name').fill('Suspended systems')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Suspended systems' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: 'Edit divider' }).click()
  await page.getByRole('button', { name: 'Delete divider' }).click()
  await expect(page.getByRole('button', { name: 'Suspended systems' })).toHaveCount(0)
})

test('a completed block returns to the exact card, then offers free practice once graded', async ({
  page,
}) => {
  await page.goto('/#room')
  await page.getByLabel('Reading notebook').fill('Chapter five\nReview the graph.')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByLabel('Deck', { exact: true }).selectOption('demo-systems')
  await page.getByRole('button', { name: 'Open flashcards' }).click()
  const question = page.locator('.df-study-card .df-question')
  await expect(question).not.toBeEmpty()
  const original = await question.innerText()
  await page.getByRole('button', { name: 'Finish block' }).click()
  await page.getByRole('button', { name: 'Exit', exact: true }).click()
  const slip = page.locator('.reading-slip')
  await expect(slip).toContainText('System Design')
  await expect(slip.locator('blockquote')).toHaveText('Review the graph.')
  await page.getByLabel('Reading notebook').fill('Another chapter.')
  await page.reload()
  await slip.getByRole('button', { name: 'Resume this card' }).click()
  await expect(question).toHaveText(original, { useInnerText: true })
  await page.getByRole('button', { name: 'Show answer' }).click()
  await page.locator('.df-ratings button').last().click()
  await expect(question).not.toHaveText(original, { useInnerText: true })
  await page.getByRole('button', { name: 'Exit', exact: true }).click()
  await expect(slip.locator('blockquote')).toHaveText('Review the graph.')
  await slip.getByRole('button', { name: 'Resume this card' }).click()
  await expect(page).toHaveURL(/#practice\/.+\/room$/)
  await expect(question).toHaveText(original, { useInnerText: true })
  await page.getByRole('button', { name: 'Show answer' }).click()
  await page.locator('.df-ratings button').last().click()
  await page.getByRole('button', { name: 'Continue with deck' }).click()
  await expect(page).toHaveURL(/#study\/demo-systems\/room$/)
})

test('a timer expiring outside the room leaves a dated note and a break preserves it', async ({ page }) => {
  await page.clock.install()
  await page.goto('/#room')
  await page.getByLabel('Reading notebook').fill('Read the last chapter.')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.evaluate(() => {
    location.hash = 'exam'
  })
  await expect(page.locator('.agenda-day').first()).toBeVisible()
  await page.clock.fastForward(25 * 60000 + 1000)
  await page.evaluate(() => {
    location.hash = 'room'
  })
  const slip = page.locator('.reading-slip')
  await expect(slip.locator('blockquote')).toHaveText('Read the last chapter.')
  const stamp = await slip.locator('time').getAttribute('datetime')
  await page.getByRole('button', { name: 'Break · 5 min' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.clock.fastForward(5 * 60000 + 1000)
  await expect(page.getByRole('timer')).toHaveText('00:00')
  await expect(slip.locator('time')).toHaveAttribute('datetime', stamp!)
  await slip.getByRole('button', { name: 'Return to notebook' }).click()
  await expect(page.getByLabel('Reading notebook')).toBeFocused()
})

test('the paper stack previews real cards and opens a single-card practice', async ({ page }) => {
  await page.goto('/')
  const stack = page.locator('.daily-stack')
  await expect(stack.locator('.stack-question')).not.toBeEmpty()
  const original = await stack.locator('.stack-question').innerText()
  await stack.getByRole('button', { name: 'Preview next card' }).click()
  await expect(stack.locator('.stack-question')).not.toHaveText(original)
  await stack.getByRole('button', { name: 'Practice this card' }).click()
  await expect(page.locator('.df-study-card .df-question')).not.toBeEmpty()
  await expect(page.locator('.df-mini-progress')).toContainText('0 / 1')
})

test('practice a selection in the browser or open free practice directly from a deck', async ({ page }) => {
  await page.goto('/#browser')
  await page.getByLabel('Catalogue deck').selectOption('demo-systems')
  await expect(page.locator('.df-browser-list')).toHaveAttribute('aria-busy', 'false')
  await page.locator('.df-select-card').nth(0).check()
  await page.locator('.df-select-card').nth(1).check()
  await page.getByRole('button', { name: 'Practice selection' }).click()
  await expect(page.locator('.df-mini-progress')).toContainText('0 / 2')
  await page.getByRole('button', { name: 'Show answer' }).click()
  await page.locator('.df-ratings button').last().click()
  await expect(page.locator('.df-mini-progress')).toContainText('1 / 2')
  await page.getByRole('button', { name: 'Exit', exact: true }).click()
  await expect(page).toHaveURL(/#browser$/)
  await page.goto('/#deck/demo-systems')
  await page.getByRole('button', { name: 'Free practice' }).click()
  await expect(page).toHaveURL(/#cram\/demo-systems$/)
  await expect(page.locator('.df-study-card .df-question')).not.toBeEmpty()
})

test('the fir grows with the clock, holds on pause and contributes once at maturity', async ({ page }) => {
  await page.clock.install()
  await page.goto('/#room')
  const grove = page.locator('.reading-grove')
  await expect(grove).toContainText('0 trees grown')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.clock.fastForward(10 * 60000)
  await expect(grove).toContainText('40%')
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.clock.fastForward(60000)
  await expect(grove).toContainText('40%')
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await page.clock.fastForward(16 * 60000)
  await expect(grove).toContainText('1 tree grown')
  await page.reload()
  await expect(grove).toContainText('1 tree grown')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByRole('button', { name: 'Finish block' }).click()
  await page.reload()
  await expect(grove).toContainText('1 tree grown')
})

test('the study ledger shows recorded activity by period and deck', async ({ page }) => {
  await page.goto('/#study/demo-systems')
  await page.getByRole('button', { name: 'Show answer' }).click()
  await page.locator('.df-ratings button').last().click()
  await expect(page.locator('.df-mini-progress')).toContainText('1 /')
  await page.goto('/#stats')
  const ledger = page.getByRole('region', { name: 'Study ledger' })
  await expect(ledger.locator('.ledger-count')).toHaveText('1 review')
  await ledger.getByRole('button', { name: '30 days' }).click()
  const day = ledger.getByRole('slider', { name: 'Explore days' })
  await expect(day).toHaveAttribute('max', '29')
  await day.focus()
  await day.press('Home')
  await expect(ledger.locator('output')).toContainText('0 reviews')
  await page.getByLabel('Filter by deck').selectOption('demo-math')
  await expect(ledger.locator('.ledger-count')).toHaveText('0 reviews')
})

test('provider connection checks only on request, remembers a tab and forgets the key', async ({ page }) => {
  await page.goto('/#generate')
  await page.getByRole('combobox', { name: 'Provider', exact: true }).selectOption('OpenAI')
  const key = page.getByLabel('API key (this tab)')
  await page.evaluate(() => {
    const original = window.fetch
    window.fetch = async (input, init) => {
      if (String(input).startsWith('https://api.openai.com/')) {
        if (
          String(input) !== 'https://api.openai.com/v1/models' ||
          init?.body ||
          new Headers(init?.headers).get('Authorization') !== 'Bearer demo-test-only'
        )
          return new Response('', { status: 401 })
        return Response.json({ data: [{ id: 'sample-chat' }] })
      }
      return original(input, init)
    }
  })
  await key.fill('demo-test-only')
  await page.getByRole('button', { name: 'Find models' }).click()
  await expect(page.getByRole('status')).toContainText('Connection verified')
  await expect(page.locator('#ai-models option[value="sample-chat"]')).toHaveAttribute('value', 'sample-chat')
  await page.getByLabel('Model name').selectOption('sample-chat')
  await page.reload()
  await expect(page.getByLabel('Model name')).toHaveValue('sample-chat')
  await expect(key).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Forget key' }).click()
  await expect(key).toHaveValue('')
  await page.reload()
  await expect(key).toHaveValue('')
})
