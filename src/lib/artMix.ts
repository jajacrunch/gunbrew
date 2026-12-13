import type { DeckEntry } from './types'

// copies of each alt art in a deck entry; the rest use the normal art
export function artCounts(e: DeckEntry): Record<string, number> {
  const raw = e.arts ?? (e.art ? { [e.art]: e.qty } : {})
  const out: Record<string, number> = {}
  let left = e.qty
  for (const [id, n] of Object.entries(raw)) {
    const take = Math.min(Math.max(0, Math.floor(n)), left)
    if (take > 0) { out[id] = take; left -= take }
  }
  return out
}

export const altTotal = (e: DeckEntry) => Object.values(artCounts(e)).reduce((a, b) => a + b, 0)

// set how many copies use one alt art, taking them from the normal copies
export function setArtCount(e: DeckEntry, artId: string, n: number): DeckEntry {
  const counts = artCounts(e)
  const others = altTotal(e) - (counts[artId] ?? 0)
  const next = Math.max(0, Math.min(n, e.qty - others))
  if (next) counts[artId] = next; else delete counts[artId]
  const { art: _old, arts: _prev, ...rest } = e
  return Object.keys(counts).length ? { ...rest, arts: counts } : rest
}

// the art to show on the deck tile: the alt with the most copies, if any
export function showArt(e: DeckEntry): string | undefined {
  let best: string | undefined
  let most = 0
  for (const [id, n] of Object.entries(artCounts(e))) if (n > most) { best = id; most = n }
  return best
}
