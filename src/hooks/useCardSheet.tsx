import { artCounts, setArtCount } from '../lib/artMix'
import { useState, type ReactNode } from 'react'
import type { Card, DeckEntry } from '../lib/types'
import { CardSheet } from '../components/CardSheet'
import { changeQty, zoneFor } from '../lib/deckEdit'
import { moveZone } from '../lib/versions'

// one card-details sheet per page; pass edit to allow +/- and moving to Considering
export function useCardSheet(cards: Map<string, Card> | null, edit?: { entries: DeckEntry[]; set: (e: DeckEntry[]) => void }, extra?: (id: string, qty: number) => ReactNode) {
  const [id, setId] = useState<string | null>(null)
  const card = id ? cards?.get(id) : undefined
  const zone = id ? zoneFor(card, id) : 'main'
  const inZone = (z: DeckEntry['zone']) => (id && edit ? edit.entries.find(e => e.cardId === id && e.zone === z)?.qty ?? 0 : 0)
  const qty = id && edit ? inZone(zone) : undefined
  const considering = inZone('consider')
  const mainEntry = id && edit ? edit.entries.find(e => e.cardId === id && e.zone === 'main' && e.qty > 0) : undefined
  const move = id && edit && zone === 'main' ? (
    considering
      ? <button className="btn-ghost" onClick={() => edit.set(moveZone(edit.entries, id, 'consider', 'main'))}>Move {considering} into deck</button>
      : qty
        ? <button className="btn-ghost" onClick={() => edit.set(moveZone(edit.entries, id, 'main', 'consider'))}>Move to Considering</button>
        : <button className="btn-ghost" onClick={() => edit.set(changeQty(edit.entries, id, 'consider', 1))}>Add to Considering</button>
  ) : undefined
  const more = id && extra ? extra(id, qty ?? 0) : null
  const actions = move || more ? <>{more}{move}</> : undefined
  const sheet = (
    <CardSheet cardId={id} card={card} qtyInDeck={qty} onClose={() => setId(null)} actions={actions} artCounts={mainEntry ? artCounts(mainEntry) : undefined}
      onArtCount={mainEntry && edit ? (a, n) => edit.set(edit.entries.map(e => (e === mainEntry ? setArtCount(e, a, n) : e))) : undefined}
      onAdd={edit && id ? () => edit.set(changeQty(edit.entries, id, zone, 1)) : undefined}
      onRemove={edit && id ? () => edit.set(changeQty(edit.entries, id, zone, -1)) : undefined} />
  )
  return { open: setId, sheet }
}
