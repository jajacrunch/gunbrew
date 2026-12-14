import { describe, it, expect } from 'vitest'
import { validateDeck } from './rules'
import type { Card, DeckEntry } from './types'

const card = (id: string, colour: Card['colour'], type: Card['type'] = 'unit'): Card =>
  ({ id, name: id, colour, type, cost: 1, level: 1, set: id.slice(0, 4), imageUrl: '' })

const cards = new Map<string, Card>()
for (let i = 1; i <= 13; i++) cards.set(`GD01-${String(i).padStart(3, '0')}`, card(`GD01-${String(i).padStart(3, '0')}`, i % 2 ? 'green' : 'blue'))
cards.set('GD05-027', card('GD05-027', 'green'))
cards.set('RED-001', card('RED-001', 'red'))
cards.set('R-001', card('R-001', null, 'resource'))

// 12 cards x4 + 1 x2 = 50
const main = (): DeckEntry[] => [
  ...Array.from({ length: 12 }, (_, i) => ({ cardId: `GD01-${String(i + 1).padStart(3, '0')}`, qty: 4, zone: 'main' as const })),
  { cardId: 'GD01-013', qty: 2, zone: 'main' },
]
const res = (n = 10): DeckEntry[] => [{ cardId: 'R-001', qty: n, zone: 'resource' }]

describe('validateDeck', () => {
  it('valid 50/10 two-colour deck returns []', () => {
    expect(validateDeck([...main(), ...res()], cards)).toEqual([])
  })
  it('49 main → MAIN_SIZE', () => {
    const m = main(); m[12].qty = 1
    expect(validateDeck([...m, ...res()], cards).map(i => i.code)).toEqual(['MAIN_SIZE'])
  })
  it('no resource deck is fine', () => {
    expect(validateDeck(main(), cards)).toEqual([])
    expect(validateDeck([...main(), ...res(4)], cards)).toEqual([])
  })
  it('11 resource → RESOURCE_SIZE', () => {
    expect(validateDeck([...main(), ...res(11)], cards).map(i => i.code)).toEqual(['RESOURCE_SIZE'])
  })
  it('5 copies → COPY_LIMIT with cardId', () => {
    const m = main(); m[0].qty = 5; m[12].qty = 1
    const issues = validateDeck([...m, ...res()], cards)
    expect(issues).toEqual([expect.objectContaining({ code: 'COPY_LIMIT', cardId: 'GD01-001' })])
  })
  it('same id split across entries counts together', () => {
    const m = main(); m[12] = { cardId: 'GD01-001', qty: 1, zone: 'main' }; m.push({ cardId: 'GD01-013', qty: 1, zone: 'main' })
    expect(validateDeck([...m, ...res()], cards).map(i => i.code)).toContain('COPY_LIMIT')
  })
  it('three colours → COLOUR_LIMIT; null colour ignored', () => {
    const m = main(); m[12] = { cardId: 'RED-001', qty: 2, zone: 'main' }
    expect(validateDeck([...m, ...res()], cards).map(i => i.code)).toEqual(['COLOUR_LIMIT'])
  })
  it('resource cards are not subject to the 4-copy limit', () => {
    expect(validateDeck([...main(), ...res()], cards).find(i => i.code === 'COPY_LIMIT')).toBeUndefined()
  })
})
