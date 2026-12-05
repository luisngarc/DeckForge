import { useState } from 'react'
import { readStudyPreference, writeStudyPreference } from '../engine/studyPreferences'

const storageKey = 'deckforge-rating-count'
const hintLimit = 5

function readCount() {
  const count = Number(readStudyPreference(storageKey))
  return Number.isSafeInteger(count) && count > 0 ? Math.min(count, hintLimit) : 0
}

export function useRatingHints() {
  const [count, setCount] = useState(readCount)

  function recordRating() {
    if (count >= hintLimit) return
    const next = count + 1
    setCount(next)
    writeStudyPreference(storageKey, String(next))
  }

  return { showRatingHints: count < hintLimit, recordRating }
}
