import { expect, it } from 'vitest'
import { examDays } from '../../src/engine/examPlan'
import { diagramNote, emptyDiagram, readDiagram } from '../../src/engine/diagram'
import { cardsInTime, hardest, type SessionReview } from '../../src/engine/sessionMemory'
import { clozeOrdinals } from '../../src/engine/cloze'
import { pdfSource, sourceRef } from '../../src/engine/pdfSource'

it('reserves exam time for overdue and scheduled reviews before introducing new material', () => {
  const rows = [
    { day: '2025-01-01', amount: 3 },
    { day: '2025-01-03', amount: 4 },
    { day: 'new', amount: 5 },
    { day: '2025-01-20', amount: 100 },
  ]
  const start = new Date(2025, 0, 2, 8)
  const slow = examDays(rows, start, '2025-01-03', 2, 30000)
  expect(slow.days.map((d) => [d.reviews, d.newCards])).toEqual([
    [3, 1],
    [4, 0],
  ])
  expect(slow.remaining).toBe(4)
  expect(slow.days.map((d) => d.excess)).toEqual([2, 4])
  const fast = examDays(rows, start, '2025-01-03', 5, 30000)
  expect(fast.days.map((d) => [d.reviews, d.newCards])).toEqual([
    [3, 3],
    [4, 2],
  ])
  expect(fast.remaining).toBe(0)
  expect(fast.days.map((d) => d.excess)).toEqual([0, 0])
  expect(cardsInTime(5, 0)).toBe(10)
})
it('keeps rectangle ordinals stable through a Markdown round trip and rejects unsafe coordinates', () => {
  const a = { id: 1, x: 10, y: 15, w: 8, h: 20, label: 'Caching' }
  const b = { ...a, id: 3, label: 'Queues' }
  const d = { ...emptyDiagram(), file: 'diagram.png', next: 4, masks: [a, b] }
  const input = diagramNote(d)
  expect(clozeOrdinals(input.front_md)).toEqual([1, 3])
  expect(readDiagram(input.source_ref)).toEqual(d)
  expect(clozeOrdinals(diagramNote({ ...d, masks: [b] }).front_md)).toEqual([3])
  expect(readDiagram(diagramNote({ ...d, masks: [{ ...a, x: 999 }] }).source_ref)).toBeUndefined()
})
it('can reopen a legacy PDF citation and preserves exact offsets for repeated passages', () => {
  expect(pdfSource('pdf:Topic.pdf#p2,3')).toEqual({ name: 'Topic.pdf', pages: [2, 3] })
  const s = {
    name: 'Tema #2.pdf',
    asset: 'source-' + 'a'.repeat(64) + '.pdf',
    pages: [2],
    start: 42,
    quote: 'recall',
  }
  expect(pdfSource(sourceRef(s))).toEqual(s)
  expect(pdfSource(sourceRef({ ...s, asset: '../../a.pdf' }))).toBeUndefined()
})
it('selects up to three distinct difficult cards without including successful grades', () => {
  const reviews: SessionReview[] = (
    [
      ['good', 3],
      ['a', 2],
      ['b', 1],
      ['c', 2],
      ['c', 1],
      ['d', 2],
      ['easy', 4],
    ] as const
  ).map(([cardId, grade]) => ({ cardId, grade, previousProgress: 0 }))
  expect(hardest(reviews)).toEqual(['c', 'b', 'a'])
})

it('includes the last partial week of a long exam plan', () => {
  const end = '2025-01-15'
  const plan = examDays([{day:'new',amount:30}],new Date(2025,0,1,12),end,1,30000,2)
  expect(plan.days).toEqual([{date:end,reviews:0,newCards:2,excess:0}])
})
