// draws a shareable 1080x1350 picture of a deck
import { artUrl, sortEntries } from './deckEdit'
import { deckColours, zoneCount } from './rules'
import { COLOUR_LETTER, getColourBlind } from './settings'
import type { Card, CardType, DeckEntry } from './types'

export const IMAGE_W = 1080, IMAGE_H = 1350
const PAD = 40, GAP = 10, HEAD = 40
const GRID_TOP = 170, GRID_BOTTOM = 1120
const HEX: Record<string, string> = { blue: '#4c7df0', green: '#3fae6a', red: '#e0503f', white: '#e8e4d8', purple: '#9a6be0' }
const BASE = '#141a2e', PANEL = '#1c2440', INK = '#e8ecf7', MUTED = '#8d97b5', FIN = '#f2c230'
const GROUPS: [CardType, string][] = [['unit', 'Units'], ['pilot', 'Pilots'], ['command', 'Commands'], ['base', 'Bases']]

export interface Group { label: string; items: DeckEntry[]; total: number }
export function groupMain(entries: DeckEntry[], cards: Map<string, Card>): Group[] {
  const main = sortEntries(entries.filter(e => e.zone === 'main' && e.qty > 0), cards)
  const known = new Set<string>(GROUPS.map(g => g[0]))
  const make = (label: string, items: DeckEntry[]) => ({ label, items, total: items.reduce((n, e) => n + e.qty, 0) })
  return [
    ...GROUPS.map(([t, label]) => make(label, main.filter(e => cards.get(e.cardId)?.type === t))),
    make('Other', main.filter(e => !known.has(cards.get(e.cardId)?.type ?? ''))),
  ].filter(g => g.items.length)
}

// biggest tiles (fewest columns) that still fit; small groups share a row
export function gridLayout(sizes: number[], width: number, height: number) {
  for (let cols = 4; ; cols++) {
    const w = (width - GAP * (cols - 1)) / cols, h = (w * 88) / 63
    const at: { col: number; y: number }[] = []
    let col = 0, y = 0, rowH = 0
    for (const n of sizes) {
      if (col && col + n > cols) { y += rowH; col = 0; rowH = 0 }
      at.push({ col, y })
      rowH = Math.max(rowH, HEAD + Math.ceil(n / cols) * (h + GAP))
      col = n >= cols ? cols : col + n
    }
    const total = y + rowH
    if (total <= height || cols >= 16) return { cols, w, h, total, at }
  }
}

// cards per cost, 7 and up together
export function costCurve(entries: DeckEntry[], cards: Map<string, Card>): number[] {
  const curve = Array<number>(8).fill(0)
  for (const e of entries) {
    const cost = cards.get(e.cardId)?.cost
    if (e.zone === 'main' && cost != null) curve[Math.min(7, Math.max(0, cost))] += e.qty
  }
  return curve
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image()
    const timer = setTimeout(() => resolve(null), 8000)
    img.crossOrigin = 'anonymous'
    img.onload = () => { clearTimeout(timer); resolve(img) }
    img.onerror = () => { clearTimeout(timer); resolve(null) }
    img.src = src
  })
}

// ?export keeps us clear of the copy cached for normal <img> tags, which canvas can't use;
// if the art host refuses, go through our own site (see netlify.toml)
async function loadArt(url: string): Promise<HTMLImageElement | null> {
  const direct = await loadImage(`${url}${url.includes('?') ? '&' : '?'}export=1`)
  if (direct) return direct
  const u = new URL(url, location.href)
  return u.hostname === 'img.deckodex.com' ? loadImage(`/card-art${u.pathname}`) : null
}

const display = (size: number, weight = 700) => `${weight} ${size}px "Chakra Petch", system-ui, sans-serif`
const body = (size: number) => `${size}px "IBM Plex Sans", system-ui, sans-serif`

function box(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill()
}

// trims text with … to fit the width
function fit(c: CanvasRenderingContext2D, text: string, max: number) {
  if (c.measureText(text).width <= max) return text
  let t = text
  while (t && c.measureText(`${t}…`).width > max) t = t.slice(0, -1)
  return `${t}…`
}

