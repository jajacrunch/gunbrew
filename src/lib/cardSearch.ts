import type { Card } from './types'

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9+]+/).filter(Boolean)

// "gd5-17", "GD05 017", "st7-9" → "GD05-017"
export function cardNumber(q: string): string | null {
  const m = q.trim().match(/^([a-z]{1,4})\s*-?\s*(\d{1,2})\s*[-\s]\s*(\d{1,3})$/i)
  return m ? `${m[1].toUpperCase()}${m[2].padStart(2, '0')}-${m[3].padStart(3, '0')}` : null
}

// how well a card matches what you typed (0 = not at all). Every word must start a word in the card's
// number, name, group (trait), series or type; loose numbers like gd5-17 work; name matches rank first.
export function cardMatchScore(c: Card, text: string): number {
  const t = text.trim()
  if (!t) return 1
  const num = cardNumber(t)
  if (num && c.id === num) return 10
  const raw = t.toUpperCase()
  if (/^[A-Z]{1,4}\d/.test(raw) && c.id.startsWith(raw)) return 8
  const qs = words(t)
  const name = words(c.name)
  const rest = words(`${c.id} ${c.trait ?? ''} ${c.series ?? ''} ${c.type}`)
  const hit = (pool: string[]) => (w: string) => pool.some(x => x.startsWith(w))
  if (!qs.every(w => hit(name)(w) || hit(rest)(w))) return 0
  return 1 + (c.name.toLowerCase().startsWith(t.toLowerCase()) ? 4 : 0) + (qs.every(w => name.includes(w)) ? 2 : qs.every(hit(name)) ? 1 : 0)
}

export function searchCards(cards: Iterable<Card>, q: string, limit = 40): Card[] {
  if (!q.trim()) return []
  const scored: [Card, number][] = []
  for (const c of cards) {
    if (c.type === 'token') continue
    const sc = cardMatchScore(c, q)
    if (sc) scored.push([c, sc])
  }
  const top = Math.max(0, ...scored.map(x => x[1]))
  // an exact card number shows just that card
  const keep = top >= 10 ? scored.filter(x => x[1] >= 10) : scored
  return keep.sort((a, b) => b[1] - a[1] || a[0].id.localeCompare(b[0].id)).slice(0, limit).map(x => x[0])
}
