import { describe, it, expect } from 'vitest'
import { openPack, packPool, isShiny, isAlt, PACK_SIZE } from './pack'
import type { Card } from './types'

const make = (id: string, rarity: string, set = 'GD01'): Card =>
  ({ id, name: id, colour: 'blue', type: 'unit', cost: 1, level: 1, set, imageUrl: '', rarity })
const many = (rarity: string, n: number) => Array.from({ length: n }, (_, i) => make(`${rarity}${i}`, rarity))
const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646

describe('pack', () => {
  const booster = [...many('C', 50), ...many('U', 36), ...many('R', 32), ...many('LR', 12)]

  it('packPool keeps only this set and pullable rarities', () => {
    const cards = new Map([make('a', 'C'), make('b', 'P'), make('c', 'R', 'GD02')].map(c => [c.id, c]))
    expect(packPool(cards, 'GD01').map(c => c.id)).toEqual(['a'])
  })
  it('always has 12 different cards with at least one rare or better, mostly commons', () => {
    let commons = 0
    for (let s = 1; s <= 200; s++) {
      const pack = openPack(booster, seeded(s))
      expect(pack).toHaveLength(PACK_SIZE)
      expect(new Set(pack.map(c => c.id)).size).toBe(PACK_SIZE)
      expect(pack.some(isShiny)).toBe(true)
      expect(isShiny(pack[PACK_SIZE - 1])).toBe(true)
      commons += pack.filter(c => c.rarity === 'C').length
    }
    expect(commons / (200 * PACK_SIZE)).toBeGreaterThan(0.5)
  })
  it('works for a small starter with only C and LR', () => {
    const pack = openPack([...many('C', 13), ...many('LR', 2)], seeded(3))
    expect(pack).toHaveLength(PACK_SIZE)
    expect(pack.some(c => c.rarity === 'LR')).toBe(true)
  })
  it('matches real boxes: 2+ Rares a pack, about 8 Legend Rares and 2 alt arts in 24 packs', () => {
    const withArts = booster.map(c => ({ ...c, arts: [{ id: `${c.id}_p1`, rarity: `${c.rarity}+`, imageUrl: 'alt' }] }))
    let lr = 0, alts = 0
    const packs = 2400
    for (let s = 1; s <= packs; s++) {
      const pack = openPack(withArts, seeded(s))
      expect(pack.filter(c => c.rarity?.startsWith('R') || c.rarity?.startsWith('LR')).length).toBeGreaterThanOrEqual(2)
      lr += pack.filter(c => c.rarity?.startsWith('LR')).length
      alts += pack.filter(isAlt).length
    }
    expect((lr / packs) * 24).toBeGreaterThan(6.5)
    expect((lr / packs) * 24).toBeLessThan(9.5)
    expect((alts / packs) * 24).toBeGreaterThan(1.2)
    expect((alts / packs) * 24).toBeLessThan(3.2)
  })
  it('gives nothing for an empty set', () => expect(openPack([])).toEqual([]))
})
