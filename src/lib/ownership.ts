import type { Deck, DeckEntry } from './types'
import type { CollectionItem } from './extras'

// Each deck in My decks is its own physical deck, so its cards are taken.
// A deck can only use spare copies: owned minus what your other built decks hold.

export const mainCounts = (entries: DeckEntry[]) => {
  const m = new Map<string, number>()
  for (const e of entries) if (e.zone === 'main') m.set(e.cardId, (m.get(e.cardId) ?? 0) + e.qty)
  return m
}

// copies held by My decks, leaving out one deck (the one you're looking at)
export function takenBy(decks: Pick<Deck, 'id' | 'status' | 'entries'>[], excludeId?: string): Map<string, number> {
  const taken = new Map<string, number>()
  for (const d of decks) {
    if (d.status !== 'built' || d.id === excludeId) continue
    for (const [id, n] of mainCounts(d.entries)) taken.set(id, (taken.get(id) ?? 0) + n)
  }
  return taken
}

// the collection as one deck sees it: owned counts only spare copies
export function spareView(col: Record<string, CollectionItem>, taken: Map<string, number>): Record<string, CollectionItem> {
  const out: Record<string, CollectionItem> = {}
  for (const [id, item] of Object.entries(col)) out[id] = { ...item, owned: Math.max(0, item.owned - (taken.get(id) ?? 0)) }
  return out
}

// turn changes made on the spare view back into real collection rows
export function fromView(updates: Record<string, CollectionItem>, view: Record<string, CollectionItem>, col: Record<string, CollectionItem>): Record<string, CollectionItem> {
  const out: Record<string, CollectionItem> = {}
  for (const [id, u] of Object.entries(updates)) {
    const real = col[id]?.owned ?? 0
    const seen = view[id]?.owned ?? 0
    out[id] = { ...u, owned: Math.max(0, real + u.owned - seen) }
  }
  return out
}

// cards added to a My decks deck are cards you have; cards already marked missing stay missing
export function ownAdded(prev: DeckEntry[], next: DeckEntry[], spare: Map<string, number>): Map<string, number> {
  const before = mainCounts(prev)
  const add = new Map<string, number>()
  for (const [id, n] of mainCounts(next)) {
    const p = before.get(id) ?? 0
    if (n <= p) continue
    const s = spare.get(id) ?? 0
    const missingBefore = Math.max(0, p - s)
    const extra = Math.max(0, n - s - missingBefore)
    if (extra) add.set(id, extra)
  }
  return add
}

// how many more copies this deck needs beyond your spares
export function missingFor(entries: DeckEntry[], spare: Map<string, number>): Map<string, number> {
  const out = new Map<string, number>()
  for (const [id, n] of mainCounts(entries)) { const m = n - (spare.get(id) ?? 0); if (m > 0) out.set(id, m) }
  return out
}

export function withOwnedDelta(col: Record<string, CollectionItem>, deltas: Map<string, number>): Record<string, CollectionItem> {
  const out: Record<string, CollectionItem> = {}
  for (const [id, d] of deltas) {
    if (!d) continue
    const cur = col[id] ?? { owned: 0, ordered: 0 }
    const owned = Math.max(0, cur.owned + d)
    // cards that arrive come off the ordered count first
    out[id] = { ...cur, owned, ordered: d > 0 ? Math.max(0, cur.ordered - d) : cur.ordered }
  }
  return out
}

// what you have for the deck view; nothing at all until you've marked any card as owned
export function ownedCounts(col: Record<string, CollectionItem> | null, taken: Map<string, number> = new Map()) {
  const owned = new Map(Object.entries(col ?? {}).filter(([, v]) => v.owned > 0).map(([k, v]) => [k, v.owned]))
  if (!owned.size) return undefined
  return { owned, spare: new Map([...owned].map(([k, n]) => [k, Math.max(0, n - (taken.get(k) ?? 0))])) }
}

// label for a card you don't have enough of; "Spare" when your other decks hold the copies
export function ownLabel(need: number, spare: number, owned: number): string | null {
  if (spare >= need) return null
  if (!owned) return 'Unowned'
  return `${spare < Math.min(owned, need) ? 'Spare' : 'Own'} ${spare}/${need}`
}
