import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, KeyRound, Unplug } from 'lucide-react'
import { providers, type Provider } from '../services/ai/keyVault'
import { listModels } from '../services/ai/modelDirectory'
import './provider.css'

const portals = {
  OpenAI: 'https://platform.openai.com/api-keys',
  Anthropic: 'https://platform.claude.com/keys/api-keys',
  Gemini: 'https://aistudio.google.com/apikey',
  OpenRouter: 'https://openrouter.ai/settings/keys',
}

interface Props {
  es: boolean
  provider: Provider
  model: string
  apiKey: string
  disabled: boolean
  guided?: boolean
  onProvider: (value: Provider) => void
  onModel: (value: string) => void
  onKey: (value: string) => void
}
export default function ProviderConnection({
  es,
  provider,
  model,
  apiKey,
  disabled,
  guided = false,
  onProvider,
  onModel,
  onKey,
}: Props) {
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [manualModel, setManualModel] = useState(false)
  const [models, setModels] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  function reset() {
    active.current?.abort()
    active.current = null
    setBusy(false)
    setStatus('')
    setModels([])
    setManualModel(false)
    setVisible(false)
  }
  async function check() {
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setStatus('')
    const timeout = window.setTimeout(() => controller.abort(), 12000)
    try {
      const result = await listModels(provider, apiKey.trim(), controller.signal)
      if (active.current !== controller) return
      setModels(result)
      setManualModel(Boolean(model && !result.includes(model)))
      setStatus(
        result.length
          ? es
            ? 'Conexión comprobada. Elige un modelo de la lista o escribe su identificador.'
            : 'Connection verified. Choose a model from the list or enter its ID.'
          : es
            ? 'Conexión comprobada. El proveedor no devolvió modelos de texto.'
            : 'Connection verified. The provider returned no text models.',
      )
    } catch (error) {
      if (active.current !== controller) return
      const code = error instanceof Error ? error.message : ''
      setStatus(
        ['401', '403'].includes(code)
          ? es
            ? 'El proveedor rechazó la consulta. Revisa la clave y su permiso para listar modelos.'
            : 'The provider rejected the request. Check the key and permission to list models.'
          : es
            ? 'No se pudo consultar el proveedor. Comprueba la conexión o introduce el modelo manualmente.'
            : 'Could not reach the provider. Check the connection or enter the model manually.',
      )
    } finally {
      clearTimeout(timeout)
      if (active.current === controller) setBusy(false)
    }
  }
  const providerSelect = (
    <label>
      {es ? 'Proveedor' : 'Provider'}
      <select
        disabled={disabled}
        id="ai-provider"
        value={provider}
        onChange={(e) => {
          reset()
          onProvider(e.target.value as Provider)
        }}
      >
        {providers.map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
    </label>
  )
  const modelActions = (
    <div className="provider-buttons">
      <button
        type="button"
        className="button"
        disabled={busy || (provider !== 'Ollama' && !apiKey.trim())}
        onClick={() => void check()}
      >
        {busy ? (es ? 'Consultando…' : 'Checking…') : es ? 'Consultar modelos' : 'Find models'}
      </button>
      {apiKey && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            reset()
            onKey('')
          }}
        >
          <Unplug size={15} />
          {es ? 'Olvidar clave' : 'Forget key'}
        </button>
      )}
    </div>
  )
  return (
    <section
      className={guided ? 'provider-letter provider-guided' : 'provider-letter'}
      aria-labelledby="provider-title"
    >
      <div className="provider-intro">
        {!guided && <KeyRound size={23} />}
        <h2 id="provider-title">
          {guided
            ? provider === 'Ollama'
              ? es
                ? 'Usa tu modelo local'
                : 'Use your local model'
              : es
                ? 'Consigue tu clave API'
                : 'Get your API key'
            : es
              ? 'Conecta tu IA'
              : 'Connect your AI'}
        </h2>
        {guided && providerSelect}
        {guided && provider !== 'Ollama' && (
          <p>
            {es
              ? 'Abre el panel de ' +
                provider +
                ', inicia sesión y crea una clave API.' +
                (provider === 'Gemini' ? ' Elige un proyecto cuando te lo pida.' : '') +
                ' Copia la clave y vuelve a esta pestaña para pegarla.'
              : 'Open the ' +
                provider +
                ' dashboard, sign in and create an API key.' +
                (provider === 'Gemini' ? ' Choose a project when prompted.' : '') +
                ' Copy the key and return to this tab to paste it.'}
          </p>
        )}
        {(!guided || provider === 'Ollama') && (
          <p>
            {provider === 'Ollama'
              ? es
                ? 'Usa un modelo instalado en tu ordenador.'
                : 'Use a model installed on your computer.'
              : (es
                  ? 'La clave se guarda en esta pestaña. Al generar fichas, tus apuntes van directamente a '
                  : 'Your key stays in this tab. When you generate cards, your notes go directly to ') +
                provider +
                '.'}
          </p>
        )}
        {provider !== 'Ollama' && (
          <a className="provider-portal" href={portals[provider]} target="_blank" rel="noopener noreferrer">
            {es ? 'Obtener una clave en ' : 'Get a key from '}
            {provider} ↗
          </a>
        )}
      </div>
      <fieldset disabled={disabled}>
        {!guided && providerSelect}
        {provider !== 'Ollama' ? (
          <div className="provider-secret">
            <label htmlFor="ai-secret">{es ? 'Clave API (esta pestaña)' : 'API key (this tab)'}</label>
            <div>
              <input
                id="ai-secret"
                type={visible ? 'text' : 'password'}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={apiKey}
                onChange={(e) => {
                  reset()
                  onKey(e.target.value)
                }}
              />
              <button
                type="button"
                className="provider-eye"
                aria-label={visible ? (es ? 'Ocultar clave' : 'Hide key') : es ? 'Mostrar clave' : 'Show key'}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>
        ) : (
          <p className="provider-local">
            {es
              ? 'Abre Ollama en localhost:11434 y permite el origen de DeckForge en OLLAMA_ORIGINS.'
              : 'Start Ollama on localhost:11434 and allow the DeckForge origin in OLLAMA_ORIGINS.'}
          </p>
        )}
        {guided && (
          <div className="guide-model-help">
            <p className="guide-model-tip">
              {es
                ? 'Consulta los modelos disponibles o escribe el identificador de uno que ya uses.'
                : 'Find available models or enter the ID of one you already use.'}
            </p>
            {modelActions}
          </div>
        )}
        <label>
          {es ? 'Nombre del modelo' : 'Model name'}
          {models.length && !manualModel ? (
            <select
              id="ai-models"
              value={model}
              onChange={(e) => {
                if (e.target.value === '__custom__') setManualModel(true)
                else onModel(e.target.value)
              }}
            >
              <option value="">{es ? 'Elige un modelo' : 'Choose a model'}</option>
              {models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
              <option value="__custom__">{es ? 'Escribir identificador…' : 'Enter a model ID…'}</option>
            </select>
          ) : (
            <input
              value={model}
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => onModel(e.target.value)}
            />
          )}
        </label>
        {!guided && modelActions}
        {status && (
          <p className="provider-status" role="status">
            {status}
          </p>
        )}
      </fieldset>
    </section>
  )
}
