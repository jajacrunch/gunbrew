import { describe, it, expect } from 'vitest'
import { profileStats } from './profileStats'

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
