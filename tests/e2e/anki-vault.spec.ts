import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
const fixture = (name: string) => resolve('tests/fixtures/' + name + '.apkg')
test('Anki preview, import, Markdown vault export and portable restore', async ({ page }) => {
  await page.goto('/#anki')
  await page.getByLabel('Anki package').setInputFiles(fixture('sample-anki21'))
  await expect(page.getByRole('heading', { name: 'Card preview' })).toBeVisible()
  await expect(page.locator('.anki-samples li')).toHaveCount(3)
  await expect(page.locator('.anki-samples img')).toHaveAttribute('src', /^blob:/)
  await page.getByLabel(/Keep Anki review intervals/).check()
  await page.getByRole('button', { name: 'Import 5 cards' }).click()
  await expect(page.getByRole('status')).toContainText('Import complete')
  await page.goto('/#vault')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await download
  const path = await file.path()
  expect(path).toBeTruthy()
  const files = unzipSync(new Uint8Array(await readFile(path!)))
  const md = Object.keys(files).find((key) => key.startsWith('decks/anki/') && key.endsWith('.md'))!
  expect(strFromU8(files[md])).toContain('media://diagram.png')
  expect(files['media/diagram.png'].length).toBeGreaterThan(0)
  await page
    .getByLabel('Vault file')
    .setInputFiles({ name: 'roundtrip.zip', mimeType: 'application/zip', buffer: await readFile(path!) })
  await expect(page.getByRole('status')).toContainText('Import complete')
  await page.getByRole('combobox', { name: 'Format', exact: true }).selectOption('json')
  const full = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const json = JSON.parse(await readFile((await (await full).path())!, 'utf8'))
  expect(
    json.cards.filter(
      (card: { note_id: string; state: number }) => card.note_id.startsWith('anki-note:') && card.state === 2,
    ),
  ).toHaveLength(5)
})
test('untrusted Anki fixture loads only local resources', async ({ page, baseURL }) => {
  const external: string[] = []
  page.on('request', (req) => {
    if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== new URL(baseURL!).origin)
      external.push(req.url())
  })
  await page.goto('/#anki')
  await page.getByLabel('Anki package').setInputFiles(fixture('malicious-xss'))
  await expect(page.getByText(/External content or unsupported markup removed/)).toBeVisible()
  await expect(page.locator('.anki-samples script,.anki-samples iframe,.anki-samples [onerror]')).toHaveCount(
    0,
  )
  await page.getByRole('button', { name: 'Import 5 cards' }).click()
  await expect(page.getByRole('status')).toContainText('Import complete')
  expect(external).toEqual([])
})
test('linked Chromium folder reads external edits and keeps stable note IDs', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'File System Access directory picker is available in desktop Chromium.',
  )
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: async () => {
        const root = await navigator.storage.getDirectory()
        return root.getDirectoryHandle('fixture-vault', { create: true })
      },
    })
  })
  await page.goto('/#vault')
  await page.getByRole('button', { name: 'Link local folder' }).click()
  await expect(page.getByRole('status')).toContainText('Folder synced')
  const edited = await page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('fixture-vault')
    const decks = await folder.getDirectoryHandle('decks')
    const names: string[] = []
    for await (const name of (decks as unknown as { keys: () => AsyncIterable<string> }).keys())
      if (name.endsWith('.md')) names.push(name)
    const filename = names.find((name) => name.includes('system')) ?? names[0]
    const file = await decks.getFileHandle(filename)
    const md = await (await file.getFile()).text()
    const match = /<!-- card:id=(\S+) type=basic[^\n]*\n## Q\n/.exec(md)!
    const at = match.index + match[0].length
    const writer = await file.createWritable()
    await writer.write(md.slice(0, at) + 'Externally edited vault prompt. ' + md.slice(at))
    await writer.close()
    return { note: decodeURIComponent(match[1]), filename }
  })
  await page.getByRole('button', { name: 'Sync folder' }).click()
  await expect(page.getByRole('status')).toContainText('1 read')
  await page.getByRole('combobox', { name: 'Format', exact: true }).selectOption('json')
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const data = JSON.parse(await readFile((await (await downloaded).path())!, 'utf8'))
  expect(data.notes.find((n: { id: string }) => n.id === edited.note)?.front_md).toContain(
    'Externally edited vault prompt.',
  )
  const external = await page.evaluate(async (filename) => {
    const dir = await (
      await (await navigator.storage.getDirectory()).getDirectoryHandle('fixture-vault')
    ).getDirectoryHandle('decks')
    const handle = await dir.getFileHandle(filename)
    const md = await (await handle.getFile()).text()
    const stream = await handle.createWritable()
    await stream.write(md.replace('Externally edited vault prompt.', 'Concurrent folder version.'))
    await stream.close()
    return md
  }, edited.filename)
  await page.getByLabel('Vault file').setInputFiles({
    name: 'local.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(external.replace('Externally edited vault prompt.', 'Concurrent library version.')),
  })
  await expect(page.getByRole('status')).toContainText('Import complete')
  await page.getByRole('button', { name: 'Sync folder' }).click()
  await expect(page.getByRole('heading', { name: 'Changes on both sides' })).toBeVisible()
  await page.locator('.vault-conflicts select').selectOption('local')
  await page.getByRole('button', { name: 'Apply selections' }).click()
  await expect(page.getByRole('status')).toContainText('1 written')
  const saved = await page.evaluate(async (filename) => {
    const dir = await (
      await (await navigator.storage.getDirectory()).getDirectoryHandle('fixture-vault')
    ).getDirectoryHandle('decks')
    const handle = await dir.getFileHandle(filename)
    const md = await (await handle.getFile()).text()
    const stream = await handle.createWritable()
    await stream.write(md.replace('Concurrent library version.', 'Startupsync question.'))
    await stream.close()
    return md
  }, edited.filename)
  expect(saved).toContain('Concurrent library version.')
  await page.goto('/#browser')
  await page.reload()
  await page.getByLabel('Search cards').fill('Startupsync')
  await expect(page.locator('.df-browser-row')).toHaveCount(1)
})

