import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Check, KeyRound, Play } from 'lucide-react'
import type { Deck } from '../db/types'
import type { Language } from '../i18n/strings'
import ProviderConnection from './ProviderConnection'
import { useAiConnection } from './useAiConnection'
import '../styles/firstDeckGuide.css'

const GeneratorWorkspace = lazy(() =>
  import('./AiGeneratorView').then((module) => ({ default: module.GeneratorWorkspace })),
)
const guidePreference = 'deckforge-first-ai-guide'

type Props = {
  lang: Language
  decks: Deck[]
  libraryReady: boolean
  onChange: () => void
  onStudy: (id: string) => void
  onOpen: (id: string) => void
}

export default function HomeDeckGuide({ lang, decks, libraryReady, onChange, onStudy, onOpen }: Props) {
  const es = lang === 'es'
  const [open, setOpen] = useState(() => !localStorage.getItem(guidePreference))
  const [step, setStep] = useState(0)
  const [started, setStarted] = useState(false)
  const [created, setCreated] = useState<{ id: string; name: string } | null>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const lastStep = useRef(step)
  const connection = useAiConnection()
  const labels = es ? ['Conexión', 'Apuntes', 'Revisión'] : ['Connection', 'Notes', 'Review']
  const canContinue = Boolean(
    libraryReady && connection.model.trim() && (connection.provider === 'Ollama' || connection.apiKey.trim()),
  )

  useEffect(() => {
    if (open && lastStep.current !== step) title.current?.focus()
    lastStep.current = step
  }, [open, step])

  function toggle() {
    if (open) localStorage.setItem(guidePreference, created ? 'complete' : 'dismissed')
    if (!open && created) {
      setCreated(null)
      setStarted(false)
      setStep(0)
    }
    setOpen(!open)
  }
  return (
    <section className="first-deck-guide" aria-labelledby="first-deck-title">
      <header className="guide-cover">
        <KeyRound size={22} aria-hidden="true" />
        <div>
          <h2 id="first-deck-title" ref={title} tabIndex={-1}>
            {es ? 'Conecta tu IA' : 'Connect your AI'}
          </h2>
          <p>
            {created
              ? es
                ? 'Tu mazo ya está en la biblioteca.'
                : 'Your deck is in the library.'
              : es
                ? 'De la clave API a tu primer mazo con apuntes propios.'
                : 'From an API key to your first deck of personal notes.'}
          </p>
        </div>
        <button
          className="guide-disclosure"
          aria-expanded={open}
          aria-controls="first-deck-pages"
          onClick={toggle}
        >
          {open ? (es ? 'Cerrar guía' : 'Close guide') : es ? 'Abrir guía' : 'Open guide'}
        </button>
      </header>
      <div id="first-deck-pages" hidden={!open}>
        <ol
          className="guide-contents"
          aria-label={es ? 'Pasos para crear un mazo' : 'Steps to create a deck'}
        >
          {labels.map((label, i) => (
            <li key={label} aria-current={i === step ? 'step' : undefined}>
              <span aria-hidden="true">{i < step ? <Check size={14} /> : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
        {open && step === 0 && (
          <div className="guide-connection">
            <ProviderConnection es={es} disabled={false} guided {...connection} />
            <div className="guide-proceed">
              <small>
                {connection.provider === 'Ollama'
                  ? es
                    ? 'Ollama trabaja en tu ordenador.'
                    : 'Ollama runs on your computer.'
                  : es
                    ? 'La clave se guarda solo en esta pestaña.'
                    : 'The key is stored only in this tab.'}
              </small>
              <button
                className="button primary"
                disabled={!canContinue}
                onClick={() => {
                  setStarted(true)
                  setStep(1)
                }}
              >
                {es ? 'Continuar a mis apuntes' : 'Continue to my notes'}
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}
        {started && !created && (
          <div hidden={step === 0}>
            <Suspense
              fallback={<p role="status">{es ? 'Abriendo el cuaderno…' : 'Opening your notebook…'}</p>}
            >
              <GeneratorWorkspace
                lang={lang}
                decks={decks}
                onChange={onChange}
                connection={connection}
                guide={{
                  active: open && step !== 0,
                  onConnection: () => setStep(0),
                  onReview: (review) => setStep(review ? 2 : 1),
                  onCreated: (id, name) => {
                    setCreated({ id, name })
                    setStep(3)
                    localStorage.setItem(guidePreference, 'complete')
                  },
                }}
              />
            </Suspense>
          </div>
        )}
        {created && (
          <div className="guide-receipt">
            <BookOpen size={24} aria-hidden="true" />
            <h3>{es ? 'Tu mazo está listo' : 'Your deck is ready'}</h3>
            <p>{created.name}</p>
            <div className="studio-actions">
              <button className="button primary" onClick={() => onStudy(created.id)}>
                <Play size={15} />
                {es ? 'Empezar el repaso' : 'Start reviewing'}
              </button>
              <button className="button" onClick={() => onOpen(created.id)}>
                {es ? 'Abrir mi mazo' : 'Open my deck'}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
