import { store } from '../data'
import type { DeckEntry } from './types'
import { missingFor, spareView, takenBy, withOwnedDelta } from './ownership'

// "I have this deck": adds the copies it still needs on top of what your other built decks hold
export async function ownDeckCopies(deckId: string | undefined, entries: DeckEntry[]): Promise<number> {
  const [decks, col] = await Promise.all([store.listDecks(), store.getCollection()])
  const view = spareView(col, takenBy(decks, deckId))
  const spare = new Map(Object.entries(view).map(([k, v]) => [k, v.owned]))
  const updates = withOwnedDelta(col, missingFor(entries, spare))
  for (const [id, item] of Object.entries(updates)) await store.setCollection(id, item)
  return Object.keys(updates).length
}
