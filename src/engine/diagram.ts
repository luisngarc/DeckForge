import type { NoteInput } from '../db/types'

export type Bounds = { x: number; y: number; w: number; h: number }
export interface Mask extends Bounds {
  id: number
  label: string
}
export interface Diagram {
  file: string
  title: string
  masks: Mask[]
  next: number
}
export const emptyDiagram = (): Diagram => ({ file: '', title: '', masks: [], next: 1 })
const prefix = 'deckforge-mask:'
export function readDiagram(ref?: string | null): Diagram | undefined {
  if (!ref?.startsWith(prefix)) return
  try {
    const d = JSON.parse(ref.slice(prefix.length))
    if (
      typeof d.title !== 'string' ||
      typeof d.file !== 'string' ||
      /[\\/\u0000-\u001f]/.test(d.file) ||
      !Array.isArray(d.masks) ||
      !Number.isSafeInteger(d.next)
    )
      return
    if (
      !d.masks.every(
        (m: Mask) =>
          m &&
          typeof m.label === 'string' &&
          Number.isSafeInteger(m.id) &&
          m.id > 0 &&
          [m.x, m.y, m.w, m.h].every(Number.isFinite) &&
          m.x >= 0 &&
          m.y >= 0 &&
          m.w > 0 &&
          m.h > 0 &&
          m.x + m.w <= 100.001 &&
          m.y + m.h <= 100.001,
      )
    )
      return
    return d
  } catch {
    return
  }
}
export function diagramNote(
  d: Diagram,
): Pick<NoteInput, 'source_ref' | 'note_type' | 'front_md' | 'back_md'> {
  const markers = d.masks
    .map((m) => '{{c' + m.id + '::' + (m.label.replace(/[{}]/g, '').trim() || String(m.id)) + '}}')
    .join('\n')
  return {
    note_type: 'cloze',
    source_ref: prefix + JSON.stringify(d),
    front_md: [d.file ? '![](media://' + d.file + ')' : '', markers].filter(Boolean).join('\n\n'),
    back_md: d.title,
  }
}
export function rectStyle(b: Bounds) {
  return { left: b.x + '%', top: b.y + '%', width: b.w + '%', height: b.h + '%' }
}
