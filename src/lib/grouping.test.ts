import { describe, it, expect } from 'vitest'
import { groupEntries, sortBy } from './grouping'
import type { Card, DeckEntry } from './types'

const card = (id: string, type: Card['type'], cost: number, level: number, name = id): Card => ({ id, name, colour: 'green', type, cost, level, set: 'GD01', imageUrl: '' })
const cards = new Map([card('U1', 'unit', 3, 4, 'Zaku'), card('U2', 'unit', 1, 2, 'Gouf'), card('P1', 'pilot', 1, 5, 'Amuro'), card('C1', 'command', 2, 3, 'Beam')].map(c => [c.id, c]))
const deck: DeckEntry[] = [{ cardId: 'U1', qty: 4, zone: 'main' }, { cardId: 'P1', qty: 2, zone: 'main' }, { cardId: 'U2', qty: 3, zone: 'main' }, { cardId: 'C1', qty: 1, zone: 'main' }]

describe('grouping', () => {
  it('groups by type in game order with counts, sorted inside', () => {
    expect(groupEntries(deck, cards, 'type', 'cost').map(g => [g.label, g.count, g.entries.map(e => e.cardId)]))
      .toEqual([['Units', 7, ['U2', 'U1']], ['Pilots', 2, ['P1']], ['Commands', 1, ['C1']]])
  })
  it('sorts by level and name', () => {
    expect(sortBy(deck, cards, 'level').map(e => e.cardId)).toEqual(['U2', 'C1', 'U1', 'P1'])
    expect(sortBy(deck, cards, 'name').map(e => e.cardId)).toEqual(['P1', 'C1', 'U2', 'U1'])
  })
  it('no grouping → one group; empty → none', () => {
    expect(groupEntries(deck, cards, 'none', 'cost')[0].count).toBe(10)
    expect(groupEntries([], cards, 'none', 'cost')).toEqual([])
  })
})
