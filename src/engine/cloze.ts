interface Deletion {
  ordinal: number
  answer: string
  hint: string
  end: number
}

/** A TeX brace or object literal inside an answer is part of the field, including immediately before "}}". */
function deletionAt(text: string, start: number): Deletion | null {
  const match = /^\{\{c([1-9]\d*)::/.exec(text.slice(start))
  if (!match) return null
  const ordinal = Number(match[1])
  if (!Number.isSafeInteger(ordinal)) return null
  const begin = start + match[0].length
  let braces = 0,
    hintAt = -1
  for (let i = begin; i < text.length; i++) {
    if (text[i] === '\\' && /[{}\\]/.test(text[i + 1] ?? '')) {
      i++
      continue
    }
    if (text[i] === '{') {
      braces++
      continue
    }
    if (text[i] === '}' && braces) {
      braces--
      continue
    }
    if (braces) continue
    if (text.startsWith('::', i) && hintAt < 0) {
      hintAt = i
      i++
      continue
    }
    if (text.startsWith('}}', i))
      return {
        ordinal,
        answer: text.slice(begin, hintAt < 0 ? i : hintAt),
        hint: hintAt < 0 ? '' : text.slice(hintAt + 2, i),
        end: i + 2,
      }
  }
  return null
}
function replaceDeletions(text: string, render: (item: Deletion) => string) {
  let result = '',
    last = 0
  for (let start = text.indexOf('{{c'); start !== -1; start = text.indexOf('{{c', last)) {
    const item = deletionAt(text, start)
    if (!item) {
      result += text.slice(last, start + 3)
      last = start + 3
      continue
    }
    result += text.slice(last, start) + render(item)
    last = item.end
  }
  return result + text.slice(last)
}

export function clozeOrdinals(front: string): number[] {
  const ids = new Set<number>()
  for (const match of front.matchAll(/\{\{c[1-9]\d*::/g)) {
    const item = deletionAt(front, match.index)
    if (item) ids.add(item.ordinal)
  }
  return [...ids].sort((a, b) => a - b)
}

export function renderCloze(
  text: string,
  ordinal: number,
  revealed = false,
  emphasize: (value: string) => string = (value) => value,
): string {
  const render = (item: Deletion): string => {
    const active = item.ordinal === ordinal
    if (active && !revealed) return emphasize('[' + (item.hint || '…') + ']')
    const answer = replaceDeletions(item.answer, render)
    return active ? emphasize(answer) : answer
  }
  return replaceDeletions(text, render)
}
