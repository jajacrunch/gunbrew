import { describe, it, expect } from 'vitest'
import { openPack, packPool, isShiny, PACK_SIZE } from './pack'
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
  it('gives nothing for an empty set', () => expect(openPack([])).toEqual([]))
})
