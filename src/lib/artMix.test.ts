import { describe, it, expect } from 'vitest'
import { altTotal, artCounts, setArtCount, showArt } from './artMix'

const e = { cardId: 'N', qty: 4, zone: 'main' as const }

describe('mixed art in one card', () => {
  it('1 alt art and 3 normal', () => {
    const one = setArtCount(e, 'N_p1', 1)
    expect(one).toEqual({ ...e, arts: { N_p1: 1 } })
    expect(altTotal(one)).toBe(1)
    expect(showArt(one)).toBe('N_p1')
  })
  it('two different alt arts share the copies and never go past the deck count', () => {
    let x = setArtCount(e, 'N_p1', 2)
    x = setArtCount(x, 'N_p2', 5)
    expect(artCounts(x)).toEqual({ N_p1: 2, N_p2: 2 })
    expect(setArtCount(x, 'N_p1', 0)).toEqual({ ...e, arts: { N_p2: 2 } })
  })
  it('lowering the deck count trims alt copies', () => {
    expect(artCounts({ ...e, qty: 1, arts: { N_p1: 2, N_p2: 1 } })).toEqual({ N_p1: 1 })
  })
  it('older decks with one art for every copy still read right', () => {
    expect(artCounts({ ...e, art: 'N_p1' })).toEqual({ N_p1: 4 })
    expect(setArtCount({ ...e, art: 'N_p1' }, 'N_p1', 1)).toEqual({ ...e, arts: { N_p1: 1 } })
    expect(showArt(e)).toBeUndefined()
  })
})
