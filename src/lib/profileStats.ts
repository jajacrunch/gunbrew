import type { Battle } from '../data/store'
import type { Card, Deck } from './types'
import { latestByShop, type PriceEntry } from './prices'
import type { CollectionItem } from './extras'
import { winRates } from './extras'

export interface ProfileStats {
  decksBuilt: number; decksWanted: number; cardsOwned: number; uniqueOwned: number
  w: number; l: number; d: number; pct: number; matches: number
  mostPlayed: { name: string; games: number } | null
  bestDeck: { name: string; pct: number; games: number } | null
  favouriteEvent: { name: string; games: number } | null
  bestMatchup: { colours: string[]; pct: number; games: number } | null
  bestStreak: number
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
  const matchup = Object.entries(r.byMatchup).filter(([k, x]) => k !== 'unknown' && x.w > 0 && x.w + x.l >= MIN_GAMES_FOR_BEST)
    .sort((a, b) => b[1].pct - a[1].pct || games(b[1]) - games(a[1]))[0]
  // the log comes newest first
  let run = 0, bestStreak = 0
  for (let i = battles.length - 1; i >= 0; i--) { run = battles[i].result === 'W' ? run + 1 : 0; bestStreak = Math.max(bestStreak, run) }
  return {
    decksBuilt: decks.filter(d => d.status !== 'wishlist').length,
    decksWanted: decks.filter(d => d.status === 'wishlist').length,
    cardsOwned: owned.reduce((n, c) => n + c.owned, 0),
    uniqueOwned: owned.length,
    ...all, matches: games(all), pct: all.w + all.l ? Math.round((100 * all.w) / (all.w + all.l)) : 0,
    mostPlayed: most ? { name: most[0], games: games(most[1]) } : null,
    bestDeck: best ? { name: best[0], pct: best[1].pct, games: games(best[1]) } : null,
    favouriteEvent: fav ? { name: fav[0], games: fav[1] } : null,
    bestMatchup: matchup ? { colours: matchup[0].split('-'), pct: matchup[1].pct, games: games(matchup[1]) } : null,
    bestStreak,
  }
}

// cheapest of each shop's latest price for the normal version, else the price saved on the card
export function collectionValue(col: Record<string, CollectionItem>, prices: PriceEntry[]) {
  let yen = 0, priced = 0, total = 0
  for (const [id, item] of Object.entries(col)) {
    if (item.owned <= 0) continue
    total++
    const each = latestByShop(prices.filter(p => p.cardId === id && p.art === null))[0]?.priceYen ?? item.priceYen
    if (each != null) { priced++; yen += each * item.owned }
  }
  return { yen, priced, total }
}

// different cards owned out of each set's deck cards
export function setCompletion(cards: Map<string, Card>, col: Record<string, CollectionItem>) {
  const sets = new Map<string, { have: number; of: number }>()
  for (const c of cards.values()) {
    if (c.type === 'token' || c.type === 'ex' || c.type === 'resource') continue
    const s = sets.get(c.set) ?? { have: 0, of: 0 }
    s.of++
    if ((col[c.id]?.owned ?? 0) > 0) s.have++
    sets.set(c.set, s)
  }
  const pct = (have: number, of: number) => (of ? Math.floor((100 * have) / of) : 0)
  const list = [...sets].map(([code, s]) => ({ code, ...s, pct: pct(s.have, s.of) }))
  const have = list.reduce((n, s) => n + s.have, 0), of = list.reduce((n, s) => n + s.of, 0)
  return { have, of, pct: pct(have, of), sets: list.filter(s => s.have > 0).sort((a, b) => b.pct - a.pct || a.code.localeCompare(b.code)) }
}

export function milestones(s: Pick<ProfileStats, 'w' | 'matches' | 'bestStreak'>) {
  const m = (label: string, have: number, need: number) => ({ label, have: Math.min(have, need), need, done: have >= need })
  return [m('First win', s.w, 1), m('10 games', s.matches, 10), m('50 games', s.matches, 50), m('100 games', s.matches, 100), m('5-win streak', s.bestStreak, 5)]
}
