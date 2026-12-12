// Keeps our bottom bar clear of fixed badges/toolbars that a host injects (e.g. Netlify's).
// Sets --overlay-bottom on <html> to the height they cover at the bottom of the screen.

const MAX = 140

function coveredHeight(el: Element, vh: number): number {
  const style = getComputedStyle(el)
  if (style.position !== 'fixed' && style.position !== 'sticky') return 0
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return 0
  const r = el.getBoundingClientRect()
  if (r.height === 0 || r.width === 0) return 0
  if (r.height > MAX * 1.5) return 0 // a full-screen overlay, not a bar
  if (r.bottom < vh - MAX) return 0 // not near the bottom
  return Math.max(0, Math.min(MAX, vh - r.top))
}

export function measureOverlay(root: Document = document): number {
  const vh = window.innerHeight
  let h = 0
  for (const child of Array.from(root.body.children)) {
    if (child.id === 'root' || child.tagName === 'SCRIPT' || child.tagName === 'DIALOG') continue
    h = Math.max(h, coveredHeight(child, vh))
    // toolbars often live inside an open shadow root
    const sr = (child as HTMLElement).shadowRoot
    if (sr) for (const inner of Array.from(sr.querySelectorAll('*'))) h = Math.max(h, coveredHeight(inner, vh))
    else for (const inner of Array.from(child.children)) h = Math.max(h, coveredHeight(inner, vh))
  }
  return Math.round(h)
}

export function startOverlayGuard() {
  const apply = () => document.documentElement.style.setProperty('--overlay-bottom', `${measureOverlay()}px`)
  apply()
  new MutationObserver(() => requestAnimationFrame(apply)).observe(document.body, { childList: true, subtree: false, attributes: true })
  window.addEventListener('resize', apply)
  // badges often animate in after load
  let n = 0
  const t = setInterval(() => { apply(); if (++n > 20) clearInterval(t) }, 500)
}
