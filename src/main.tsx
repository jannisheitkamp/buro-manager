import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { setupPwaUpdates } from './lib/pwaUpdate'
import './index.css'
// früh mithören, ob der Browser die App installieren kann
import './hooks/useInstallPrompt'

// Neue Versionen auch im laufenden Betrieb erkennen (siehe lib/pwaUpdate)
setupPwaUpdates()

// Nach einem Deploy gibt es die Programmteile der alten Version nicht mehr (z. B. den PDF-Baustein).
// Statt still zu scheitern einmal neu laden; die Sperre verhindert eine Endlosschleife.
window.addEventListener('vite:preloadError', (event) => {
  try {
    const last = Number(sessionStorage.getItem('reloadedForUpdate') || 0);
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem('reloadedForUpdate', String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
