import { chromium } from 'playwright'
import { resolve } from 'node:path'

const [file, origin = 'http://localhost:43179'] = process.argv.slice(2)
if (!file || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname)) {
  throw Error('Pass the synthetic benchmark SQLite file and a local DeckForge preview URL.')
}
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(120000)
  await page.goto(origin + '/#vault')
  await page.getByLabel('Vault file').setInputFiles(resolve(file))
  await page.getByRole('button', { name: 'Replace library' }).click()
  await page.getByText('Library restored.', { exact: true }).waitFor()
  await page.goto(origin + '/#today')
  await page.addInitScript(() => {
    window.deckforgeDeskReady = new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        if (document.querySelector('.deck-tile')) {
          observer.disconnect()
          resolve(performance.now())
        }
      })
      observer.observe(document, { subtree: true, childList: true })
    })
  })
  await page.reload()
  const reopenMs = await page.evaluate(() => window.deckforgeDeskReady)
  const openStats = page.getByRole('button', { name: 'View statistics' })
  await openStats.evaluate((button) => {
    window.deckforgeStatsReady = new Promise((resolve) => {
      button.addEventListener(
        'click',
        () => {
          const start = performance.now()
          const observer = new MutationObserver(() => {
            if (document.querySelector('.year-chart rect')) {
              observer.disconnect()
              resolve(performance.now() - start)
            }
          })
          observer.observe(document, { subtree: true, childList: true })
        },
        { once: true, capture: true },
      )
    })
  })
  await openStats.click()
  const statsViewMs = await page.evaluate(() => window.deckforgeStatsReady)
  await page.goto(origin + '/#study/stress')
  const reveal = page.getByRole('button', { name: 'Show answer' })
  const flips = [],
    advances = []
  async function measure(key, action) {
    await page.evaluate((action) => {
      // Start on delivery of a real keyboard event. Stop at the visible React DOM commit.
      window.deckforgeSample = new Promise((resolve, reject) => {
        const previous = document.querySelector('.df-question')?.textContent
        window.addEventListener(
          'keydown',
          () => {
            const start = performance.now()
            const observer = new MutationObserver(() => {
              const changed =
                action === 'flip'
                  ? document.querySelector('.df-ratings') !== null
                  : document.querySelector('.df-question')?.textContent
              if (changed && (action === 'flip' || changed !== previous)) {
                observer.disconnect()
                clearTimeout(timer)
                resolve(performance.now() - start)
              }
            })
            const timer = setTimeout(() => {
              observer.disconnect()
              reject(Error('No visible transition'))
            }, 10000)
            observer.observe(document.querySelector('.df-stage-main'), {
              subtree: true,
              childList: true,
              characterData: true,
            })
          },
          { once: true, capture: true },
        )
      })
    }, action)
    await page.keyboard.press(key)
    return page.evaluate(() => window.deckforgeSample)
  }
  for (let i = 0; i < 25; i++) {
    await reveal.waitFor()
    await page.waitForFunction(() => !document.querySelector('.df-reveal')?.disabled)
    const flip = await measure('Space', 'flip')
    await page.locator('.grade-3:not([disabled])').waitFor()
    const advance = await measure('3', 'advance')
    await page.getByRole('button', { name: /Undo/ }).waitFor()
    if (i >= 5) {
      flips.push(flip)
      advances.push(advance)
    }
  }
  function summary(values) {
    const sorted = values.toSorted((a, b) => a - b)
    return { p50: sorted[9], p95: sorted[18] }
  }
  const flipMs = summary(flips),
    advanceMs = summary(advances)
  console.log(JSON.stringify({ samples: flips.length, reopenMs, statsViewMs, flipMs, advanceMs }))
  if (reopenMs >= 1500 || statsViewMs >= 80 || flipMs.p50 >= 16 || advanceMs.p50 >= 16) process.exitCode = 1
} finally {
  await browser.close()
}
