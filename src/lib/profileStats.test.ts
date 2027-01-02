import { describe, it, expect } from 'vitest'
import { collectionValue, milestones, profileStats, setCompletion } from './profileStats'
import type { Card } from './types'

const deck = (name: string, status: 'built' | 'wishlist' = 'built') => ({ id: name, ownerId: 'me', name, status, notes: '', versions: [], visibility: 'friends' as const, shareSlug: name, entries: [], updatedAt: '' })
const b = (deckName: string, result: 'W' | 'L' | 'D', eventType = 'Shop Battle') => ({ id: Math.random().toString(), deckId: null, deckName, eventType, opponentColours: [], opponentNote: '', result, playedOn: '2026-12-12' })

describe('profileStats', () => {
  it('counts decks, cards and match record', () => {
    const s = profileStats([deck('Nu'), deck('CB'), deck('Sazabi', 'wishlist')], { A: { owned: 4, ordered: 0 }, B: { owned: 0, ordered: 2 }, C: { owned: 2, ordered: 0 } },
      [b('Nu', 'W'), b('Nu', 'W'), b('Nu', 'L'), b('Nu', 'W', 'NTC'), b('CB', 'L'), b('CB', 'D')])
    expect([s.decksBuilt, s.decksWanted, s.cardsOwned, s.uniqueOwned]).toEqual([2, 1, 6, 2])
    expect([s.w, s.l, s.d, s.matches, s.pct]).toEqual([3, 2, 1, 6, 60])
    expect(s.mostPlayed).toEqual({ name: 'Nu', games: 4 })
    expect(s.bestDeck).toEqual({ name: 'Nu', pct: 75, games: 4 })
    expect(s.favouriteEvent).toEqual({ name: 'Shop Battle', games: 5 })
  })
  it('best deck needs at least 3 decided games; empty profile is all zero', () => {
    expect(profileStats([], {}, [b('X', 'W'), b('X', 'W')]).bestDeck).toBeNull()
    const s = profileStats([], {}, [])
    expect([s.matches, s.pct, s.mostPlayed, s.favouriteEvent]).toEqual([0, 0, null, null])
  })
})

describe('profile extras', () => {
  it('finds the best matchup and the longest win streak', () => {
    const vs = (r: 'W' | 'L' | 'D', colours: ('red' | 'blue')[]) => ({ ...b('Nu', r), opponentColours: colours })
    // newest first, like the store
    const s = profileStats([], {}, [vs('W', ['blue']), vs('L', ['blue']), vs('W', ['red']), vs('W', ['red']), vs('W', ['red']), vs('L', ['blue'])])
    expect(s.bestMatchup).toEqual({ colours: ['red'], pct: 100, games: 3 })
    expect(s.bestStreak).toBe(3)
  })
  it('values the collection from shop prices, then the saved price', () => {
    const p = { id: '1', cardId: 'A', art: null, shop: 'S', priceYen: 100, seenOn: '2026-12-01', note: '' }
    const v = collectionValue({ A: { owned: 2, ordered: 0, priceYen: 999 }, B: { owned: 1, ordered: 0, priceYen: 50 }, C: { owned: 1, ordered: 0 }, D: { owned: 0, ordered: 1, priceYen: 5 } }, [p])
    expect(v).toEqual({ yen: 250, priced: 2, total: 3 })
  })
  it('works out set completion without resources', () => {
    const c = (id: string, set: string, type = 'unit') => [id, { id, set, type } as Card] as const
    const r = setCompletion(new Map([c('A', 'GD01'), c('B', 'GD01'), c('C', 'GD02'), c('R', 'GD02', 'resource')]), { A: { owned: 1, ordered: 0 } })
    expect(r).toMatchObject({ have: 1, of: 3, pct: 33, sets: [{ code: 'GD01', pct: 50 }] })
  })
  it('awards milestones', () => {
    expect(milestones({ w: 1, matches: 12, bestStreak: 4 }).filter(m => m.done).map(m => m.label)).toEqual(['First win', '10 games'])
  })
})
