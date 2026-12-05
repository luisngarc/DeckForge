import { useEffect, useState } from 'react'
import { Play, Volume2 } from 'lucide-react'
import type { Language } from '../i18n/strings'
import { playStudioCue, soundKey, volumeKey, studioVolume, type StudioCue } from '../engine/studioSound'

export default function StudioPreferences({ lang }: { lang: Language }) {
  const es = lang === 'es'
  const [sound, setSound] = useState(() => localStorage.getItem(soundKey) === 'on')
  const [volume, setVolume] = useState(studioVolume)
  const [motion, setMotion] = useState(() =>
    document.documentElement.dataset.motion === 'reduce' ? 'reduce' : 'system',
  )
  const [sample, setSample] = useState<StudioCue>('paper')
  useEffect(() => {
    function sync() {
      setSound(localStorage.getItem(soundKey) === 'on')
      setVolume(studioVolume())
      setMotion(document.documentElement.dataset.motion === 'reduce' ? 'reduce' : 'system')
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  return (
    <section className="panel settings studio-preferences">
      <h2>
        <Volume2 size={19} />
        {es ? 'Sonido y movimiento' : 'Sound and motion'}
      </h2>
      <label>
        {es ? 'Animaciones' : 'Animations'}
        <select
          value={motion}
          onChange={(event) => {
            const value = event.target.value
            localStorage.setItem('deckforge-motion', value)
            document.documentElement.dataset.motion = value
            setMotion(value)
          }}
        >
          <option value="system">{es ? 'Seguir al sistema' : 'Follow system'}</option>
          <option value="reduce">{es ? 'Reducir movimiento' : 'Reduce motion'}</option>
        </select>
      </label>
      <label>
        {es ? 'Sonidos de la biblioteca' : 'Library sounds'}
        <input
          type="checkbox"
          checked={sound}
          onChange={(event) => {
            const on = event.target.checked
            localStorage.setItem(soundKey, on ? 'on' : 'off')
            setSound(on)
            if (on) playStudioCue('paper')
          }}
        />
      </label>
      {sound && (
        <div className="sound-options">
          <label htmlFor="studio-volume">
            {es ? 'Volumen' : 'Volume'} <output htmlFor="studio-volume">{volume}%</output>
          </label>
          <input
            id="studio-volume"
            type="range"
            min="0"
            max="100"
            step="5"
            value={volume}
            onChange={(e) => {
              const n = Number(e.target.value)
              localStorage.setItem(volumeKey, String(n))
              setVolume(n)
            }}
          />
          <div className="cue-preview">
            <select
              aria-label={es ? 'Sonido de muestra' : 'Sample sound'}
              value={sample}
              onChange={(e) => setSample(e.target.value as StudioCue)}
            >
              <option value="book">{es ? 'Abrir un libro' : 'Open a book'}</option>
              <option value="paper">{es ? 'Girar una ficha' : 'Turn a flashcard'}</option>
              <option value="stamp">{es ? 'Sello de guardado' : 'Stamp'}</option>
              <option value="chime">{es ? 'Fin de sesión' : 'Session complete'}</option>
            </select>
            <button className="button" disabled={!volume} onClick={() => playStudioCue(sample)}>
              <Play size={14} />
              {es ? 'Escuchar' : 'Listen'}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
