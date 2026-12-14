import type { Card } from './types'

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9+]+/).filter(Boolean)

// "gd5-17", "GD05 017", "st7-9" → "GD05-017"
export function cardNumber(q: string): string | null {
  const m = q.trim().match(/^([a-z]{1,4})\s*-?\s*(\d{1,2})\s*[-\s]\s*(\d{1,3})$/i)
  return m ? `${m[1].toUpperCase()}${m[2].padStart(2, '0')}-${m[3].padStart(3, '0')}` : null
}

// every word typed must start a word in the card's number, name, group (trait), series or type
export function searchCards(cards: Iterable<Card>, q: string, limit = 40): Card[] {
  const text = q.trim()
  if (!text) return []
  const all = [...cards].filter(c => c.type !== 'token')
  const num = cardNumber(text)
  if (num) {
    const exact = all.filter(c => c.id === num)
    if (exact.length) return exact
  }
  const raw = text.toUpperCase()
  const byId = /\d/.test(raw) && /^[A-Z]{1,4}\d/.test(raw) ? all.filter(c => c.id.startsWith(raw)) : []
  if (byId.length) return byId.slice(0, limit)

  const qs = words(text)
  const scored: [Card, number][] = []
  for (const c of all) {
    const name = words(c.name)
    const rest = words(`${c.id} ${c.trait ?? ''} ${c.series ?? ''} ${c.type}`)
    const hit = (pool: string[]) => (t: string) => pool.some(w => w.startsWith(t))
    if (!qs.every(t => hit(name)(t) || hit(rest)(t))) continue
    // best first: name starts with what you typed, then whole-word name matches, then partial ones
    const exact = (t: string) => name.includes(t)
    const score = (c.name.toLowerCase().startsWith(text.toLowerCase()) ? 4 : 0) + (qs.every(exact) ? 2 : qs.every(hit(name)) ? 1 : 0)
    scored.push([c, score])
  }
  return scored.sort((a, b) => b[1] - a[1] || a[0].id.localeCompare(b[0].id)).slice(0, limit).map(x => x[0])
}
