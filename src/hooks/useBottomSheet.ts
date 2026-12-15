import { useEffect, useRef } from 'react'

// For a bottom sheet: keeps the page behind from moving while it's open,
// and lets you swipe the sheet down to close it (when it's scrolled to the top).
export function useBottomSheet<T extends HTMLElement>(open: boolean, onClose: () => void) {
  const panel = useRef<T>(null)
  const close = useRef(onClose)
  close.current = onClose

  useFreezePage(open)

  // swipe down to close
  useEffect(() => {
    const el = panel.current
    if (!open || !el) return
    let x0 = 0, y0 = 0, dy = 0, mode: 'idle' | 'maybe' | 'drag' | 'off' = 'idle'
    const reset = () => { el.style.transition = 'transform .2s ease'; el.style.transform = '' }
    const start = (e: TouchEvent) => {
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dy = 0
      // not from sideways strips or while typing; only when the sheet is at its top
      const t = e.target as HTMLElement
      mode = el.scrollTop <= 0 && !t.closest('input, textarea, select, [data-no-swipe]') ? 'maybe' : 'off'
    }
    const move = (e: TouchEvent) => {
      if (mode === 'off' || mode === 'idle') return
      const dx = e.touches[0].clientX - x0
      dy = e.touches[0].clientY - y0
      if (mode === 'maybe') {
        if (Math.abs(dx) > Math.abs(dy) || dy < 0) { mode = 'off'; return }
        if (dy < 6) return
        mode = 'drag'
      }
      e.preventDefault()
      el.style.transition = 'none'
      el.style.transform = `translateY(${Math.max(0, dy)}px)`
    }
    const end = () => {
      if (mode !== 'drag') { mode = 'idle'; return }
      mode = 'idle'
      if (dy > 110) {
        el.style.transition = 'transform .18s ease-in'
        el.style.transform = 'translateY(100%)'
        window.setTimeout(() => { close.current(); el.style.transition = ''; el.style.transform = '' }, 170)
      } else reset()
    }
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', end)
    }
  }, [open])

  return panel
}

// keeps the page behind an overlay from moving (iOS ignores overflow:hidden alone)
export function useFreezePage(on: boolean) {
  useEffect(() => {
    if (!on) return
    const y = window.scrollY, s = document.body.style
    const prev = { position: s.position, top: s.top, left: s.left, right: s.right, overflow: s.overflow }
    Object.assign(s, { position: 'fixed', top: `-${y}px`, left: '0', right: '0', overflow: 'hidden' })
    return () => { Object.assign(s, prev); window.scrollTo(0, y) }
  }, [on])
}
