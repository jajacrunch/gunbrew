import type { Card, DeckEntry } from './types'
import type { CollectionItem } from './extras'

export interface BuyRow { cardId: string; need: number; owned: number; ordered: number; toBuy: number; priceYen: number | null; priceFrom: 'you' | 'yyt' | null }
export interface BuyList { rows: BuyRow[]; cardsToBuy: number; totalYen: number; unpriced: number; onOrder: number }

// market: YUYU-TEI's cheapest price per card, used when you haven't set your own
export function buyList(entries: DeckEntry[], col: Record<string, CollectionItem>, market?: Map<string, number>): BuyList {
  const need = new Map<string, number>()
  for (const e of entries) if (e.zone === 'main') need.set(e.cardId, (need.get(e.cardId) ?? 0) + e.qty)
  const rows: BuyRow[] = []
  let onOrder = 0
  for (const [cardId, n] of need) {
    const { owned = 0, ordered = 0, priceYen = null } = col[cardId] ?? {}
    onOrder += Math.min(ordered, Math.max(0, n - owned))
    const toBuy = Math.max(0, n - owned - ordered)
    const m = market?.get(cardId) ?? null
    const price = priceYen ?? m
    if (toBuy > 0) rows.push({ cardId, need: n, owned, ordered, toBuy, priceYen: price, priceFrom: priceYen != null ? 'you' : m != null ? 'yyt' : null })
  }
  rows.sort((a, b) => a.cardId.localeCompare(b.cardId))
  return {
    rows,
    cardsToBuy: rows.reduce((s, r) => s + r.toBuy, 0),
    totalYen: rows.reduce((s, r) => s + (r.priceYen ?? 0) * r.toBuy, 0),
    unpriced: rows.filter(r => r.priceYen == null).reduce((s, r) => s + r.toBuy, 0),
    onOrder,
  }
}

const yen = (n: number) => `¥${n.toLocaleString('en-US')}`

export function buyListText(deckName: string, list: BuyList, cards: Map<string, Card>): string {
  const lines = list.rows.map(r => [`${r.toBuy}x ${r.cardId}`, cards.get(r.cardId)?.name, r.priceYen != null ? `${yen(r.priceYen)} each` : ''].filter(Boolean).join(' '))
  const missing = list.unpriced ? ` (${list.unpriced} card${list.unpriced === 1 ? '' : 's'} without a price)` : ''
  return `Buy list: ${deckName}\n${lines.join('\n')}\n\n${list.cardsToBuy} cards, ${yen(list.totalYen)}${missing}`
}

export function orderAll(list: BuyList, col: Record<string, CollectionItem>): Record<string, CollectionItem> {
  const out: Record<string, CollectionItem> = {}
  for (const r of list.rows) {
    const cur = col[r.cardId] ?? { owned: 0, ordered: 0 }
    out[r.cardId] = { ...cur, ordered: cur.ordered + r.toBuy }
  }
  return out
}

export { yen }

// "I already have this deck": owned goes up to what the deck needs (never down)
export function ownAll(entries: DeckEntry[], col: Record<string, CollectionItem>): Record<string, CollectionItem> {
  const need = new Map<string, number>()
  for (const e of entries) if (e.zone === 'main') need.set(e.cardId, (need.get(e.cardId) ?? 0) + e.qty)
  const out: Record<string, CollectionItem> = {}
  for (const [cardId, n] of need) {
    const cur = col[cardId] ?? { owned: 0, ordered: 0 }
    if (cur.owned < n) out[cardId] = { ...cur, owned: n, ordered: Math.max(0, cur.ordered - (n - cur.owned)) }
  }
  return out
}
