import { useState } from 'react'
import type { Card } from '../lib/types'
import type { CollectionItem } from '../lib/extras'
import { cardList, listText, setTrade, setWant } from '../lib/lists'
import { CardImage } from './CardImage'

type Kind = 'want' | 'trade'
const KINDS: [Kind, string][] = [['want', 'Want'], ['trade', 'For trade']]

// your want and for-trade lists, copyable to paste into a chat
export function TradeLists({ col, cards, onSet, onOpen }: { col: Record<string, CollectionItem>; cards: Map<string, Card>; onSet: (cardId: string, i: CollectionItem) => void; onOpen: (cardId: string) => void }) {
  const [kind, setKind] = useState<Kind>('want')
  const [msg, setMsg] = useState<string | null>(null)
  const rows = cardList(col, kind)
  const title = kind === 'want' ? 'Cards I want' : 'Cards for trade'
  const change = (id: string, n: number) => { setMsg(null); onSet(id, (kind === 'want' ? setWant : setTrade)(col[id], n)) }
  const copy = async () => {
    const text = listText(title, rows, cards)
    try { await navigator.clipboard.writeText(text); setMsg('List copied') } catch { setMsg(`Copy blocked. Here it is:\n${text}`) }
  }
  return (
    <section aria-label="Want and trade lists">
      <div className="mb-3 flex items-center gap-1.5">
        {KINDS.map(([k, label]) => {
          const n = cardList(col, k).reduce((a, r) => a + r.qty, 0)
          return <button key={k} className="chip min-h-11 px-4 text-sm" aria-pressed={kind === k} onClick={() => { setKind(k); setMsg(null) }}>{label}{n ? ` (${n})` : ''}</button>
        })}
        <button className="btn-ghost ml-auto min-h-11" disabled={!rows.length} onClick={copy}>Copy list</button>
      </div>
      {msg && <p className="mb-2 whitespace-pre-line text-sm text-ok" role="status">{msg}</p>}
      {!rows.length ? <p className="py-8 text-center text-sm text-muted">{kind === 'want' ? 'Nothing here yet. Tap any card and choose Add to buy list.' : 'Nothing here yet. Tap a card you own and choose Add to trade list.'}</p> : (
        <ul className="divide-y divide-line border-y border-line">
          {rows.map(r => {
            const card = cards.get(r.cardId)
            return (
              <li key={r.cardId} className="flex items-center gap-3 py-2">
                <button className="w-12 shrink-0" onClick={() => onOpen(r.cardId)} aria-label={`Details for ${card?.name ?? r.cardId}`}><CardImage cardId={r.cardId} card={card} /></button>
                <button className="min-h-11 min-w-0 flex-1 text-left" onClick={() => onOpen(r.cardId)}>
                  <span className="block truncate text-sm font-semibold">{card?.name ?? r.cardId}</span>
                  <span className="block text-xs text-muted">{r.cardId}</span>
                </button>
                <button className="btn-ghost h-11 w-11 px-0" onClick={() => change(r.cardId, r.qty - 1)} aria-label={`One fewer ${r.cardId}`}>−</button>
                <span className="w-6 text-center font-display text-lg font-bold tabular-nums text-fin">{r.qty}</span>
                <button className="btn-ghost h-11 w-11 px-0" onClick={() => change(r.cardId, r.qty + 1)} disabled={kind === 'trade' && r.qty >= col[r.cardId].owned} aria-label={`One more ${r.cardId}`}>+</button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
