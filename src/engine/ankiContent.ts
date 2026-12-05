import DOMPurify from 'dompurify'
import type { NoteInput } from '../db/types'
import type { AnkiPackage } from './apkgImporter'
import { clozeOrdinals } from './cloze'

function safeFilename(value: string, names: Set<string>) {
  if (names.has(value)) return value
  try {
    const decoded = decodeURIComponent(value)
    return names.has(decoded) ? decoded : null
  } catch {
    return null
  }
}

export function cleanAnkiField(source: string, names: Set<string>): { markdown: string; changed: boolean } {
  let changed = false
  const attachment = (name: string, alt: string) => {
    const matched = safeFilename(name, names)
    if (!matched) {
      changed = true
      return alt
    }
    return (
      '![' +
      alt.replace(/[\\[\]]/g, '\\$&') +
      '](media://' +
      encodeURIComponent(matched).replace(/[()]/g, (ch) => (ch === '(' ? '%28' : '%29')) +
      ')'
    )
  }
  const sounds = (value: string) =>
    value.replace(/\[sound:([^\]\n]+)\]/gi, (_, name: string) => attachment(name, 'Audio'))
  if (!/[<&]/.test(source))
    return { markdown: sounds(DOMPurify.sanitize(source, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] })), changed }
  // A template's inert document never loads raw image, iframe or stylesheet URLs.
  const template = document.createElement('template')
  template.innerHTML = source
  for (const img of template.content.querySelectorAll('img')) {
    if (Array.from(img.attributes).some((attr) => !['src', 'alt'].includes(attr.name))) changed = true
    img.replaceWith(
      document.createTextNode(attachment(img.getAttribute('src') ?? '', img.getAttribute('alt') ?? '')),
    )
  }
  const clean = DOMPurify.sanitize(template.content, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: [
      'b',
      'strong',
      'i',
      'em',
      'u',
      's',
      'sub',
      'sup',
      'code',
      'pre',
      'br',
      'p',
      'div',
      'span',
      'ul',
      'ol',
      'li',
      'blockquote',
    ],
    ALLOWED_ATTR: [],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  })
  changed ||= DOMPurify.removed.length > 0
  function write(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) return sounds(node.textContent ?? '')
    if (!(node instanceof Element)) return ''
    const content = Array.from(node.childNodes, write).join('')
    switch (node.localName) {
      case 'br':
        return '\n'
      case 'p':
      case 'div':
        return content + '\n\n'
      case 'b':
      case 'strong':
        return '**' + content + '**'
      case 'i':
      case 'em':
        return '*' + content + '*'
      case 's':
        return '~~' + content + '~~'
      case 'li':
        return '- ' + content + '\n'
      case 'pre': {
        const code = node.textContent ?? ''
        const ticks = Math.max(2, ...Array.from(code.matchAll(/`+/g), (match) => match[0].length)) + 1
        const fence = '`'.repeat(ticks)
        return '\n' + fence + '\n' + code + '\n' + fence + '\n'
      }
      case 'code': {
        const code = node.textContent ?? ''
        const fence = '`'.repeat(
          Math.max(0, ...Array.from(code.matchAll(/`+/g), (match) => match[0].length)) + 1,
        )
        return fence + ' ' + code + ' ' + fence
      }
      case 'blockquote':
        return (
          content
            .split('\n')
            .map((line) => '> ' + line)
            .join('\n') + '\n'
        )
      default:
        return content
    }
  }
  return {
    markdown: Array.from(clean?.childNodes ?? [], write)
      .join('')
      .trim(),
    changed,
  }
}

export async function prepareAnkiContent(raw: AnkiPackage) {
  const names = new Set(raw.media.map((media) => media.filename))
  const notes: NoteInput[] = []
  let cleaned = 0,
    skipped = raw.skipped,
    cardCount = 0,
    start = performance.now()
  for (const note of raw.notes) {
    const fields = note.fields.map((source) => cleanAnkiField(source, names))
    const [front, back, ...extra] = fields.map((field) => field.markdown)
    if (!front.trim() || (note.type === 'cloze' && !clozeOrdinals(front).length)) {
      skipped++
      continue
    }
    if (fields.some((field) => field.changed)) cleaned++
    notes.push({
      id: note.id,
      deck_id: note.deck_id,
      note_type: note.type,
      front_md: front,
      back_md: back ?? '',
      extra_md: extra.filter(Boolean).join('\n\n'),
      tags: note.tags,
      source_ref: note.source_ref,
    })
    cardCount += note.type === 'cloze' ? clozeOrdinals(front).length : note.type === 'reversed' ? 2 : 1
    // DOMPurify needs the browser DOM. Yield long imports while the worker handles all binary parsing.
    if (performance.now() - start > 10) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      start = performance.now()
    }
  }
  const kept = new Set(notes.map((note) => note.id))
  return {
    ...raw,
    notes,
    skipped,
    cleaned,
    cardCount,
    schedules: raw.schedules.filter((row) => kept.has(row.note_id)),
  }
}
export type PreparedPackage = Awaited<ReturnType<typeof prepareAnkiContent>>
