import type { MetaEvent } from '../data/store'
import { matchupKey } from './extras'

export interface Archetype { name: string; slug: string; tier: string; deckCount: number; metaSharePct: number; firstPlaceCount: number; top8Count: number; avgPlacing: number; colors: string[]; url: string }
export interface MetaSnapshot { format: string; snapshotDate: string; deckTotal: number; url: string; archetypes: Archetype[] }

export interface ColourRow { key: string; colours: string[]; decks: number; wins: number; share: number }

// most played and most winning colour pairs across imported results
export function colourSummary(events: MetaEvent[]): ColourRow[] {
  const map = new Map<string, ColourRow>()
  let total = 0
  for (const ev of events) for (const d of ev.decks) {
    const key = matchupKey(d.colours)
    const row = map.get(key) ?? { key, colours: [...d.colours].sort(), decks: 0, wins: 0, share: 0 }
    row.decks++; if (d.rank === 1) row.wins++; total++
    map.set(key, row)
  }
  return [...map.values()].map(r => ({ ...r, share: total ? Math.round((100 * r.decks) / total) : 0 }))
    .sort((a, b) => b.decks - a.decks || b.wins - a.wins)
}

export const titleCase = (s: string) => s.replace(/(^|\s)(\S)/gu, (_, sp: string, ch: string) => sp + ch.toUpperCase())

// archetype names are lowercase card names; find the real card for its proper name and art
export function archetypeCard<C extends { name: string; type: string; level: number | null }>(name: string, cards: Iterable<C>): C | undefined {
  const want = name.toLowerCase()
  let best: C | undefined
  for (const c of cards) {
    if (c.name.toLowerCase() !== want || c.type !== 'unit') continue
    if (!best || (c.level ?? 0) > (best.level ?? 0)) best = c
  }
  return best
}
