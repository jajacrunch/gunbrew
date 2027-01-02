import type { Card, CardType, Colour, DeckEntry } from './types'

const mainOnly = (entries: DeckEntry[]) => entries.filter(e => e.zone === 'main')

function tally<K extends string | number>(entries: DeckEntry[], key: (e: DeckEntry) => K | null | undefined) {
  const out: Partial<Record<K, number>> = {}
  for (const e of mainOnly(entries)) {
    const k = key(e)
    if (k == null) continue
    out[k] = (out[k] ?? 0) + e.qty
  }
  return out
}

export const costCurve = (entries: DeckEntry[], cards: Map<string, Card>) =>
  tally<number>(entries, e => { const c = cards.get(e.cardId)?.cost; return c == null ? null : Math.min(c, 7) }) as Record<number, number>

export const colourSplit = (entries: DeckEntry[], cards: Map<string, Card>) =>
  tally<Colour>(entries, e => cards.get(e.cardId)?.colour)

export const typeBreakdown = (entries: DeckEntry[], cards: Map<string, Card>) =>
  tally<CardType>(entries, e => cards.get(e.cardId)?.type)

export function drawHand(entries: DeckEntry[], n = 5, rng: () => number = Math.random): string[] {
  const pile = mainOnly(entries).flatMap(e => Array<string>(e.qty).fill(e.cardId))
  for (let i = pile.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[pile[i], pile[j]] = [pile[j], pile[i]]
  }
  return pile.slice(0, n)
}

export function missingCards(entries: DeckEntry[], owned: Map<string, number>): DeckEntry[] {
  return entries
    .map(e => ({ ...e, qty: e.qty - (owned.get(e.cardId) ?? 0) }))
    .filter(e => e.qty > 0)
}

// chance of at least one of the `hits` cards when drawing `draws` from `total` (hypergeometric)
export function atLeastOne(total: number, hits: number, draws = 5): number {
  if (total <= 0 || hits <= 0 || draws <= 0) return 0
  let miss = 1
  for (let i = 0; i < Math.min(draws, total); i++) miss *= Math.max(0, total - hits - i) / (total - i)
  return 1 - miss
}

// same, if you may redraw the whole hand once (treats the redraw as a fresh hand)
export const withRedraw = (p: number) => 1 - (1 - p) ** 2

export function openingOdds(entries: DeckEntry[], cards: Map<string, Card>) {
  const main = mainOnly(entries)
  const total = main.reduce((n, e) => n + e.qty, 0)
  const row = (label: string, match: (c: Card) => boolean) => {
    const hits = main.reduce((n, e) => { const c = cards.get(e.cardId); return c && match(c) ? n + e.qty : n }, 0)
    const p = atLeastOne(total, hits)
    return { label, hits, p, redraw: withRedraw(p) }
  }
  return [
    row('Unit costing 2 or less', c => c.type === 'unit' && c.cost != null && c.cost <= 2),
    row('Pilot', c => c.type === 'pilot'),
    row('Command', c => c.type === 'command'),
  ]
}
