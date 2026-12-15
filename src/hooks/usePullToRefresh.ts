import { useEffect, useState } from 'react'

const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

// home-screen app has no reload button: pull down at the top of a page to refresh
export function usePullToRefresh(threshold = 80) {
  const [pull, setPull] = useState(0)
  useEffect(() => {
    if (!standalone()) return // the browser has its own
    let y0: number | null = null, d = 0
    const start = (e: TouchEvent) => {
      const busy = document.querySelector('dialog[open], [aria-modal="true"]') || document.body.style.position === 'fixed'
      y0 = window.scrollY <= 0 && !busy ? e.touches[0].clientY : null
      d = 0
    }
    const move = (e: TouchEvent) => {
      if (y0 == null) return
      d = e.touches[0].clientY - y0
      if (d <= 0 || window.scrollY > 0) { y0 = null; setPull(0); return }
      setPull(Math.min(d * 0.5, threshold * 1.3))
    }
    const end = () => {
      if (y0 != null && d * 0.5 >= threshold) window.location.reload()
      y0 = null; setPull(0)
    }
    window.addEventListener('touchstart', start, { passive: true })
    window.addEventListener('touchmove', move, { passive: true })
    window.addEventListener('touchend', end)
    return () => { window.removeEventListener('touchstart', start); window.removeEventListener('touchmove', move); window.removeEventListener('touchend', end) }
  }, [threshold])
  return { pull, ready: pull >= threshold }
}
