import { describe, it, expect } from 'vitest'
import { changeQty, filterCards, zoneFor, coverCard } from './deckEdit'
import type { Card } from './types'

const c = (id: string, o: Partial<Card> = {}): Card => ({ id, name: id, colour: 'green', type: 'unit', cost: 1, level: 1, set: 'GD01', imageUrl: '', ...o })

describe('deckEdit', () => {
  it('changeQty adds, increments, removes at zero', () => {
    let e = changeQty([], 'A', 'main', 1)
    e = changeQty(e, 'A', 'main', 1)
    expect(e).toEqual([{ cardId: 'A', zone: 'main', qty: 2 }])
    expect(changeQty(e, 'A', 'main', -2)).toEqual([])
    expect(changeQty([], 'A', 'main', -1)).toEqual([])
  })
  it('zoneFor sends resources to resource deck', () => {
    expect(zoneFor(c('R-001', { type: 'resource' }), 'R-001')).toBe('resource')
    expect(zoneFor(undefined, 'RP-083')).toBe('resource')
    expect(zoneFor(c('GD01-001'), 'GD01-001')).toBe('main')
  })
  it('filterCards by text (id or name), colour, type, cost 7+, hides tokens', () => {
    const all = [c('GD01-001', { name: 'Gundam', cost: 3 }), c('GD01-002', { colour: 'red', cost: 8 }), c('T-001', { type: 'token' }), c('GD01-003', { type: 'pilot' })]
    expect(filterCards(all, { text: 'gund', colours: [], type: '', cost: '' }).map(x => x.id)).toEqual(['GD01-001'])
    expect(filterCards(all, { text: '', colours: ['red'], type: '', cost: '' }).map(x => x.id)).toEqual(['GD01-002'])
    expect(filterCards(all, { text: '', colours: [], type: 'pilot', cost: '' }).map(x => x.id)).toEqual(['GD01-003'])
    expect(filterCards(all, { text: '', colours: [], type: '', cost: '7' }).map(x => x.id)).toEqual(['GD01-002'])
    expect(filterCards(all, { text: 't-001', colours: [], type: '', cost: '' })).toEqual([])
  })
  it('coverCard picks highest level unit', () => {
    const cards = new Map([['A', c('A', { level: 2 })], ['B', c('B', { level: 7 })], ['P', c('P', { type: 'pilot', level: 9 })]])
    expect(coverCard([{ cardId: 'A', qty: 4, zone: 'main' }, { cardId: 'B', qty: 1, zone: 'main' }, { cardId: 'P', qty: 1, zone: 'main' }], cards)).toBe('B')
  })
})

describe('set filter', () => {
  it('shows only cards from the chosen sets; none chosen = all', () => {
    const all = [c('GD01-001', { set: 'GD01' }), c('GD05-017', { set: 'GD05' }), c('ST01-001', { set: 'ST01' })]
    const f = { text: '', colours: [], type: '', cost: '' }
    expect(filterCards(all, { ...f, sets: ['GD05', 'ST01'] }).map(x => x.id)).toEqual(['GD05-017', 'ST01-001'])
    expect(filterCards(all, { ...f, sets: [] })).toHaveLength(3)
  })
})

describe('mergeEntries', () => {
  it('adds quantities and new cards', async () => {
    const { mergeEntries } = await import('./deckEdit')
    expect(mergeEntries([{ cardId: 'A', qty: 2, zone: 'main' }], [{ cardId: 'A', qty: 1, zone: 'main' }, { cardId: 'R-001', qty: 10, zone: 'resource' }]))
      .toEqual([{ cardId: 'A', qty: 3, zone: 'main' }, { cardId: 'R-001', qty: 10, zone: 'resource' }])
  })
})

describe('setQty', () => {
  it('sets exact copies, 0 removes', async () => {
    const { setQty } = await import('./deckEdit')
    let e = setQty([], 'A', 'main', 4)
    expect(e).toEqual([{ cardId: 'A', zone: 'main', qty: 4 }])
    e = setQty(e, 'A', 'main', 2)
    expect(e[0].qty).toBe(2)
    expect(setQty(e, 'A', 'main', 0)).toEqual([])
  })
})

describe('search by trait and series', () => {
  const all = [
    c('GD02-001', { name: 'Gundam Exia', trait: '(CB) (GN Drive)', series: 'Mobile Suit Gundam 00' }),
    c('GD01-026', { name: "Char's Zaku II", trait: '(Zeon)', series: 'Mobile Suit Gundam' }),
    c('GD03-010', { name: 'Unicorn Gundam', trait: '(Earth Federation)', series: 'Mobile Suit Gundam Unicorn' }),
  ]
  const f = (text: string) => filterCards(all, { text, colours: [], type: '', cost: '' }).map(x => x.id)
  it('matches traits by their start, case-insensitive', () => {
    expect(f('cb')).toEqual(['GD02-001'])
    expect(f('zeon')).toEqual(['GD01-026'])
    expect(f('gn')).toEqual(['GD02-001'])
  })
  it('matches series for 3+ letters', () => {
    expect(f('unicorn')).toEqual(['GD03-010'])
    expect(f('00')).toEqual(['GD02-001'])
  })
  it('traitsOf splits the trait text', async () => {
    const { traitsOf } = await import('./deckEdit')
    expect(traitsOf(all[0])).toEqual(['CB', 'GN Drive'])
  })
})

describe('rarity, level and trait filters', () => {
  it('filters each and combines', () => {
    const all = [c('A', { rarity: 'LR', level: 7, trait: '(CB)' }), c('B', { rarity: 'C', level: 2, trait: '(Zeon)' }), c('D', { rarity: 'LR', level: 9, trait: '(Zeon) (Newtype)' })]
    const f = { text: '', colours: [], type: '', cost: '' }
    expect(filterCards(all, { ...f, rarity: 'LR' }).map(x => x.id)).toEqual(['A', 'D'])
    expect(filterCards(all, { ...f, level: '8' }).map(x => x.id)).toEqual(['D'])
    expect(filterCards(all, { ...f, trait: 'Zeon', rarity: 'LR' }).map(x => x.id)).toEqual(['D'])
  })
})

describe('flexible search in filters', () => {
  const mk = (id: string, name: string, trait = '', series = ''): Card => ({ id, name, colour: 'green', type: 'unit', cost: 1, level: 1, set: id.slice(0, 4), imageUrl: '', trait, series })
  const all = [mk('EB01-013', 'Red Gundam(0085)'), mk('GD03-063', '0 Gundam', '(CB)', 'Mobile Suit Gundam 00'), mk('GD05-017', 'Nu Gundam', '(Londo Bell)'), mk('ST07-009', 'Setsuna F. Seiei', '(CB)', 'Mobile Suit Gundam 00')]
  const f = { colours: [], type: '', cost: '' }
  it('reads loose card numbers', () => {
    expect(filterCards(all, { ...f, text: 'gd5-17' }).map(c => c.id)).toEqual(['GD05-017'])
  })
  it('matches words in any order across name, group and series, best first', () => {
    expect(filterCards(all, { ...f, text: '0 gundam' })[0].id).toBe('GD03-063')
    expect(filterCards(all, { ...f, text: 'gundam nu' }).map(c => c.id)).toEqual(['GD05-017'])
    expect(filterCards(all, { ...f, text: 'cb' }).map(c => c.id).sort()).toEqual(['GD03-063', 'ST07-009'])
    expect(filterCards(all, { ...f, text: 'londo bell' }).map(c => c.id)).toEqual(['GD05-017'])
  })
})