test('replacing a linked library detaches the old folder only after a valid backup is accepted', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Desktop Chromium directory handles')
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: async () => {
        const root = await navigator.storage.getDirectory()
        return root.getDirectoryHandle('original-collection', { create: true })
      },
    })
  })
  await page.goto('/#vault')
  await page.getByRole('button', { name: 'Link local folder' }).click()
  await expect(page.getByRole('status')).toContainText('Folder synced')
  const uploaded = page.getByLabel('Vault file')
  await uploaded.setInputFiles({
    name: 'invalid.sqlite',
    mimeType: 'application/vnd.sqlite3',
    buffer: Buffer.from('unsupported database'),
  })
  await page.getByRole('button', { name: 'Replace library' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Sync folder' }).click()
  await expect(page.getByRole('status')).toContainText('0 read, 0 written')
  const replacement = {
    version: 1,
    decks: [
      {
        id: 'separate',
        name: 'Independent collection',
        slug: 'separate',
        description: '',
        parent_id: null,
        desired_retention: 0.9,
        new_cards_per_day: 20,
        max_reviews_per_day: 200,
      },
    ],
    notes: [],
    cards: [],
    review_logs: [],
    media: [],
  }
  await uploaded.setInputFiles({
    name: 'different.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(replacement)),
  })
  await expect(page.getByRole('group', { name: 'Restore backup' })).toContainText('folder will be unlinked')
  await page.getByRole('button', { name: 'Replace library' }).click()
  await expect(page.getByRole('status')).toContainText('Library restored')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Link local folder' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Format', exact: true }).selectOption('json')
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const restored = JSON.parse(await readFile((await (await downloaded).path())!, 'utf8'))
  expect(restored.decks.map((deck: { id: string }) => deck.id)).toEqual(['separate'])
  const oldNames = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory(),
      dir = await (await root.getDirectoryHandle('original-collection')).getDirectoryHandle('decks')
    const names = []
    for await (const name of (dir as unknown as { keys: () => AsyncIterable<string> }).keys())
      names.push(name)
    return { names, linked: localStorage.getItem('deckforge:vault-linked') }
  })
  expect(oldNames.linked).toBe('no')
  expect(oldNames.names).toContain('system-design.md')
  expect(oldNames.names).not.toContain('separate.md')
})

test('renaming a linked deck moves its Markdown file and the next sync is idle', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Desktop Chromium directory handles')
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: async () => {
        const root = await navigator.storage.getDirectory()
        return root.getDirectoryHandle('rename-collection', { create: true })
      },
    })
  })
  await page.goto('/#vault')
  await page.getByRole('button', { name: 'Link local folder' }).click()
  await expect(page.getByRole('status')).toContainText('Folder synced')
  const md = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const decks = await (await root.getDirectoryHandle('rename-collection')).getDirectoryHandle('decks')
    return (await (await decks.getFileHandle('system-design.md')).getFile()).text()
  })
  const renamed = md
    .replace(/^deck: System Design$/m, 'deck: Architecture')
    .replace(/^slug: system-design$/m, 'slug: architecture')
  expect(renamed).toContain('slug: architecture')
  await page
    .getByLabel('Vault file')
    .setInputFiles({ name: 'renamed.md', mimeType: 'text/markdown', buffer: Buffer.from(renamed) })
  await expect(page.getByRole('status')).toContainText('Import complete')
  await page.getByRole('button', { name: 'Sync folder' }).click()
  await expect(page.getByRole('status')).toContainText('0 read, 1 written')
  await page.getByRole('button', { name: 'Sync folder' }).click()
  await expect(page.getByRole('status')).toContainText('0 read, 0 written')
  const filenames = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const dir = await (await root.getDirectoryHandle('rename-collection')).getDirectoryHandle('decks')
    const names = []
    for await (const name of (dir as unknown as { keys: () => AsyncIterable<string> }).keys())
      names.push(name)
    return names
  })
  expect(filenames).toContain('architecture.md')
  expect(filenames).not.toContain('system-design.md')
})
