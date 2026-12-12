import { describe, it, expect } from 'vitest'
import { artUrl, filterCards, hasRarity } from './deckEdit'
import { mapDeckodexCard } from './cardMap'
import type { Card } from './types'

const nu: Card = { id: 'GD01-001', name: 'Nu', colour: 'blue', type: 'unit', cost: 5, level: 6, set: 'GD01', imageUrl: 'base.webp', rarity: 'LR',
  arts: [{ id: 'GD01-001_p1', rarity: 'LR+', imageUrl: 'p1.webp' }, { id: 'GD01-001_p2', rarity: 'LR++', imageUrl: 'p2.webp' }] }
const plain: Card = { ...nu, id: 'GD01-002', arts: undefined }

describe('alt art', () => {
  it('keeps alt prints as versions of one card', () => {
    const c = mapDeckodexCard({ cardNumber: 'X-1', name: 'X', type: 'UNIT', color: 'Blue', prints: [
      { cardId: 'X-1', rarity: 'R', imageUrl: 'a', isAltArt: false }, { cardId: 'X-1_p1', rarity: 'R+', imageUrl: 'b', isAltArt: true }, { cardId: 'X-1_p1', rarity: 'R+', imageUrl: 'b', isAltArt: true }] })
    expect(c.rarity).toBe('R')
    expect(c.arts).toEqual([{ id: 'X-1_p1', rarity: 'R+', imageUrl: 'b' }])
  })
  it('rarity filter finds alt rarities and any alt art', () => {
    expect(hasRarity(nu, 'LR++')).toBe(true)
    expect(hasRarity(plain, 'AA')).toBe(false)
    const f = { text: '', colours: [], type: '', cost: '' }
    expect(filterCards([nu, plain], { ...f, rarity: 'AA' }).map(c => c.id)).toEqual(['GD01-001'])
  })
  it('shows the chosen art, or the searched alt rarity', () => {
    expect(artUrl(nu, 'GD01-001_p2')).toBe('p2.webp')
    expect(artUrl(nu)).toBe('base.webp')
    expect(artUrl(nu, undefined, 'LR+')).toBe('p1.webp')
    expect(artUrl(nu, undefined, 'LR')).toBe('base.webp')
    expect(artUrl(nu, 'gone')).toBe('base.webp')
  })
})
