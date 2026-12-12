import { store } from '../data'
import type { DeckEntry } from './types'
import { ownAll } from './buyList'

// marks every card in a deck as owned in the player's collection; returns how many cards changed
export async function markDeckOwned(entries: DeckEntry[]): Promise<number> {
  const updates = ownAll(entries, await store.getCollection())
  for (const [id, item] of Object.entries(updates)) await store.setCollection(id, item)
  return Object.keys(updates).length
}
