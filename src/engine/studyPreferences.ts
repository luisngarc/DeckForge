type StudyPreference = 'deckforge-study-font' | 'deckforge-study-size' | 'deckforge-paper' | 'deckforge-rating-count'

export function readStudyPreference(key: StudyPreference) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeStudyPreference(key: StudyPreference, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // The control keeps its current value for this session when storage is unavailable.
  }
}
