import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { startOverlayGuard } from './lib/overlayGuard'

startOverlayGuard()

// iOS ignores user-scalable=no, so block pinch gestures directly
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault(), { passive: false })
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
