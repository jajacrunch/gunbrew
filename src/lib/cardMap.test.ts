import { describe, it, expect } from 'vitest'
import { mapDeckodexCard } from './cardMap'

const raw = {
  cardNumber: 'GD05-020', name: 'Nu Gundam', type: 'UNIT', color: 'Green', cost: 4, lv: 5, ap: 4, hp: 4, effect: '【Deploy】Draw 1.', trait: '(Earth Federation)',
  prints: [
    { cardId: 'GD05-020_p1', setCode: 'GD05', isAltArt: true, imageUrl: 'https://img.deckodex.com/GD05-020_p1.webp' },
    { cardId: 'GD05-020', setCode: 'GD05', isAltArt: false, imageUrl: 'https://img.deckodex.com/GD05-020.webp' },
  ],
}

describe('mapDeckodexCard', () => {
  it('maps fields and prefers the non-alt print image', () => {
    expect(mapDeckodexCard(raw)).toEqual({
      id: 'GD05-020', name: 'Nu Gundam', colour: 'green', type: 'unit', cost: 4, level: 5, set: 'GD05',
      imageUrl: 'https://img.deckodex.com/GD05-020.webp',
      effect: '【Deploy】Draw 1.', ap: 4, hp: 4, trait: '(Earth Federation)',
    })
  })
  it.each([['RESOURCE', 'resource'], ['UNIT TOKEN', 'token'], ['UNIT・TOKEN', 'token'], ['EX BASE', 'ex'], ['EX RESOURCE', 'ex'], ['COMMAND', 'command']])(
    'type %s → %s', (t, out) => expect(mapDeckodexCard({ ...raw, type: t }).type).toBe(out))
  it('colour "-" → null, missing cost → null', () => {
    const c = mapDeckodexCard({ ...raw, color: '-', cost: null, lv: undefined, effect: '-', ap: undefined })
    expect([c.colour, c.cost, c.level, c.effect, c.ap]).toEqual([null, null, null, '', null])
  })
})
