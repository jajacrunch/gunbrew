import { describe, it, expect } from 'vitest'
import { costCurve, colourSplit, typeBreakdown, drawHand, missingCards } from './stats'
import { SEED_ENTRIES, SEED_COLLECTION } from '../data/seed'
import type { Card } from './types'

const cards = new Map<string, Card>([
  ['A', { id: 'A', name: 'A', colour: 'green', type: 'unit', cost: 2, level: 3, set: 'GD01', imageUrl: '' }],
  ['B', { id: 'B', name: 'B', colour: 'blue', type: 'pilot', cost: 9, level: 5, set: 'GD01', imageUrl: '' }],
])
const entries = [{ cardId: 'A', qty: 4, zone: 'main' as const }, { cardId: 'B', qty: 2, zone: 'main' as const }, { cardId: 'R', qty: 10, zone: 'resource' as const }]

// deterministic rng
const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646

describe('stats', () => {
  it('costCurve buckets 7+ and ignores resource deck', () => {
    expect(costCurve(entries, cards)).toEqual({ 2: 4, 7: 2 })
  })
  it('colourSplit and typeBreakdown count main deck copies', () => {
    expect(colourSplit(entries, cards)).toEqual({ green: 4, blue: 2 })
    expect(typeBreakdown(entries, cards)).toEqual({ unit: 4, pilot: 2 })
  })
  it('drawHand returns 5 main-deck ids within copy counts', () => {
    for (let s = 1; s < 50; s++) {
      const hand = drawHand(SEED_ENTRIES, 5, seeded(s))
      expect(hand).toHaveLength(5)
      const counts: Record<string, number> = {}
      for (const id of hand) counts[id] = (counts[id] ?? 0) + 1
      for (const [id, n] of Object.entries(counts)) {
        const e = SEED_ENTRIES.find(x => x.cardId === id && x.zone === 'main')!
        expect(n).toBeLessThanOrEqual(e.qty)
      }
    }
  })
  it('missingCards on seed deck matches the to-buy list (ordered counts as not owned)', () => {
    const owned = new Map(Object.entries(SEED_COLLECTION).map(([k, v]) => [k, v.owned]))
    const main = SEED_ENTRIES.filter(e => e.zone === 'main')
    const missing = Object.fromEntries(missingCards(main, owned).map(e => [e.cardId, e.qty]))
    expect(missing).toEqual({ 'GD05-027': 2, 'ST03-008': 4, 'GD05-085': 4, 'GD05-019': 3, 'GD05-020': 1, 'GD05-017': 3 })
  })
  it('missingCards with empty collection returns the full deck', () => {
    expect(missingCards(entries, new Map())).toEqual(entries)
  })
})
