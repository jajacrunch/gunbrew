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
  const entry = id && edit ? edit.entries.find(e => e.cardId === id && e.qty > 0) : undefined
  const move = id && edit && zone === 'main' ? (
    // only as many as fit under the 4-copy limit
    considering && (qty ?? 0) < 4
      ? <button className="btn-ghost" onClick={() => { const n = Math.min(considering, 4 - (qty ?? 0)); edit.set(changeQty(changeQty(edit.entries, id, 'consider', -n), id, 'main', n)) }}>Move {Math.min(considering, 4 - (qty ?? 0))} into deck</button>
      : qty
        ? <button className="btn-ghost" onClick={() => edit.set(moveZone(edit.entries, id, 'main', 'consider'))}>Move to Considering</button>
        : <button className="btn-ghost" onClick={() => edit.set(changeQty(edit.entries, id, 'consider', 1))}>Add to Considering</button>
  ) : undefined
  const more = id && extra ? extra(id, qty ?? 0) : null
  // take every copy out in one tap
  const clear = id && edit && qty ? <button className="btn-danger" onClick={() => { edit.set(changeQty(edit.entries, id, zone, -qty)); setId(null) }}>Remove from deck</button> : null
  const actions = move || more || clear ? <>{more}{move}{clear}</> : undefined
  const sheet = (
    <CardSheet cardId={id} card={card} qtyInDeck={qty} onClose={() => setId(null)} actions={actions} art={entry?.art}
      onPickArt={entry && edit ? a => edit.set(edit.entries.map(e => (e.cardId === entry.cardId ? { ...e, art: a } : e))) : undefined}
      onAdd={edit && id && !(zone === 'main' && (qty ?? 0) >= 4) ? () => edit.set(changeQty(edit.entries, id, zone, 1)) : undefined} canAdd={!(zone === 'main' && (qty ?? 0) >= 4)}
      onRemove={edit && id ? () => edit.set(changeQty(edit.entries, id, zone, -1)) : undefined} />
  )
  return { open: setId, sheet }
}
