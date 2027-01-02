import { describe, expect, it } from 'vitest'
import { costCurve, gridLayout, groupMain } from './deckImage'
import type { Card, DeckEntry } from './types'

const card = (id: string, type: Card['type'], cost: number): Card => ({ id, name: id, type, cost, level: 1, colour: 'blue', set: 'GD01', imageUrl: '' })
const cards = new Map([card('GD01-001', 'unit', 5), card('GD01-002', 'unit', 1), card('GD01-003', 'pilot', 9)].map(c => [c.id, c]))
const entries: DeckEntry[] = [...cards.keys()].map(cardId => ({ cardId, qty: 4, zone: 'main' }))

describe('deck image', () => {
  it('groups by type and sorts by cost', () => {
    expect(groupMain(entries, cards).map(g => [g.label, g.total, g.items.map(e => e.cardId)])).toEqual([
      ['Units', 8, ['GD01-002', 'GD01-001']], ['Pilots', 4, ['GD01-003']],
    ])
  })
  it('counts the cost curve with 7+ together', () => {
    expect(costCurve(entries, cards)).toEqual([0, 4, 0, 0, 0, 4, 0, 4])
  })
  it('puts small groups side by side', () => {
    const { cols, at } = gridLayout([9, 2, 2], 1000, 950)
    expect(cols).toBeGreaterThanOrEqual(4)
    expect(at[2].y).toBe(at[1].y)
    expect(at[2].col).toBe(2)
  })
  it('fits even a 50-card singleton deck', () => {
    for (const sizes of [[4, 2], [14, 6, 4, 2], [35, 8, 5, 2], [50]]) expect(gridLayout(sizes, 1000, 950).total).toBeLessThanOrEqual(950)
  })
})
