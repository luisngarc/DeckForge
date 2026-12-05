// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { clozeOrdinals, renderCloze } from '../../src/engine/cloze'
import { renderCard } from '../../src/engine/cardRenderer'

const fragment = (html: string) => new DOMParser().parseFromString(html, 'text/html').body
describe('Cloze and safe technical Markdown', () => {
  it('enumerates distinct positive deletions and hides repeated answers only for the target', () => {
    const source = '{{c2::HTTP::protocol}} uses {{c1::TCP}}. {{c2::HTTPS}} also uses it.'
    expect(clozeOrdinals(source)).toEqual([1, 2])
    expect(renderCloze(source, 2)).toBe('[protocol] uses TCP. […] also uses it.')
    expect(renderCloze(source, 1, true)).toBe('HTTP uses TCP. HTTPS also uses it.')
  })
  it('preserves balanced TeX braces and reveals nested deletions for their own ordinal', () => {
    const source = String.raw`{{c1::\frac{a}{b}}} uses {{c2::an {{c3::inner}} term}}`
    expect(clozeOrdinals(source)).toEqual([1, 2, 3])
    expect(renderCloze(source, 1)).toBe('[…] uses an inner term')
    expect(renderCloze(source, 3)).toBe(String.raw`\frac{a}{b} uses an […] term`)
  })
  it('renders hints, code and local math while hiding the target in fenced code and math', async () => {
    const source = '**Recall** {{c1::byte::unit}}.\n\n```ts\nconst size = {{c1::8}};\n```\n\n$x={{c1::42}}$'
    const hidden = fragment(await renderCard(source, { ordinal: 1 }))
    expect(hidden.querySelector('strong')?.textContent).toBe('Recall')
    expect(hidden.querySelector('mark')?.textContent).toBe('[unit]')
    expect(hidden.querySelector('pre .hljs-keyword')?.textContent).toBe('const')
    expect(hidden.querySelector('.katex')).not.toBeNull()
    expect(hidden.textContent).not.toContain('42')
    const shown = fragment(await renderCard(source, { ordinal: 1, revealed: true }))
    expect(shown.querySelector('mark')?.textContent).toBe('byte')
    expect(shown.querySelector('pre')?.textContent).toContain('8')
  })
  it('keeps code examples literal, drops active markup and prevents third-party embeds', async () => {
    const source =
      '<script>something()</script>\n\n`<mark>literal</mark>`\n\n![tracking](https://example.invalid/a.png)\n\n[test](javascript:bad)\n\n<img src=x onerror=bad>\n\n<svg onload=bad></svg>'
    const result = fragment(await renderCard(source))
    expect(result.querySelector('script,img,svg,[onerror],[onload],a[href^="javascript:"]')).toBeNull()
    expect(result.querySelector('code')?.textContent).toBe('<mark>literal</mark>')
  })
  it('only local media resolved to a blob URL gets a resource attribute', async () => {
    const resolved = await renderCard(
      '![image](media://hello%20world.png)\n\n![audio](media://voice.mp3)\n\n![missing](media://missing.png)',
      {
        media: async (name) =>
          name === 'missing.png' ? 'https://example.invalid/tracker' : 'blob:https://local.test/' + name,
      },
    )
    const body = fragment(resolved)
    expect(body.querySelectorAll('img')).toHaveLength(1)
    expect(body.querySelector('img')?.getAttribute('src')).toContain('hello world.png')
    expect(body.querySelector('audio')).not.toBeNull()
    expect(resolved).not.toContain('tracker')
  })
  it('preserves valid web links and renders a malformed destination as its label', async () => {
    const body = fragment(await renderCard('[Manual](https://example.org/a?x=1&y=2) and [unavailable](https://)'))
    const links = body.querySelectorAll('a')
    expect(links).toHaveLength(1)
    expect(links[0].getAttribute('href')).toBe('https://example.org/a?x=1&y=2')
    expect(links[0].relList.contains('noopener')).toBe(true)
    expect(body.textContent).toContain('and unavailable')
  })

  it('keeps literal renderer markers in code and resolves only valid local filenames', async () => {
    const seen: string[] = []
    const example = '<span data-card-part="0"></span>'
    const body = fragment(await renderCard([
      '~~~unlisted', example, '~~~', '',
      '![not a file](media://dir%2Fname.png)', '',
      '![bad encoding](media://%zz)', '',
      '![local](media://hello%20world.png)',
    ].join('\n'), {
      media: async (name) => {
        seen.push(name)
        return 'blob:local'
      },
    }))
    expect(seen).toEqual(['hello world.png'])
    expect(body.querySelector('code')?.textContent).toBe(example)
    expect(body.querySelectorAll('img')).toHaveLength(1)
    expect(body.querySelector('[data-card-part]')).toBeNull()
  })

  it('handles escaped symbols in inline math and leaves unfinished formulas as text', async () => {
    const formula = String.raw`a\$b`
    const body = fragment(await renderCard(`$${formula}$ and an unfinished $x + y`))
    expect(body.querySelector('annotation')?.textContent).toBe(formula)
    expect(body.textContent).toContain('an unfinished $x + y')
  })
  it('isolates attachments, snippets and math across concurrent card renders', async () => {
    const faces = await Promise.all(
      ['alpha', 'beta'].map((token) =>
        renderCard('![pic](media://same.png)\n\n```js\nconst ' + token + ' = 1\n```\n\n$' + token + '$', {
          media: async () => 'blob:' + token,
        }),
      ),
    )
    for (const [i, token] of ['alpha', 'beta'].entries()) {
      const body = fragment(faces[i])
      expect(body.querySelector('img')?.getAttribute('src')).toBe('blob:' + token)
      expect(body.querySelector('code')?.textContent).toContain(token)
      expect(body.querySelector('annotation')?.textContent).toBe(token)
    }
  })
})

it('limits attachment preview URLs to image and audio types', async () => {
  const { previewMediaUrl } = await import('../../src/engine/previewMedia')
  const data = new TextEncoder().encode('example')
  expect(await previewMediaUrl({ filename: 'example.html', mime_type: 'text/html', data })).toBeUndefined()
  expect(await previewMediaUrl({ filename: 'example.pdf', mime_type: 'image/png', data })).toBeUndefined()
})
