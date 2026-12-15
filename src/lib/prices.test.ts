import { describe, it, expect } from 'vitest'
import { cardVersions, versionLabel, latestByShop, summarise, verdict, type PriceEntry } from './prices'
import { searchCards, cardNumber } from './cardSearch'
import type { Card } from './types'

const nu: Card = { id: 'GD05-017', name: 'Nu Gundam', colour: 'green', type: 'unit', cost: 5, level: 6, set: 'GD05', imageUrl: 'n.webp', rarity: 'LR', trait: '(Earth Federation) (Londo Bell)', series: "Char's Counterattack",
  arts: [{ id: 'GD05-017_p1', rarity: 'LR+', imageUrl: 'p1.webp' }, { id: 'GD05-017_p2', rarity: 'LR++', imageUrl: 'p2.webp' }] }
const show: Card = { id: 'GD01-100', name: 'A Show of Resolve', colour: 'blue', type: 'command', cost: 3, level: 4, set: 'GD01', imageUrl: 's.webp', rarity: 'U',
  arts: [{ id: 'GD01-100_p1', rarity: 'U+', imageUrl: 'a' }, { id: 'GD01-100_p3', rarity: 'U+', imageUrl: 'b' }] }
const setsuna: Card = { id: 'ST07-009', name: 'Setsuna F. Seiei', colour: 'purple', type: 'pilot', cost: 1, level: 4, set: 'ST07', imageUrl: 'x', rarity: 'C', trait: '(CB)', series: 'Mobile Suit Gundam 00' }

const e = (shop: string, priceYen: number, seenOn = '2026-12-14', art: string | null = 'GD05-017_p1', id = shop + priceYen): PriceEntry =>
  ({ id, cardId: 'GD05-017', art, shop, priceYen, seenOn, note: '' })

describe('versions', () => {
  it('lists normal first, then each alt art as AA', () => {
    expect(cardVersions(nu).map(v => [v.art, v.label, v.rarity])).toEqual([[null, 'Normal', 'LR'], ['GD05-017_p1', 'AA', 'LR+'], ['GD05-017_p2', 'AA', 'LR++']])
  })
  it('numbers alt arts that share a rarity', () => {
    expect(cardVersions(show).map(v => v.label)).toEqual(['Normal', 'AA 1', 'AA 2'])
    expect(versionLabel(show, 'GD01-100_p3')).toBe('AA 2 · U+')
    expect(versionLabel(nu, null)).toBe('Normal · LR')
  })
})

describe('prices', () => {
  it('keeps only the newest price per shop, cheapest first', () => {
    const list = latestByShop([e('Kirin', 3000, '2026-12-01'), e('kirin ', 2780, '2026-12-14'), e('Opp Kirin', 2900)])
    expect(list.map(x => [x.shop.trim(), x.priceYen])).toEqual([['kirin', 2780], ['Opp Kirin', 2900]])
  })
  it('groups by card version, never mixing normal and AA', () => {
    const s = summarise([e('Kirin', 2780), e('Opp', 3000), e('Kirin', 900, '2026-12-14', null)])
    expect(s).toHaveLength(2)
    const aa = s.find(x => x.art === 'GD05-017_p1')!
    expect([aa.best.priceYen, aa.gap]).toEqual([2780, 220])
  })
  it('verdict compares with the best other shop', () => {
    const known = [e('Kirin', 2780), e('Opp', 3000)]
    expect(verdict(2500, 'Mandarake', known)).toMatchObject({ kind: 'best', diff: 280 })
    expect(verdict(2850, 'Opp', known)).toMatchObject({ kind: 'close', diff: 70 })
    expect(verdict(4000, 'Opp', known)).toMatchObject({ kind: 'over', diff: 1220 })
    expect(verdict(2000, 'Kirin', [e('Kirin', 2780)]).kind).toBe('none')
  })
})

describe('card search', () => {
  const all = [nu, show, setsuna]
  it('reads loose card numbers', () => {
    expect(cardNumber('gd5-17')).toBe('GD05-017')
    expect(cardNumber('GD05 017')).toBe('GD05-017')
    expect(cardNumber('st7-9')).toBe('ST07-009')
    expect(cardNumber('nu')).toBeNull()
    expect(searchCards(all, 'gd5-17')[0].id).toBe('GD05-017')
  })
  it('finds by name, group or series', () => {
    expect(searchCards(all, 'show').map(c => c.id)).toEqual(['GD01-100'])
    expect(searchCards(all, 'londo bell').map(c => c.id)).toEqual(['GD05-017'])
    expect(searchCards(all, 'cb').map(c => c.id)).toEqual(['ST07-009'])
    expect(searchCards(all, '00').map(c => c.id)).toEqual(['ST07-009'])
    expect(searchCards(all, 'setsuna pilot').map(c => c.id)).toEqual(['ST07-009'])
    const zero: Card = { ...setsuna, id: 'GD03-063', name: '0 Gundam', type: 'unit' }, red: Card = { ...setsuna, id: 'EB01-013', name: 'Red Gundam(0085)', type: 'unit' }
    expect(searchCards([red, zero], '0 gundam')[0].id).toBe('GD03-063')
  })
})

