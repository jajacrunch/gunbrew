import { describe, it, expect } from 'vitest'
import { mapDeckodexCard } from './cardMap'

const raw = {
  cardNumber: 'GD05-020', name: 'Nu Gundam', type: 'UNIT', color: 'Green', cost: 4, lv: 5, ap: 4, hp: 4, effect: '【Deploy】Draw 1.', trait: '(Earth Federation)', sourceTitle: 'Mobile Suit Gundam Char\'s Counterattack',
  prints: [
    { cardId: 'GD05-020_p1', setCode: 'GD05', isAltArt: true, imageUrl: 'https://img.deckodex.com/GD05-020_p1.webp' },
    { cardId: 'GD05-020', setCode: 'GD05', isAltArt: false, imageUrl: 'https://img.deckodex.com/GD05-020.webp', rarity: 'R' },
  ],
}

describe('mapDeckodexCard', () => {
  it('maps fields and prefers the non-alt print image', () => {
    expect(mapDeckodexCard(raw)).toEqual({
      id: 'GD05-020', name: 'Nu Gundam', colour: 'green', type: 'unit', cost: 4, level: 5, set: 'GD05',
      imageUrl: 'https://img.deckodex.com/GD05-020.webp',
      effect: '【Deploy】Draw 1.', ap: 4, hp: 4, trait: '(Earth Federation)', series: 'Mobile Suit Gundam Char\'s Counterattack', rarity: 'R',
      arts: [{ id: 'GD05-020_p1', rarity: '', imageUrl: 'https://img.deckodex.com/GD05-020_p1.webp' }],
    })
  })
  it.each([['RESOURCE', 'resource'], ['UNIT TOKEN', 'token'], ['UNIT・TOKEN', 'token'], ['EX BASE', 'ex'], ['EX RESOURCE', 'ex'], ['COMMAND', 'command']])(
    'type %s → %s', (t, out) => expect(mapDeckodexCard({ ...raw, type: t }).type).toBe(out))
  it('keeps link conditions, drops "-"', () => {
    expect(mapDeckodexCard({ ...raw, link: '[Amuro Ray]' }).link).toBe('[Amuro Ray]')
    expect(mapDeckodexCard({ ...raw, link: '-' }).link).toBeUndefined()
  })
  it('colour "-" → null, missing cost → null', () => {
    const c = mapDeckodexCard({ ...raw, color: '-', cost: null, lv: undefined, effect: '-', ap: undefined })
    expect([c.colour, c.cost, c.level, c.effect, c.ap]).toEqual([null, null, null, '', null])
  })
})

describe('buildSetList', () => {
  it('groups, names and counts sets that have searchable cards', async () => {
    const { buildSetList } = await import('./cardMap')
    const card = (id: string, set: string, type = 'unit') => ({ id, name: id, colour: null, type, cost: 1, level: 1, set, imageUrl: '' }) as never
    const list = buildSetList([card('a', 'GD01'), card('b', 'GD05'), card('c', 'GD05'), card('d', 'ST01'), card('e', 'R', 'resource'), card('t', 'T', 'token'), card('g', 'GD07')],
      [{ code: 'GD01', name: 'Newtype Rising', type: 'booster' }, { code: 'GD05', name: 'Freedom Ascension', type: 'booster' }, { code: 'ST01', name: 'Heroic Beginnings', type: 'starter' }])
    expect(list.map(s => [s.code, s.name, s.group, s.count])).toEqual([
      ['GD07', 'GD07', 'booster', 1], ['GD05', 'Freedom Ascension', 'booster', 2], ['GD01', 'Newtype Rising', 'booster', 1],
      ['ST01', 'Heroic Beginnings', 'starter', 1], ['R', 'Resources', 'other', 1]])
  })
})
