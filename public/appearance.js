try {
  document.documentElement.dataset.theme =
    localStorage.getItem('deckforge-theme') === 'light' ? 'light' : 'dark'
  document.documentElement.lang = localStorage.getItem('deckforge-language') === 'es' ? 'es' : 'en'
} catch {
  document.documentElement.dataset.theme = 'dark'
}

document
  .querySelector('meta[name="theme-color"]')
  ?.setAttribute('content', document.documentElement.dataset.theme === 'light' ? '#f3eddf' : '#201e1b')

function syncMotion() {
  try {
    document.documentElement.dataset.motion =
      localStorage.getItem('deckforge-motion') === 'reduce' ? 'reduce' : 'system'
  } catch {
    document.documentElement.dataset.motion = 'system'
  }
}
syncMotion()
window.addEventListener('storage', (event) => {
  if (!event.key || event.key === 'deckforge-motion') syncMotion()
})

function syncPaper() {
  let paper
  try {
    paper = localStorage.getItem('deckforge-paper')
  } catch {
    // Use the default stock when browser storage is unavailable.
  }
  document.documentElement.dataset.paper = paper === 'sage' || paper === 'midnight' ? paper : 'vellum'
}
syncPaper()
window.addEventListener('storage', (event) => {
  if (!event.key || event.key === 'deckforge-paper') {
    syncPaper()
    window.dispatchEvent(new Event('deckforge:paper'))
  }
})
