// A shareable QR card: deck name, a rounded QR with our cup in the middle, and a short how-to.
// Made as a PNG so it can be sent in a chat and scanned from a friend's photo gallery.

const NAVY = '#141a2e', PANEL = '#1c2440', GOLD = '#f2c230', INK = '#e8ecf7', MUTED = '#8d97b5'

function loadImg(src: string) {
  return new Promise<HTMLImageElement>((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src })
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.roundRect(x, y, w, h, r)
}

// shrink text until it fits the width
function fitText(g: CanvasRenderingContext2D, text: string, max: number, size: number, weight: number) {
  let s = size
  do { g.font = `${weight} ${s}px "Chakra Petch", system-ui, sans-serif`; s -= 2 } while (g.measureText(text).width > max && s > 24)
  if (g.measureText(text).width <= max) return text
  let t = text
  while (t.length > 1 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1)
  return `${t}…`
}

export async function makeQrCard(link: string, name: string): Promise<Blob> {
  const QR = await import('qrcode')
  // H: up to 30% of the code can be covered and it still scans, which leaves room for the logo
  const qr = QR.create(link, { errorCorrectionLevel: 'H' })
  const n = qr.modules.size
  const dark = (x: number, y: number) => !!qr.modules.get(y, x)
  await document.fonts?.ready

  const W = 1080, H = 1350
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')!

  // background
  g.fillStyle = NAVY; g.fillRect(0, 0, W, H)
  const glow = g.createRadialGradient(W / 2, 560, 60, W / 2, 560, 760)
  glow.addColorStop(0, '#24305588'); glow.addColorStop(1, '#141a2e00')
  g.fillStyle = glow; g.fillRect(0, 0, W, H)

  // header: cup + Gunbrew
  const logo = await loadImg('/icon-512.png').catch(() => null)
  g.textBaseline = 'middle'
  g.font = '700 44px "Chakra Petch", system-ui, sans-serif'
  const brandW = g.measureText('GUNBREW').width
  const bx = (W - (64 + 18 + brandW)) / 2
  if (logo) { g.save(); roundRect(g, bx, 64, 64, 64, 14); g.clip(); g.drawImage(logo, bx, 64, 64, 64); g.restore() }
  g.fillStyle = INK; g.letterSpacing = '4px'; g.fillText('GUNBREW', bx + 82, 98); g.letterSpacing = '0px'

  // deck name
  g.textAlign = 'center'; g.fillStyle = INK
  const title = fitText(g, name || 'Deck', W - 160, 64, 700)
  g.fillText(title, W / 2, 210)

  // QR panel
  const P = 780, px = (W - P) / 2, py = 280
  g.shadowColor = '#0009'; g.shadowBlur = 40; g.shadowOffsetY = 14
  g.fillStyle = '#ffffff'; roundRect(g, px, py, P, P, 48); g.fill()
  g.shadowColor = 'transparent'
  const quiet = 56, cell = (P - quiet * 2) / n, ox = px + quiet, oy = py + quiet

  // the three corner squares, drawn as rounded frames
  const finder = (fx: number, fy: number) => {
    const x = ox + fx * cell, y = oy + fy * cell
    g.fillStyle = NAVY; roundRect(g, x, y, cell * 7, cell * 7, cell * 2); g.fill()
    g.fillStyle = '#fff'; roundRect(g, x + cell, y + cell, cell * 5, cell * 5, cell * 1.4); g.fill()
    g.fillStyle = NAVY; roundRect(g, x + cell * 2, y + cell * 2, cell * 3, cell * 3, cell); g.fill()
  }
  const inFinder = (x: number, y: number) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7)

  // logo hole in the middle, about 22% of the code's width
  const hole = Math.ceil(n * 0.22) | 1
  const h0 = Math.floor((n - hole) / 2)
  const inHole = (x: number, y: number) => x >= h0 && x < h0 + hole && y >= h0 && y < h0 + hole

  // softly rounded squares for the data: still reads on every scanner, unlike round dots
  g.fillStyle = NAVY
  const m = cell * 0.04
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!dark(x, y) || inFinder(x, y) || inHole(x, y)) continue
    roundRect(g, ox + x * cell + m, oy + y * cell + m, cell - m * 2, cell - m * 2, cell * 0.28); g.fill()
  }
  finder(0, 0); finder(n - 7, 0); finder(0, n - 7)

  // the cup on a navy tile with a gold ring
  if (logo) {
    const s = hole * cell, lx = ox + h0 * cell, ly = oy + h0 * cell
    g.fillStyle = '#fff'; roundRect(g, lx - cell * 0.4, ly - cell * 0.4, s + cell * 0.8, s + cell * 0.8, s * 0.26); g.fill()
    g.fillStyle = GOLD; roundRect(g, lx + cell * 0.3, ly + cell * 0.3, s - cell * 0.6, s - cell * 0.6, s * 0.22); g.fill()
    g.save(); roundRect(g, lx + cell * 0.7, ly + cell * 0.7, s - cell * 1.4, s - cell * 1.4, s * 0.19); g.clip()
    g.drawImage(logo, lx + cell * 0.7, ly + cell * 0.7, s - cell * 1.4, s - cell * 1.4); g.restore()
  }

  // how to use it
  g.fillStyle = GOLD; g.font = '600 40px "Chakra Petch", system-ui, sans-serif'
  g.fillText('Scan to add this deck', W / 2, 1140)
  g.fillStyle = MUTED; g.font = '400 30px "IBM Plex Sans", system-ui, sans-serif'
  g.fillText('Point a camera at it, or open Gunbrew > Decks > Import >', W / 2, 1200)
  g.fillText('Scan QR > From a photo', W / 2, 1242)

  // a thin panel line along the bottom
  g.fillStyle = PANEL; g.fillRect(0, H - 24, W, 24)
  g.fillStyle = GOLD; g.fillRect(W / 2 - 60, H - 24, 120, 6)

  return new Promise((ok, fail) => c.toBlob(b => (b ? ok(b) : fail(new Error('Could not make the image'))), 'image/png'))
}

