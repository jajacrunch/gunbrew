import type { MetaDeck, MetaEvent } from '../data/store'
import type { CollectionItem } from './extras'
import { buyList } from './buyList'
import { mainCounts } from './ownership'

export interface Buildable {
  event: MetaEvent; deck: MetaDeck
  owned: number; need: number; pct: number
  priceYen: number | null // cost of the rest, only when every card left to buy has a price
}

// winning decks, the ones you're closest to first
export function rankBuildable(events: MetaEvent[], col: Record<string, CollectionItem>): Buildable[] {
  const out: Buildable[] = []
  for (const event of events) for (const deck of event.decks) {
    let need = 0, owned = 0
    for (const [id, n] of mainCounts(deck.entries)) { need += n; owned += Math.min(n, col[id]?.owned ?? 0) }
    if (!need) continue
    const buy = buyList(deck.entries, col)
    out.push({ event, deck, owned, need, pct: owned / need, priceYen: buy.cardsToBuy && !buy.unpriced ? buy.totalYen : null })
  }
  // ties: better placing, then keep the newest event first
  return out.sort((a, b) => b.pct - a.pct || a.deck.rank - b.deck.rank)
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// deck names are capped at 60 characters in the database, so the event name gets cut
export function builtDeckName(colours: string[], event: string, rank: number): string {
  const head = `${colours.map(cap).join('/') || 'Deck'} from `, tail = ` (#${rank})`
  const room = 60 - head.length - tail.length
  const name = event.length > room ? `${event.slice(0, room - 1).trimEnd()}…` : event
  return head + name + tail
}
