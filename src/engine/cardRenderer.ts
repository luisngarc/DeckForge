import createDOMPurify from 'dompurify'
import { Marked, type MarkedOptions } from 'marked'
import { renderCloze } from './cloze'

export interface RenderOptions {
  ordinal?: number
  revealed?: boolean
  media?: (filename: string) => Promise<string | undefined>
}

// Keep this policy private to cards. The Anki importer uses its own allowlist.
const sanitizer = createDOMPurify(window)
sanitizer.setConfig({
  ALLOWED_TAGS: [
    'p', 'br', 'em', 'strong', 'del', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre',
    'span', 'mark', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  ],
  ALLOWED_ATTR: ['class', 'data-card-part', 'href', 'target', 'rel', 'start'],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
})

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => entities[char])
const openCloze = '\uE100'
const closeCloze = '\uE101'
const plain = (value: string) => value.replace(/[\uE100\uE101]/g, '')

const languages = {
  typescript: () => import('highlight.js/lib/languages/typescript'),
  javascript: () => import('highlight.js/lib/languages/javascript'),
  sql: () => import('highlight.js/lib/languages/sql'),
  python: () => import('highlight.js/lib/languages/python'),
  rust: () => import('highlight.js/lib/languages/rust'),
  bash: () => import('highlight.js/lib/languages/bash'),
  json: () => import('highlight.js/lib/languages/json'),
  css: () => import('highlight.js/lib/languages/css'),
  xml: () => import('highlight.js/lib/languages/xml'),
}
const aliases = new Map<string, keyof typeof languages>([
  ['ts', 'typescript'], ['tsx', 'typescript'], ['js', 'javascript'], ['jsx', 'javascript'],
  ['py', 'python'], ['sh', 'bash'], ['html', 'xml'],
])

function mediaName(url: string): string | undefined {
  if (!url.startsWith('media://')) return
  try {
    const name = decodeURIComponent(url.slice(8))
    if (name && !/[\\/\u0000-\u001f]/.test(name) && name !== '.' && name !== '..') return name
  } catch {
    /* Malformed URI cannot identify a local attachment. */
  }
}

async function renderAttachment(filename: string, alt: string, resolve: NonNullable<RenderOptions['media']>) {
  const url = await resolve(filename)
  if (!url?.startsWith('blob:')) return escapeHtml(alt || filename)
  if (/\.(mp3|wav|ogg|m4a|opus|aac|flac)$/i.test(filename)) {
    return `<audio controls preload="none" src="${escapeHtml(url)}" aria-label="${escapeHtml(alt || filename)}"></audio>`
  }
  return `<img loading="lazy" decoding="async" src="${escapeHtml(url)}" alt="${escapeHtml(alt)}">`
}

function supportsHighlighting(language: string): language is keyof typeof languages {
  return Object.hasOwn(languages, language)
}

async function highlightCode(text: string, language: keyof typeof languages) {
  const { default: highlight } = await import('highlight.js/lib/core')
  if (!highlight.getLanguage(language)) {
    // Optional grammars may be unavailable on the first offline visit.
    const grammar = await languages[language]().catch(() => undefined)
    if (!grammar) return escapeHtml(text)
    if (!highlight.getLanguage(language)) highlight.registerLanguage(language, grammar.default)
  }
  return highlight.highlight(text, { language }).value
}

async function renderFormula(source: string, displayMode: boolean) {
  const [{ default: katex }] = await Promise.all([import('katex'), import('katex/dist/katex.min.css')])
  return katex.renderToString(source, { displayMode, trust: false, throwOnError: false, strict: 'ignore' })
}

interface CardContext {
  media?: RenderOptions['media']
  parts: Array<() => Promise<string>>
}
const context = (options: MarkedOptions) => (options as MarkedOptions & { card: CardContext }).card

function placeholder(card: CardContext, render: () => Promise<string>) {
  const index = card.parts.push(render) - 1
  return `<span data-card-part="${index}"></span>`
}

const parser = new Marked({
  gfm: true,
  renderer: {
    html({ text }) {
      return escapeHtml(text)
    },
    image({ href, text }) {
      const filename = mediaName(href)
      const card = context(this.parser.options)
      const resolve = card.media
      if (!filename || !resolve) return escapeHtml(text)
      return placeholder(card, () => renderAttachment(filename, text, resolve))
    },
    link({ href, tokens }) {
      const label = this.parser.parseInline(tokens)
      if (
        !/^https?:\/\//i.test(href) ||
        /[\\\u0000-\u001f\u007f]/.test(href) ||
        !URL.canParse(href)
      ) return label
      return `<a href="${escapeHtml(href)}" rel="noopener noreferrer" target="_blank">${label}</a>`
    },
    code({ text, lang }) {
      const name = (lang || '').split(/\s/, 1)[0].toLowerCase()
      const language = aliases.get(name) ?? name
      const code = plain(text)
      const body = supportsHighlighting(language)
        ? placeholder(context(this.parser.options), () => highlightCode(code, language))
        : escapeHtml(code)
      return `<pre><code class="hljs">${body}</code></pre>`
    },
    codespan({ text }) {
      return '<code>' + escapeHtml(plain(text)) + '</code>'
    },
  },
})
parser.use({
  extensions: [
    {
      name: 'deckforgeMath',
      level: 'inline',
      start(src) {
        return src.indexOf('$')
      },
      tokenizer(src) {
        const match = /^(?:\$\$([\s\S]+?)\$\$|\$(?!\s)((?:\\.|[^\\$\n])+?)(?<!\s)\$(?!\d))/.exec(src)
        if (match) {
          return {
            type: 'deckforgeMath',
            raw: match[0],
            formula: plain(match[1] ?? match[2]),
            displayMode: match[1] !== undefined,
          }
        }
      },
      renderer(token) {
        return placeholder(context(this.parser.options), () => renderFormula(token.formula, token.displayMode))
      },
    },
  ],
})

export async function renderCard(markdown: string, options: RenderOptions = {}): Promise<string> {
  if (!markdown) return ''
  const raw = plain(markdown)
  const source = options.ordinal
    ? renderCloze(raw, options.ordinal, options.revealed, (value) => openCloze + value + closeCloze)
    : raw
  const card: CardContext = { parts: [], media: options.media }
  const settings = { async: false as const, card }
  const html = parser.parse(source, settings)
  const safe = sanitizer.sanitize(html.replaceAll(openCloze, '<mark class="cloze">').replaceAll(closeCloze, '</mark>'))
  if (!card.parts.length) return safe

  // Expand renderer-owned slots once. Generated code, math and attachment labels
  // are never scanned again as placeholders belonging to another part.
  const parts = await Promise.all(card.parts.map((render) => render()))
  return safe.replace(/<span data-card-part="(\d+)"><\/span>/g, (_, id) => parts[Number(id)])
}
