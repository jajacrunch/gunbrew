import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { startOverlayGuard } from './lib/overlayGuard'
import { applyTextSize } from './lib/settings'
import { loadCards } from './hooks/useCards'
import { markAssetsReady, splashProgress } from './lib/splash'

startOverlayGuard()
applyTextSize()
loadCards(splashProgress).then(markAssetsReady, () => {})

// iOS ignores user-scalable=no, so block pinch gestures directly
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault(), { passive: false })
// keeps the app, card list and card pictures on the phone so later launches are quick
if (import.meta.env.PROD && 'serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
