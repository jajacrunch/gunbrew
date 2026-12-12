// Fades out the loading screen from index.html once the app is ready.
// Stays up at least a moment so the animation doesn't just flash.
const MIN_MS = 700

export function hideSplash() {
  const el = document.getElementById('splash')
  if (!el || el.classList.contains('out')) return
  const wait = Math.max(0, MIN_MS - performance.now())
  setTimeout(() => {
    el.classList.add('out')
    setTimeout(() => el.remove(), 400)
  }, wait)
}

const SEEN = 'gcg:assetsReady'
const ready = () => { try { return !!localStorage.getItem(SEEN) } catch { return true } }

// first launch: show what's downloading, with a progress bar
export function splashProgress(part: number) {
  if (ready()) return
  const el = document.getElementById('splash')
  if (!el) return
  let bar = el.querySelector<HTMLElement>('.sp-bar i')
  if (!bar) {
    const text = el.querySelector('.sp-text')
    if (text) text.innerHTML = 'Downloading assets for first launch'
    el.insertAdjacentHTML('beforeend', '<div class="sp-bar" role="progressbar" aria-label="Download progress"><i></i></div><p class="sp-pct">0%</p>')
    bar = el.querySelector<HTMLElement>('.sp-bar i')
  }
  const pct = Math.round(part * 100)
  if (bar) bar.style.width = `${pct}%`
  const label = el.querySelector('.sp-pct')
  if (label) label.textContent = `${pct}%`
  el.querySelector('.sp-bar')?.setAttribute('aria-valuenow', String(pct))
}

export function markAssetsReady() { try { localStorage.setItem(SEEN, '1') } catch { /* private mode */ } }
