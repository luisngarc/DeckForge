import { clozeOrdinals } from '../engine/cloze'
export type Format = 'cloze' | 'bold' | 'code' | 'math'

export function formatSelection(text: string, start: number, end: number, format: Format) {
  const next = Math.max(0, ...clozeOrdinals(text)) + 1
  const pair: Record<Format, [string, string]> = {
    cloze: ['{{c' + next + '::', '}}'],
    bold: ['**', '**'],
    code: ['\n```\n', '\n```\n'],
    math: ['$$', '$$'],
  }
  const [before, after] = pair[format]
  return {
    value: text.slice(0, start) + before + text.slice(start, end) + after + text.slice(end),
    start: start + before.length,
    end: end + before.length,
  }
}
