import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { ErrorBoundary } from './components/common/ErrorBoundary'
import { AuthProvider } from './contexts/AuthContext'
import './index.css'
import { getLang } from './i18n/language'
import { startVersionWatch } from './lib/version'
import { startPwa } from './lib/pwa'

async function boot() {
  startVersionWatch()
  startPwa()
  if (getLang() === 'te') {
    document.documentElement.lang = 'te'
    const [{ default: dict }, { startTranslator }] = await Promise.all([import('./i18n/te.json'), import('./i18n/translator')])
    startTranslator(dict as Record<string, string | null>)
  }
  render()
}

const render = () => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ErrorBoundary fullScreen>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ErrorBoundary>
    </BrowserRouter>
  </StrictMode>,
)

void boot()
