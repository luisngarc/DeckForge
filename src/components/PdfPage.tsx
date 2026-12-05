import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'
import { readPageText } from '../services/pdfExtractor'

type Passage = { start: number; quote: string }
interface Props {
  data: Uint8Array
  page: number
  es: boolean
  highlight?: Passage
  onSelect?: (selection: Passage) => void
}

export default function PdfPage({ data, page, es, highlight, onSelect }: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [error, setError] = useState(false)
  const select = useEffectEvent((s: Passage) => onSelect?.(s))
  useEffect(() => {
    const el = frame.current!
    const resize = () => setWidth(Math.floor(el.clientWidth))
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const el = frame.current
    if (!el || !width) return
    let active = true
    let dispose: (() => void) | undefined
    let removeSelection: (() => void) | undefined
    setError(false)
    async function render() {
      const { reader } = await import('../services/pdf-runtime')
      const pdfjs = await reader()
      if (!active) return
      const task = pdfjs.getDocument({
        data: new Uint8Array(data),
        useWasm: false,
        useSystemFonts: false,
        disableFontFace: true,
        maxImageSize: 16_777_216,
      })
      dispose = () => {
        void task.destroy().catch(() => {})
      }
      const pdf = await task.promise
      const pdfPage = await pdf.getPage(page)
      if (!active) return
      const viewport = pdfPage.getViewport({ scale: width / pdfPage.getViewport({ scale: 1 }).width })
      const drawing = document.createElement('canvas'),
        layer = document.createElement('div')
      const pixelRatio = Math.min(devicePixelRatio || 1, 2)
      const pixelsWide = Math.ceil(viewport.width * pixelRatio)
      const pixelsHigh = Math.ceil(viewport.height * pixelRatio)
      if (!Number.isSafeInteger(pixelsWide) || !Number.isSafeInteger(pixelsHigh) ||
          pixelsWide <= 0 || pixelsHigh <= 0 || pixelsWide * pixelsHigh > 16_777_216)
        throw Error('Page preview exceeds the canvas size limit.')
      drawing.width = pixelsWide
      drawing.height = pixelsHigh
      drawing.setAttribute('aria-label', (es ? 'Página ' : 'Page ') + page)
      el!.style.height = viewport.height + 'px'
      layer.className = 'source-text-layer'
      layer.style.setProperty('--total-scale-factor', String(viewport.scale))
      el!.replaceChildren(drawing, layer)
      const content: TextContent = { items: [], styles: Object.create(null), lang: null }
      await Promise.all([
        readPageText(pdfPage.streamTextContent(), (chunk) => {
          content.lang ??= chunk.lang
          Object.assign(content.styles, chunk.styles)
          for (const item of chunk.items) content.items.push(item)
        }),
        pdfPage.render({ canvas: drawing, viewport, transform: [pixelRatio, 0, 0, pixelRatio, 0, 0] })
          .promise,
      ])
      if (!active) return
      const textLayer = new pdfjs.TextLayer({ container: layer, viewport, textContentSource: content })
      await textLayer.render()
      if (!active) return
      const items = content.items.filter((i) => 'str' in i)
      const raw = items.map((i) => i.str + (i.hasEOL ? '\n' : ' ')).join('')
      const trim = raw.length - raw.trimStart().length
      const offsets = new Map<Node, number>()
      const showHighlight =
        highlight &&
        raw.trim().slice(highlight.start, highlight.start + highlight.quote.length) === highlight.quote
      let pos = -trim
      items.forEach((item, i) => {
        const div = textLayer.textDivs[i]
        const node = div?.firstChild
        if (node) {
          offsets.set(node, pos)
          if (highlight && showHighlight) {
            const from = Math.max(0, highlight.start - pos),
              to = Math.min(item.str.length, highlight.start + highlight.quote.length - pos)
            if (to > from) {
              const range = document.createRange()
              range.setStart(node, from)
              range.setEnd(node, to)
              const origin = el!.getBoundingClientRect()
              for (const r of range.getClientRects()) {
                const mark = document.createElement('i')
                mark.className = 'pdf-highlight'
                mark.setAttribute('aria-hidden', 'true')
                Object.assign(mark.style, {
                  left: r.left - origin.left + 'px',
                  top: r.top - origin.top + 'px',
                  width: r.width + 'px',
                  height: r.height + 'px',
                })
                el!.append(mark)
              }
            }
          }
        }
        pos += item.str.length + 1
      })
      function capture() {
        const selected = window.getSelection()
        if (!selected || !selected.rangeCount || selected.isCollapsed) return
        const range = selected.getRangeAt(0)
        const a = offsets.get(range.startContainer),
          b = offsets.get(range.endContainer)
        if (a === undefined || b === undefined) return
        const start = Math.max(0, a + range.startOffset)
        const quote = raw.trim().slice(start, b + range.endOffset)
        if (quote.trim()) select({ start, quote })
      }
      document.addEventListener('selectionchange', capture)
      removeSelection = () => document.removeEventListener('selectionchange', capture)
    }
    void render().catch(() => {
      if (active) {
        dispose?.()
        dispose = undefined
        el.replaceChildren()
        el.style.height = ''
        setError(true)
      }
    })
    return () => {
      active = false
      removeSelection?.()
      dispose?.()
      el.replaceChildren()
      el.style.height = ''
    }
  }, [width, data, page, highlight?.start, highlight?.quote, es])
  return (
    <>
      <div className="source-page" ref={frame} />
      {error && (
        <p className="df-muted">
          {es
            ? 'La vista de página no está disponible. Puedes usar el texto del PDF.'
            : 'Page preview is unavailable. The PDF text is available below.'}
        </p>
      )}
    </>
  )
}
