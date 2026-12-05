import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { zipSync, strToU8 } from 'fflate'

// Synthetic schema subsets retain the actual collection, model, template, note and media encodings.
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
  'base64',
)
const dir = mkdtempSync(join(tmpdir(), 'deckforge-anki-'))
const varint = (n) => {
  const out = []
  while (n > 127) {
    out.push((n % 128) + 128)
    n = Math.floor(n / 128)
  }
  out.push(n)
  return out
}
const field = (id, data) => [...varint(id * 8 + 2), ...varint(data.length), ...data]
function make(format, hostile = false, count = 3) {
  const filename = join(dir, format + '-' + hostile + '-' + count + '.sqlite')
  const db = new DatabaseSync(filename)
  db.exec(
    'CREATE TABLE col(crt INTEGER,models TEXT,decks TEXT);CREATE TABLE notes(id INTEGER PRIMARY KEY,guid TEXT,mid INTEGER,flds TEXT,tags TEXT);CREATE TABLE cards(nid INTEGER,did INTEGER,ord INTEGER,type INTEGER,due INTEGER,ivl INTEGER,factor INTEGER,reps INTEGER,lapses INTEGER)',
  )
  const modern = format === 'anki21b'
  const deckName = 'Anki fixture ' + format
  const models = { 1: { type: 0, tmpls: [{}] }, 2: { type: 0, tmpls: [{}, {}] }, 3: { type: 1, tmpls: [{}] } }
  db.prepare('INSERT INTO col VALUES(?,?,?)').run(
    1600000000,
    modern ? '' : JSON.stringify(models),
    modern ? '' : JSON.stringify({ 10: { name: deckName } }),
  )
  if (modern) {
    db.exec(
      'CREATE TABLE decks(id INTEGER PRIMARY KEY,name TEXT);CREATE TABLE notetypes(id INTEGER PRIMARY KEY,config BLOB);CREATE TABLE templates(ntid INTEGER,ord INTEGER);',
    )
    db.prepare('INSERT INTO decks VALUES(10,?)').run(deckName)
    for (const [id, type] of Object.entries(models)) {
      db.prepare('INSERT INTO notetypes VALUES(?,?)').run(Number(id), new Uint8Array(type.type ? [8, 1] : []))
      type.tmpls.forEach((_, i) => db.prepare('INSERT INTO templates VALUES(?,?)').run(Number(id), i))
    }
  }
  const insertNote = db.prepare('INSERT INTO notes VALUES(?,?,?,?,?)'),
    insertCard = db.prepare('INSERT INTO cards VALUES(?,?,?,?,?,?,?,?,?)')
  for (let i = 0; i < count; i++) {
    const kind = (i % 3) + 1
    let front =
      kind === 1
        ? 'Identify this sample image <img src="diagram.png" alt="diagram">'
        : kind === 2
          ? 'Forward ' + i
          : '{{c1::First}} and {{c2::second}} positions'
    if (hostile && i === 0)
      front +=
        ' <script type="application/json">{"fixture":"inert"}</script><style>.inert{}</style><img src="https://invalid.example/unused" alt="" onerror=""><iframe></iframe>'
    const fields = [
      front,
      kind === 1 ? '<b>One pixel</b> [sound:voice.ogg]' : 'Answer ' + i,
      'Fixture source',
    ].join('\x1f')
    insertNote.run(i + 1, format + '-' + i, kind, fields, ' sample fixture ')
    for (let ordinal = 0; ordinal < (kind === 1 ? 1 : 2); ordinal++)
      insertCard.run(i + 1, 10, ordinal, 2, 2330, 12, 2300, 8, 2)
  }
  db.close()
  const image = readFileSync(filename)
  const sounds = Buffer.from('OggS fixture')
  const media = [
    ['diagram.png', png],
    ['voice.ogg', sounds],
  ]
  const files = {}
  files['collection.' + format] = modern ? zstdCompressSync(image) : image
  if (modern) {
    files.meta = Uint8Array.of(8, 3)
    const entries = media.flatMap(([name, data]) =>
      field(1, [
        ...field(1, strToU8(name)),
        16,
        ...varint(data.length),
        ...field(3, createHash('sha1').update(data).digest()),
      ]),
    )
    files.media = zstdCompressSync(Uint8Array.from(entries))
    files['collection.anki2'] = strToU8('legacy upgrade notice')
  } else
    files.media = strToU8(JSON.stringify(Object.fromEntries(media.map(([name], i) => [String(i), name]))))
  media.forEach(([, data], i) => {
    files[String(i)] = modern ? zstdCompressSync(data) : data
  })
  const name = hostile ? 'malicious-xss' : count === 1000 ? 'thousand-cards' : 'sample-' + format
  writeFileSync(
    new URL(name + '.apkg', import.meta.url),
    zipSync(files, { level: 6, mtime: new Date(2000, 0, 1) }),
  )
}
try {
  for (const format of ['anki2', 'anki21', 'anki21b']) make(format)
  make('anki2', true)
  make('anki21', false, 1000)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
