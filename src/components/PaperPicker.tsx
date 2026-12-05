import { useId, useSyncExternalStore } from 'react'
import { Check } from 'lucide-react'
import type { Language } from '../i18n/strings'
import { writeStudyPreference } from '../engine/studyPreferences'

const stocks = [
  { id: 'vellum', en: 'Vellum', es: 'Vitela' },
  { id: 'sage', en: 'Sage', es: 'Salvia' },
  { id: 'midnight', en: 'Midnight', es: 'Nocturno' },
] as const

function subscribe(update: () => void) {
  window.addEventListener('deckforge:paper', update)
  return () => window.removeEventListener('deckforge:paper', update)
}

export default function PaperPicker({ lang }: { lang: Language }) {
  const name = useId()
  const stock = useSyncExternalStore(subscribe, () => document.documentElement.dataset.paper || 'vellum')
  return (
    <fieldset className="paper-picker">
      <legend>{lang === 'es' ? 'Papel' : 'Paper'}</legend>
      <div className="paper-samples">
        {stocks.map((item) => (
          <label key={item.id} className="paper-sample" data-stock={item.id}>
            <input
              type="radio"
              name={name}
              checked={stock === item.id}
              onChange={() => {
                writeStudyPreference('deckforge-paper', item.id)
                document.documentElement.dataset.paper = item.id
                window.dispatchEvent(new Event('deckforge:paper'))
              }}
            />
            <span className="stock-chip" aria-hidden="true">{stock === item.id && <Check size={12} />}</span>
            {item[lang]}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
