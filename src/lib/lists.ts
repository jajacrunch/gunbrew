import type { CollectionItem } from './extras'
import type { Card } from './types'

// "want" is the buy-list count: `wanted` is the total you'd like to own, so the list shows what's left
export const wantQty = (i: CollectionItem) => Math.max(0, (i.wanted ?? 0) - i.owned - i.ordered)
export const setWant = (i: CollectionItem, n: number): CollectionItem => {
  const q = Math.max(0, Math.min(n, 99 - i.owned - i.ordered))
  return { ...i, wanted: q ? i.owned + i.ordered + q : 0 }
}
// you can only trade copies you own
export const tradeQty = (i: CollectionItem) => Math.max(0, Math.min(i.trade ?? 0, i.owned))
export const setTrade = (i: CollectionItem, n: number): CollectionItem => ({ ...i, trade: Math.max(0, Math.min(n, i.owned)) })

export interface ListRow { cardId: string; qty: number }
export function cardList(col: Record<string, CollectionItem>, kind: 'want' | 'trade'): ListRow[] {
  const count = kind === 'want' ? wantQty : tradeQty
  return Object.entries(col).map(([cardId, i]) => ({ cardId, qty: count(i) }))
    .filter(r => r.qty > 0).sort((a, b) => a.cardId.localeCompare(b.cardId))
}

export function listText(title: string, rows: ListRow[], cards: Map<string, Card>): string {
  return [title, ...rows.map(r => [`${r.qty}x ${r.cardId}`, cards.get(r.cardId)?.name].filter(Boolean).join(' '))].join('\n')
}
