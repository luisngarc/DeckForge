import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/tokens.css'
import './styles/studio.css'
import './styles/collection.css'

const root = createRoot(document.getElementById('root')!)
root.render(<App />)
if (import.meta.env.PROD) {
  void import('virtual:pwa-register').then(({ registerSW }) => {
    const update = registerSW({ onNeedRefresh: () => root.render(<App updateApp={() => update(true)} />) })
  })
}
