import { cardMatchScore } from './cardSearch'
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

export const ALT_RARITIES = ['C+', 'U+', 'R+', 'LR+', 'LR++']
// 'AA' means any alternate art
export const hasRarity = (c: Card, r: string) => r === 'AA' ? !!c.arts?.length : c.rarity === r || !!c.arts?.some(a => a.rarity === r)
// picture to show: a chosen art, else the first art of a searched alt rarity, else the normal one
export function artUrl(c: Card | undefined, art?: string, rarity?: string): string | undefined {
  if (!c) return undefined
  const a = art ? c.arts?.find(x => x.id === art) : rarity && rarity !== c.rarity ? c.arts?.find(x => rarity === 'AA' || x.rarity === rarity) : undefined
  // an art the card list is missing (found on Bandai's image server)
  if (!a && art && art.startsWith(`${c.id}_p`)) return `https://www.gundam-gcg.com/en/images/cards/card/${art}.webp`
  return a?.imageUrl ?? c.imageUrl
}

// filters plus the same flexible text search as the Prices tab (best matches first)
export function filterCards(all: Card[], f: CardFilter): Card[] {
  const t = f.text.trim().toLowerCase()
  const score = new Map<Card, number>()
  const out = all.filter(c =>
    c.type !== 'token' && c.type !== 'ex' &&
    (!t || (() => { const s = cardMatchScore(c, t) || (matchesText(c, t) ? 0.5 : 0); if (s) score.set(c, s); return s > 0 })()) &&
    (f.colours.length === 0 || (c.colour && f.colours.includes(c.colour))) &&
    (!f.type || c.type === f.type) &&
    (!f.sets?.length || f.sets.includes(c.set)) &&
    (!f.rarity || hasRarity(c, f.rarity)) &&
    (!f.level || (f.level === '8' ? (c.level ?? 0) >= 8 : c.level === Number(f.level))) &&
    (!f.trait || traitsOf(c).includes(f.trait)) &&
    (!f.cost || (f.cost === '7' ? (c.cost ?? 0) >= 7 : c.cost === Number(f.cost))))
  if (!t) return out
  const top = Math.max(0, ...out.map(c => score.get(c) ?? 0))
  return (top >= 10 ? out.filter(c => (score.get(c) ?? 0) >= 10) : out).sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0))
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