import { distance, yourShopsNear } from './places'
describe('shops near you', () => {
  const kirin = { lat: 35.6595, lng: 139.7005 }
  it('measures metres', () => {
    expect(Math.round(distance(kirin, { lat: 35.6604, lng: 139.7005 }))).toBe(100)
  })
  it('suggests your shops nearest first, once each', () => {
    const p = (shop: string, lat: number, lng: number): PriceEntry => ({ id: shop + lat, cardId: 'X', art: null, shop, priceYen: 1, seenOn: '2026-12-14', note: '', lat, lng })
    const list = yourShopsNear([p('Kirin', 35.6595, 139.7005), p('kirin', 35.66, 139.7005), p('Opp Kirin', 35.6597, 139.7006), p('Far', 35.7, 139.8)], kirin)
    expect(list.map(s => s.name)).toEqual(['Kirin', 'Opp Kirin'])
  })
})

import { splitArt, withVariant, variantsOf, versionOf } from './prices'
describe('your own versions', () => {
  it('stores a named version on top of a picture', () => {
    expect(withVariant('GD03-063_p2', 'No logo', 'GD03-063')).toBe('GD03-063_p2~No logo')
    expect(withVariant(null, 'Promo', 'GD03-063')).toBe('GD03-063~Promo')
    expect(withVariant('GD03-063_p2', '  ', 'GD03-063')).toBe('GD03-063_p2')
    expect(splitArt('GD03-063_p2~No logo')).toEqual({ base: 'GD03-063_p2', variant: 'No logo' })
  })
  it('labels it with the picture it belongs to', () => {
    expect(versionLabel(nu, 'GD05-017_p1~No logo')).toBe('AA · No logo · LR+')
    expect(versionLabel(nu, 'GD05-017~Promo')).toBe('Normal · Promo · LR')
    expect(versionOf(nu, 'GD05-017_p1~No logo')?.imageUrl).toBe('p1.webp')
  })
  it('lists names used per picture', () => {
    const ps = [{ cardId: 'GD05-017', art: 'GD05-017_p1~No logo' }, { cardId: 'GD05-017', art: 'GD05-017~Promo' }, { cardId: 'GD05-017', art: 'GD05-017_p1' }]
    expect(variantsOf(ps, 'GD05-017', 'GD05-017_p1')).toEqual(['No logo'])
    expect(variantsOf(ps, 'GD05-017', null)).toEqual(['Promo'])
  })
})

import { missingArtIds, customId, customName, isCustom } from './prices'
describe('missing alt arts and unlisted cards', () => {
  const zero: Card = { ...setsuna, id: 'GD03-063', name: '0 Gundam', imageUrl: 'https://img.x/GD03-063.webp', arts: [{ id: 'GD03-063_p2', rarity: 'C+', imageUrl: 'p2' }] }
  it('looks for gaps and a couple beyond', () => {
    expect(missingArtIds(zero)).toEqual(['GD03-063_p1', 'GD03-063_p3', 'GD03-063_p4', 'GD03-063_p5'])
    expect(missingArtIds({ ...zero, arts: [] })).toEqual(['GD03-063_p1', 'GD03-063_p2', 'GD03-063_p3', 'GD03-063_p4'])
  })
  it('shows a found art in order with its picture', () => {
    expect(cardVersions(zero, ['GD03-063_p1']).map(v => [v.art, v.label, v.imageUrl])).toEqual([[null, 'Normal', 'https://img.x/GD03-063.webp'], ['GD03-063_p1', 'Promo or AA', 'https://www.gundam-gcg.com/en/images/cards/card/GD03-063_p1.webp'], ['GD03-063_p2', 'AA', 'p2']])
    expect(versionLabel(zero, 'GD03-063_p1~No logo')).toBe('Promo or AA · No logo')
  })
  it('keeps cards that are not in the list', () => {
    const id = customId('  Miku   EX resource ')
    expect([id, isCustom(id), customName(id)]).toEqual(['X:Miku EX resource', true, 'Miku EX resource'])
  })
})
