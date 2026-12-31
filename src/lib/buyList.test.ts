import { describe, it, expect } from 'vitest'
import { buyList, buyListText, orderAll } from './buyList'
import type { Card, DeckEntry } from './types'

const cards = new Map<string, Card>([
  ['A', { id: 'A', name: 'Jegan', colour: 'green', type: 'unit', cost: 1, level: 2, set: 'GD05', imageUrl: '' }],
  ['B', { id: 'B', name: 'Nu Gundam', colour: 'green', type: 'unit', cost: 5, level: 7, set: 'GD05', imageUrl: '' }],
])
const deck: DeckEntry[] = [
  { cardId: 'A', qty: 4, zone: 'main' }, { cardId: 'B', qty: 4, zone: 'main' }, { cardId: 'C', qty: 2, zone: 'main' }, { cardId: 'R-001', qty: 10, zone: 'resource' },
]

describe('buyList', () => {
  const col = { A: { owned: 2, ordered: 0, priceYen: 30 }, B: { owned: 1, ordered: 3, priceYen: 480 }, C: { owned: 0, ordered: 0 } }
  const r = buyList(deck, col)
  it('lists main deck cards still to buy, ordered ones excluded from toBuy', () => {
    expect(r.rows.map(x => [x.cardId, x.toBuy])).toEqual([['A', 2], ['C', 2]])
    expect(r.onOrder).toBe(3)
  })
  it('totals known prices and counts unpriced cards', () => {
    expect(r.totalYen).toBe(60)
    expect(r.cardsToBuy).toBe(4)
    expect(r.unpriced).toBe(2)
  })
  it('empty collection → whole main deck', () => {
    expect(buyList(deck, {}).cardsToBuy).toBe(10)
  })
  it('text list for sending to a shop', () => {
    expect(buyListText('Nu', r, cards)).toBe('Buy list: Nu\n2x A Jegan ¥30 each\n2x C\n\n4 cards, ¥60 (2 cards without a price)')
  })
  it('orderAll moves every toBuy into ordered and keeps prices', () => {
    expect(orderAll(r, col)).toEqual({ A: { owned: 2, ordered: 2, priceYen: 30 }, C: { owned: 0, ordered: 2 } })
  })
})

describe('ownAll', () => {
  it('raises owned to what the deck needs, uses up matching orders, never lowers', async () => {
    const { ownAll } = await import('./buyList')
    const col = { A: { owned: 2, ordered: 1, priceYen: 30 }, B: { owned: 6, ordered: 0 } }
    expect(ownAll(deck, col)).toEqual({ A: { owned: 4, ordered: 0, priceYen: 30 }, C: { owned: 2, ordered: 0 } })
  })
})

describe('YUYU-TEI prices fill gaps', () => {
  it('your own price wins; otherwise the YUYU-TEI price is used and marked', async () => {
    const { buyList } = await import('./buyList')
    const entries = [{ cardId: 'A', qty: 2, zone: 'main' as const }, { cardId: 'B', qty: 1, zone: 'main' as const }, { cardId: 'C', qty: 1, zone: 'main' as const }]
    const l = buyList(entries, { A: { owned: 0, ordered: 0, priceYen: 100 } }, new Map([['A', 50], ['B', 80]]))
    expect(l.rows.map(r => [r.cardId, r.priceYen, r.priceFrom])).toEqual([['A', 100, 'you'], ['B', 80, 'yyt'], ['C', null, null]])
    expect(l.totalYen).toBe(280)
    expect(l.unpriced).toBe(1)
  })
})
