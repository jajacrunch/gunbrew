import { useState } from 'react'
import type { Card, DeckEntry } from '../lib/types'
import { CardSheet } from '../components/CardSheet'
import { changeQty, zoneFor } from '../lib/deckEdit'

// one card-details sheet per page; pass edit to allow +/- from the sheet
export function useCardSheet(cards: Map<string, Card> | null, edit?: { entries: DeckEntry[]; set: (e: DeckEntry[]) => void }) {
  const [id, setId] = useState<string | null>(null)
  const card = id ? cards?.get(id) : undefined
  const zone = id ? zoneFor(card, id) : 'main'
  const qty = id && edit ? edit.entries.filter(e => e.cardId === id).reduce((n, e) => n + e.qty, 0) : undefined
  const sheet = (
    <CardSheet cardId={id} card={card} qtyInDeck={qty} onClose={() => setId(null)}
      onAdd={edit && id ? () => edit.set(changeQty(edit.entries, id, zone, 1)) : undefined}
      onRemove={edit && id ? () => edit.set(changeQty(edit.entries, id, zone, -1)) : undefined} />
  )
  return { open: setId, sheet }
}
