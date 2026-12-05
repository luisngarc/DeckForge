import { describe, expect, it } from 'vitest'
import { formatSelection } from '../../src/components/editorFormat'

describe('card editor formatting', () => {
  it('wraps a selected term with the next unused cloze number', () => {
    const text = 'Use {{c2::TLS}} with TCP.'
    const start = text.indexOf('TCP')
    expect(formatSelection(text, start, start + 3, 'cloze')).toEqual({
      value: 'Use {{c2::TLS}} with {{c3::TCP}}.',
      start: start + 6,
      end: start + 9,
    })
  })
  it('positions an empty selection inside a pair of format delimiters', () => {
    expect(formatSelection('abc', 1, 1, 'bold')).toEqual({ value: 'a****bc', start: 3, end: 3 })
  })
})