// share the picture (chat apps, Photos), or save it where sharing files isn't supported
export async function shareOrSave(blob: Blob, fileName: string, text: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const file = new File([blob], fileName, { type: 'image/png' })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], text }); return 'shared' }
    catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled' }
  }
  saveBlob(blob, fileName)
  return 'saved'
}

export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = fileName
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

// read a QR code from a photo or a video frame; BarcodeDetector where the phone has it, jsQR otherwise (iPhone)
type Detector = { detect(s: CanvasImageSource): Promise<{ rawValue: string }[]> }
const Native = () => (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector
let native: Detector | null | undefined
let scan: HTMLCanvasElement | undefined

export async function readQr(source: HTMLVideoElement | HTMLImageElement | ImageBitmap): Promise<string | null> {
  if (native === undefined) { const N = Native(); native = N ? new N({ formats: ['qr_code'] }) : null }
  if (native) {
    const hit = (await native.detect(source).catch(() => []))[0]?.rawValue
    if (hit) return hit
  }
  const w = 'videoWidth' in source ? source.videoWidth : source.width, h = 'videoHeight' in source ? source.videoHeight : source.height
  if (!w || !h) return null
  // big photos are scaled down: faster, and jsQR copes better
  const k = Math.min(1, 1200 / Math.max(w, h))
  const cw = Math.round(w * k), ch = Math.round(h * k)
  // one canvas reused for every camera frame (phones limit canvas memory)
  scan ??= document.createElement('canvas')
  const c = scan
  if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch }
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(source, 0, 0, cw, ch)
  const { default: jsQR } = await import('jsqr')
  const d = g.getImageData(0, 0, cw, ch)
  return jsQR(d.data, cw, ch, { inversionAttempts: 'attemptBoth' })?.data ?? null
}
