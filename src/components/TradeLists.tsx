import { useState } from 'react'
import type { Card } from '../lib/types'
import type { CollectionItem } from '../lib/extras'
import { cardList, listText, setTrade } from '../lib/lists'
import { CardImage } from './CardImage'

// your for-trade list, copyable to paste into a chat (wants live in To buy)
export function TradeLists({ col, cards, onSet, onOpen, onRemove }: { col: Record<string, CollectionItem>; cards: Map<string, Card>; onSet: (cardId: string, i: CollectionItem) => void; onOpen: (cardId: string) => void; onRemove?: (cardId: string) => void }) {
  const [msg, setMsg] = useState<string | null>(null)
  const rows = cardList(col, 'trade')
  const title = 'Cards for trade'
  const change = (id: string, n: number) => { setMsg(null); onSet(id, setTrade(col[id], n)) }
  const copy = async () => {
    const text = listText(title, rows, cards)
    try { await navigator.clipboard.writeText(text); setMsg('List copied') } catch { setMsg(`Copy blocked. Here it is:\n${text}`) }
  }
  return (
    <section aria-label="Trade list">
      <div className="mb-3 flex items-center gap-1.5">
        <p className="text-sm text-muted">Cards you're happy to trade away.</p>
        <button className="btn-ghost ml-auto min-h-11" disabled={!rows.length} onClick={copy}>Copy list</button>
      </div>
      {msg && <p className="mb-2 whitespace-pre-line text-sm text-ok" role="status">{msg}</p>}
      {!rows.length ? <p className="py-8 text-center text-sm text-muted">Nothing here yet. Tap a card you own and choose Add to trade list.</p> : (
        <ul className="divide-y divide-line border-y border-line">
          {rows.map(r => {
            const card = cards.get(r.cardId)
            return (
              <li key={r.cardId} className="flex items-center gap-3 py-2">
                <button className="w-12 shrink-0" onClick={() => onOpen(r.cardId)} aria-label={`Details for ${card?.name ?? r.cardId}`}><CardImage cardId={r.cardId} card={card} /></button>
                <div className="min-w-0 flex-1">
                <button className="block w-full min-w-0 text-left" onClick={() => onOpen(r.cardId)}>
                  <span className="block truncate text-sm font-semibold">{card?.name ?? r.cardId}</span>
                  <span className="block text-xs text-muted">{r.cardId}</span>
                </button>
                <div className="mt-1 flex items-center gap-1">
                <button className="btn-ghost h-11 w-11 px-0" onClick={() => change(r.cardId, r.qty - 1)} aria-label={`One fewer ${r.cardId}`}>−</button>
                <span className="w-6 text-center font-display text-lg font-bold tabular-nums text-fin">{r.qty}</span>
                <button className="btn-ghost h-11 w-11 px-0" onClick={() => change(r.cardId, r.qty + 1)} disabled={r.qty >= col[r.cardId].owned} aria-label={`One more ${r.cardId}`}>+</button>
                <button className="ml-auto grid h-11 w-11 shrink-0 place-items-center rounded-lg text-lg text-muted hover:bg-bad/10 hover:text-bad" onClick={() => (onRemove ? onRemove(r.cardId) : change(r.cardId, 0))} aria-label={`Take ${card?.name ?? r.cardId} off the trade list`}>✕</button>
                </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
