import type { Card, DeckEntry, Zone } from './types'

export const zoneFor = (card: Card | undefined, cardId: string): Zone =>
  card?.type === 'resource' || /^(R|RP)-/.test(cardId) ? 'resource' : 'main'

export function changeQty(entries: DeckEntry[], cardId: string, zone: Zone, delta: number): DeckEntry[] {
  const i = entries.findIndex(e => e.cardId === cardId && e.zone === zone)
  if (i === -1) return delta > 0 ? [...entries, { cardId, zone, qty: delta }] : entries
  const qty = entries[i].qty + delta
  return qty <= 0 ? entries.filter((_, j) => j !== i) : entries.map((e, j) => (j === i ? { ...e, qty } : e))
}

const TYPE_ORDER = ['unit', 'pilot', 'command', 'base', 'resource', 'token', 'ex']
export function sortEntries(entries: DeckEntry[], cards: Map<string, Card>): DeckEntry[] {
  return [...entries].sort((a, b) => {
    const ca = cards.get(a.cardId), cb = cards.get(b.cardId)
    return TYPE_ORDER.indexOf(ca?.type ?? 'ex') - TYPE_ORDER.indexOf(cb?.type ?? 'ex')
      || (ca?.cost ?? 99) - (cb?.cost ?? 99) || a.cardId.localeCompare(b.cardId)
  })
}

// highest-level unit makes the best deck cover
export function coverCard(entries: DeckEntry[], cards: Map<string, Card>): string | null {
  const units = entries.filter(e => e.zone === 'main' && cards.get(e.cardId)?.type === 'unit')
  units.sort((a, b) => (cards.get(b.cardId)?.level ?? 0) - (cards.get(a.cardId)?.level ?? 0))
  return units[0]?.cardId ?? entries[0]?.cardId ?? null
}

export interface CardFilter { text: string; colours: string[]; type: string; cost: string; sets?: string[]; rarity?: string; level?: string; trait?: string }
// traits look like "(Earth Federation) (White Base Team)"
export const traitsOf = (c: Card) => [...(c.trait ?? '').matchAll(/\(([^)]+)\)/g)].map(m => m[1])

// name or number contains the text; a trait starts with it ("cb", "zeon"); or the series contains it
function matchesText(c: Card, t: string): boolean {
  if (c.id.toLowerCase().includes(t) || c.name.toLowerCase().includes(t)) return true
  if (traitsOf(c).some(tr => tr.toLowerCase().startsWith(t))) return true
  return t.length >= 3 && (c.series ?? '').toLowerCase().includes(t)
}

export function filterCards(all: Card[], f: CardFilter): Card[] {
  const t = f.text.trim().toLowerCase()
  return all.filter(c =>
    c.type !== 'token' && c.type !== 'ex' &&
    (!t || matchesText(c, t)) &&
    (f.colours.length === 0 || (c.colour && f.colours.includes(c.colour))) &&
    (!f.type || c.type === f.type) &&
    (!f.sets?.length || f.sets.includes(c.set)) &&
    (!f.rarity || c.rarity === f.rarity) &&
    (!f.level || (f.level === '8' ? (c.level ?? 0) >= 8 : c.level === Number(f.level))) &&
    (!f.trait || traitsOf(c).includes(f.trait)) &&
    (!f.cost || (f.cost === '7' ? (c.cost ?? 0) >= 7 : c.cost === Number(f.cost))))
}

// adds imported cards on top of what's in the deck
export function mergeEntries(base: DeckEntry[], add: DeckEntry[]): DeckEntry[] {
  return add.reduce((acc, e) => changeQty(acc, e.cardId, e.zone, e.qty), base)
}

// sets an exact copy count (0 removes the card)
export function setQty(entries: DeckEntry[], cardId: string, zone: DeckEntry['zone'], n: number): DeckEntry[] {
  const cur = entries.find(e => e.cardId === cardId && e.zone === zone)?.qty ?? 0
  return changeQty(entries, cardId, zone, n - cur)
}
