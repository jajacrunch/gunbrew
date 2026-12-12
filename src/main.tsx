import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { startOverlayGuard } from './lib/overlayGuard'

startOverlayGuard()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