// drawn stand-in when there's no art
function tile(c: CanvasRenderingContext2D, card: Card | undefined, id: string, x: number, y: number, w: number, h: number) {
  const colour = HEX[card?.colour ?? ''] ?? MUTED
  box(c, x, y, w, h, 8, PANEL)
  box(c, x, y, w, h * 0.22, 8, colour)
  c.textAlign = 'left'; c.textBaseline = 'middle'
  c.fillStyle = card?.colour === 'white' ? BASE : '#fff'; c.font = display(w * 0.17)
  c.fillText(card?.cost != null ? `${card.cost}` : '–', x + w * 0.08, y + h * 0.11)
  c.fillStyle = INK; c.font = body(w * 0.12)
  const lines: string[] = []
  for (const word of (card?.name ?? id).split(' ')) {
    const last = lines[lines.length - 1]
    if (last !== undefined && c.measureText(`${last} ${word}`).width <= w * 0.86) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  lines.slice(0, 4).forEach((l, i) => c.fillText(fit(c, l, w * 0.86), x + w * 0.07, y + h * 0.34 + i * w * 0.15))
  c.fillStyle = MUTED; c.font = body(w * 0.1)
  c.fillText(id, x + w * 0.07, y + h * 0.92)
}

function draw(c: CanvasRenderingContext2D, name: string, entries: DeckEntry[], cards: Map<string, Card>, art: Map<string, HTMLImageElement>, logo: HTMLImageElement | null) {
  c.fillStyle = BASE; c.fillRect(0, 0, IMAGE_W, IMAGE_H)
  // a soft glow behind the header
  const glow = c.createLinearGradient(0, 0, 0, 160)
  glow.addColorStop(0, '#24305599'); glow.addColorStop(1, '#141a2e00')
  c.fillStyle = glow; c.fillRect(0, 0, IMAGE_W, 160)

  // brand, top right: big cup, wordmark and where to get the app
  const LOGO = 92, lx = IMAGE_W - PAD - LOGO, ly = 34
  if (logo) {
    c.save(); c.shadowColor = '#0008'; c.shadowBlur = 18; c.shadowOffsetY = 6
    c.beginPath(); c.roundRect(lx, ly, LOGO, LOGO, 22); c.fillStyle = PANEL; c.fill(); c.restore()
    c.save(); c.beginPath(); c.roundRect(lx, ly, LOGO, LOGO, 22); c.clip(); c.drawImage(logo, lx, ly, LOGO, LOGO); c.restore()
    c.strokeStyle = FIN; c.lineWidth = 3; c.beginPath(); c.roundRect(lx, ly, LOGO, LOGO, 22); c.stroke()
  }
  c.textAlign = 'right'; c.textBaseline = 'alphabetic'
  c.fillStyle = INK; c.font = display(38); c.letterSpacing = '5px'
  c.fillText('GUNBREW', lx - 18, ly + 50); c.letterSpacing = '0px'
  c.fillStyle = FIN; c.font = body(20); c.fillText('gunbrew.netlify.app', lx - 18, ly + 80)
  const brandW = LOGO + 18 + Math.max(c.measureText('gunbrew.netlify.app').width, 230) + 30

  // deck name, left, kept clear of the brand
  // long names shrink first, then wrap onto a second line, and only then get cut
  c.textAlign = 'left'; c.fillStyle = INK
  const room = IMAGE_W - PAD * 2 - brandW
  let size = 60
  c.font = display(size)
  while (c.measureText(name).width > room && size > 40) { size -= 2; c.font = display(size) }
  if (c.measureText(name).width <= room) c.fillText(name, PAD, 95)
  else {
    size = 36; c.font = display(size)
    const words = name.split(/\s+/)
    let first = ''
    while (words.length && c.measureText(`${first} ${words[0]}`.trim()).width <= room) first = `${first} ${words.shift()}`.trim()
    if (!first) first = fit(c, words.shift() ?? '', room)
    c.fillText(first, PAD, 66)
    c.fillText(fit(c, words.join(' '), room), PAD, 108)
  }

  const blind = getColourBlind()
  deckColours(entries, cards).forEach((colour, i) => {
    const x = PAD + 18 + i * 46
    c.fillStyle = HEX[colour]; c.beginPath(); c.arc(x, 132, 17, 0, Math.PI * 2); c.fill()
    if (!blind) return
    c.fillStyle = colour === 'white' ? BASE : '#fff'; c.font = display(22); c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(COLOUR_LETTER[colour], x, 133)
  })

  const groups = groupMain(entries, cards)
  const g = gridLayout(groups.map(x => x.items.length), IMAGE_W - PAD * 2, GRID_BOTTOM - GRID_TOP)
  groups.forEach((group, k) => {
    const { col, y } = g.at[k]
    const left = PAD + col * (g.w + GAP), head = GRID_TOP + y
    c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = MUTED; c.font = display(24, 600)
    c.fillText(fit(c, `${group.label} · ${group.total}`, group.items.length * (g.w + GAP)), left, head + 28)
    group.items.forEach((e, i) => {
      const x = left + (i % g.cols) * (g.w + GAP), top = head + HEAD + Math.floor(i / g.cols) * (g.h + GAP)
      const img = art.get(e.cardId)
      if (img) { c.save(); c.beginPath(); c.roundRect(x, top, g.w, g.h, 8); c.clip(); c.drawImage(img, x, top, g.w, g.h); c.restore() }
      else tile(c, cards.get(e.cardId), e.cardId, x, top, g.w, g.h)
      const s = Math.max(30, g.w * 0.3)
      box(c, x + g.w - s - 4, top + g.h - s - 4, s, s, 8, 'rgba(20,26,46,.92)')
      c.fillStyle = FIN; c.font = display(s * 0.66); c.textAlign = 'center'; c.textBaseline = 'middle'
      c.fillText(`${e.qty}`, x + g.w - s / 2 - 4, top + g.h - s / 2 - 3)
    })
  })

  // footer: cost curve, counts and wordmark
  box(c, PAD, 1140, IMAGE_W - PAD * 2, 180, 16, PANEL)
  const curve = costCurve(entries, cards), top = Math.max(1, ...curve)
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'
  curve.forEach((n, i) => {
    const x = PAD + 30 + i * 52, h = (n / top) * 95
    box(c, x, 1280 - h, 38, Math.max(3, h), 5, n ? FIN : MUTED)
    c.font = display(20, 600); c.fillStyle = INK; if (n) c.fillText(`${n}`, x + 19, 1272 - h)
    c.fillStyle = MUTED; c.fillText(i === 7 ? '7+' : `${i}`, x + 19, 1306)
  })
  c.textAlign = 'right'
  const res = zoneCount(entries, 'resource'), rx = IMAGE_W - PAD - 36
  c.fillStyle = INK; c.font = display(64); c.fillText(`${zoneCount(entries, 'main')}`, rx, 1232)
  c.fillStyle = MUTED; c.font = body(24); c.fillText(res ? `cards, + ${res} resources` : 'cards', rx, 1276)
}

const toBlob = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) =>
  canvas.toBlob(b => (b ? resolve(b) : reject(new Error("Couldn't make the picture"))), 'image/png'))

export async function deckImage(name: string, entries: DeckEntry[], cards: Map<string, Card>): Promise<Blob> {
  const art = new Map<string, HTMLImageElement>()
  const main = entries.filter(e => e.zone === 'main')
  const [logo] = await Promise.all([
    loadImage('/icon-512.png'),
    ...main.map(async e => {
      const card = cards.get(e.cardId)
      const url = artUrl(card, e.art)
      const img = url ? await loadArt(url) : null
      if (img) art.set(e.cardId, img)
    }),
    document.fonts?.load(display(40)).catch(() => {}),
    document.fonts?.load(body(24)).catch(() => {}),
  ])
  const render = (pics: Map<string, HTMLImageElement>) => {
    const canvas = document.createElement('canvas')
    canvas.width = IMAGE_W; canvas.height = IMAGE_H
    draw(canvas.getContext('2d')!, name, entries, cards, pics, logo as HTMLImageElement | null)
    return toBlob(canvas)
  }
  // a tainted canvas can't be saved: redraw with tiles only
  return render(art).catch(() => render(new Map()))
}
