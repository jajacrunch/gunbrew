import type { Battle } from '../data/store'
import type { Deck } from './types'
import type { CollectionItem } from './extras'
import { winRates } from './extras'

export interface ProfileStats {
  decksBuilt: number; decksWanted: number; cardsOwned: number; uniqueOwned: number
  w: number; l: number; d: number; pct: number; matches: number
  mostPlayed: { name: string; games: number } | null
  bestDeck: { name: string; pct: number; games: number } | null
  favouriteEvent: { name: string; games: number } | null
}

const MIN_GAMES_FOR_BEST = 3

export function profileStats(decks: Deck[], col: Record<string, CollectionItem>, battles: Battle[]): ProfileStats {
  const owned = Object.values(col).filter(c => c.owned > 0)
  const r = winRates(battles)
  const all = Object.values(r.byDeck).reduce((a, x) => ({ w: a.w + x.w, l: a.l + x.l, d: a.d + x.d }), { w: 0, l: 0, d: 0 })
  const games = (x: { w: number; l: number; d: number }) => x.w + x.l + x.d
  const byDeck = Object.entries(r.byDeck)
  const most = [...byDeck].sort((a, b) => games(b[1]) - games(a[1]))[0]
  const best = byDeck.filter(([, x]) => x.w + x.l >= MIN_GAMES_FOR_BEST).sort((a, b) => b[1].pct - a[1].pct || games(b[1]) - games(a[1]))[0]
  const events = new Map<string, number>()
  for (const b of battles) events.set(b.eventType, (events.get(b.eventType) ?? 0) + 1)
  const fav = [...events].sort((a, b) => b[1] - a[1])[0]
  return {
    decksBuilt: decks.filter(d => d.status !== 'wishlist').length,
    decksWanted: decks.filter(d => d.status === 'wishlist').length,
    cardsOwned: owned.reduce((n, c) => n + c.owned, 0),
    uniqueOwned: owned.length,
    ...all, matches: games(all), pct: all.w + all.l ? Math.round((100 * all.w) / (all.w + all.l)) : 0,
    mostPlayed: most ? { name: most[0], games: games(most[1]) } : null,
    bestDeck: best ? { name: best[0], pct: best[1].pct, games: games(best[1]) } : null,
    favouriteEvent: fav ? { name: fav[0], games: fav[1] } : null,
  }
}
