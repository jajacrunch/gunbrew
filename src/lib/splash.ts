// Fades out the loading screen from index.html once the app is ready.
// Stays up at least a moment so the animation doesn't just flash.
const MIN_MS = 1100

export function hideSplash() {
  const el = document.getElementById('splash')
  if (!el || el.classList.contains('out')) return
  const wait = Math.max(0, MIN_MS - performance.now())
  setTimeout(() => {
    el.classList.add('out')
    setTimeout(() => el.remove(), 400)
  }, wait)
}
