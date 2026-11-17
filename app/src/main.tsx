import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { applyTheme, getTheme } from './lib/app'

applyTheme(getTheme())
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}) })
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.type === 'open' && e.data.url) location.hash = e.data.url.replace(/^.*#/, '#') })
}
