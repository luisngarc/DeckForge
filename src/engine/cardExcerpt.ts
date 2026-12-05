import type { StudyCard } from '../db/types'
import { readDiagram } from './diagram'

export function cardExcerpt(text: string) {
  return text
    .replace(/\{\{c\d+::([^}:]+?)(?:::[^}]+)?\}\}/g, '$1')
    .replace(/!\[[^\]]*\]\(media:\/\/[^)]*\)/g, '')
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function catalogueTitle(card: StudyCard, es: boolean) {
  const { note } = card
  const diagram = readDiagram(note.source_ref)
  if (diagram) return diagram.title || (es ? 'Diagrama' : 'Diagram')
  return cardExcerpt(note.note_type === 'reversed' && card.ordinal === 1 ? note.back_md : note.front_md)
}
