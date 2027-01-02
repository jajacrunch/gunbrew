import { useEffect, useMemo, useState } from 'react'
import { store } from '../data'
import { useLoad } from '../hooks/useLoad'
import type { Card, DeckEntry } from '../lib/types'
import type { CollectionItem } from '../lib/extras'
import { yuyuteiSearchUrl } from '../lib/extras'
import { buyList, buyListText, orderAll, ownAll, yen } from '../lib/buyList'
import { telegramUrl, whatsappUrl } from '../lib/exportFormats'
import { CardImage } from './CardImage'
import { useFx } from '../hooks/useFx'
import { useFocusOnReturn } from '../hooks/useFocusOnReturn'
import { CURRENCIES, formatConverted, type Currency } from '../lib/currency'
import { ErrorNote } from './Layout'
import { fromView, spareView } from '../lib/ownership'

interface Props { deckName: string; entries: DeckEntry[]; cards: Map<string, Card>; onCardTap?: (id: string) => void; onCollectionChange?: () => void; taken?: Map<string, number> }

const NONE = new Map<string, number>()

export function BuyPanel({ deckName, entries, cards, onCardTap, onCollectionChange, taken = NONE }: Props) {
  const col = useLoad(() => store.getCollection())
  const [error, setError] = useState<string | null>(null)
  // a price typed in a card pop-up shows up here straight away
  useEffect(() => { const f = () => col.reload(); window.addEventListener('gcg:collection', f); return () => window.removeEventListener('gcg:collection', f) }, [col.reload])
  const [msg, setMsg] = useState<string | null>(null)
  // copies sitting in your other built decks aren't free for this one
  const view = useMemo(() => spareView(col.data ?? {}, taken), [col.data, taken])
  const list = useMemo(() => buyList(entries, view), [entries, view])
  const fx = useFx()
  const ret = useFocusOnReturn()
  const conv = (yenAmount: number) => (fx.currency !== 'none' && fx.rates ? formatConverted(yenAmount, fx.currency, fx.rates) : null)
  const text = buyListText(deckName, list, cards)

  const save = async (changes: Record<string, CollectionItem>) => {
    const updates = fromView(changes, view, col.data ?? {})
    col.setData(c => ({ ...c, ...updates }))
    try { for (const [id, item] of Object.entries(updates)) await store.setCollection(id, item); onCollectionChange?.() }
    catch (e) { setError((e as Error).message); col.reload() }
  }
  const setPrice = (cardId: string, raw: string) => {
    const cur = view[cardId] ?? { owned: 0, ordered: 0 }
    const n = raw.trim() === '' ? null : Math.max(0, Math.round(Number(raw.replace(/[^\d]/g, ''))))
    if ((cur.priceYen ?? null) !== n) save({ [cardId]: { ...cur, priceYen: n } })
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setMsg('Buy list copied') } catch { setMsg('Copy blocked by the browser') }
  }

  if (!col.data) return <p className="text-muted">Loading…</p>
  if (list.rows.length === 0) return (
    <p className="py-8 text-center text-muted">
      You have every card for this deck{list.onOrder ? `, with ${list.onOrder} still on the way` : ''}.
    </p>
  )

  return (
    <section aria-label="Buy list" className="flex flex-col gap-4">
      <ErrorNote error={error} />
      <div className="flex items-end justify-between gap-3 border-b border-line pb-3">
        <div>
          <p className="text-sm text-muted">To buy{list.onOrder ? `, ${list.onOrder} already ordered` : ''}</p>
          <p className="font-display text-3xl font-bold tabular-nums">{list.cardsToBuy} <span className="text-base font-semibold text-muted">cards</span></p>
        </div>
        <div className="text-right">
          <p className="text-sm text-muted">{list.unpriced ? `${list.unpriced} without a price` : 'Total'}</p>
          {list.totalYen > 0 ? (<>
            <p className="font-display text-3xl font-bold tabular-nums text-fin">{yen(list.totalYen)}</p>
            {conv(list.totalYen) && <p className="text-sm tabular-nums text-muted">≈ {conv(list.totalYen)}</p>}
          </>) : <p className="font-display text-xl font-bold text-muted">No prices yet</p>}
        </div>
      </div>
      <label className="-mt-2 flex items-center justify-end gap-2 text-xs text-muted">Show prices in
        <select value={fx.currency} onChange={e => fx.setCurrency(e.target.value as Currency | 'none')} className="py-1 text-xs" aria-label="Currency">
          <option value="none">Yen only</option>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        {fx.rates && !fx.rates.live && fx.currency !== 'none' && <span title="Couldn't load today's rate">(approx.)</span>}
      </label>

      <ul className="flex flex-col divide-y divide-line">
        {list.rows.map(r => {
          const c = cards.get(r.cardId)
          return (
            <li key={r.cardId} className="flex items-center gap-3 py-2.5">
              <button className="w-11 shrink-0" onClick={() => onCardTap?.(r.cardId)} aria-label={`Details for ${c?.name ?? r.cardId}`}>
                <CardImage cardId={r.cardId} card={c} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium"><span className="font-display text-fin">{r.toBuy}×</span> {c?.name ?? r.cardId}</p>
                <p className="text-xs text-muted">{r.cardId}{r.owned ? `, ${r.owned} spare` : ''}{r.ordered ? `, ${r.ordered} ordered` : ''}</p>
                <a className="text-xs text-c-blue underline-offset-2 hover:underline" href={yuyuteiSearchUrl(r.cardId)} target="_blank" rel="noreferrer"
                  onClick={() => ret.arm(document.querySelector<HTMLInputElement>(`input[aria-label="Price for ${r.cardId}"]`))}>Check YUYU-TEI</a>
                {r.priceYen != null && conv(r.priceYen) && <span className="ml-2 text-xs text-muted">≈ {conv(r.priceYen)} each</span>}
              </div>
              <label className="flex w-24 shrink-0 items-center gap-1 rounded-lg border border-line bg-panel px-2 focus-within:border-fin">
                <span className="text-muted">¥</span>
                <input key={`${r.cardId}-${r.priceYen}`} inputMode="numeric" defaultValue={r.priceYen ?? ''} placeholder="each"
                  aria-label={`Price for ${r.cardId}`} className="w-full border-0 bg-transparent px-0 py-1.5 text-right tabular-nums"
                  onBlur={e => setPrice(r.cardId, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
              </label>
            </li>
          )
        })}
      </ul>

      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" onClick={() => { save(ownAll(entries, view)); setMsg('Marked as owned. This deck is complete.') }}>I already own these</button>
        <button className="btn-ghost" onClick={() => { save(orderAll(list, view)); setMsg('Marked as ordered. Collection updates when they arrive.') }}>Mark all as ordered</button>
        <button className="btn-ghost" onClick={copy}>Copy list</button>
        <a className="btn-ghost" href={whatsappUrl(text)} target="_blank" rel="noreferrer">WhatsApp</a>
        <a className="btn-ghost" href={telegramUrl(text)} target="_blank" rel="noreferrer">Telegram</a>
      </div>
      {msg && <p className="text-sm text-ok" role="status">{msg}</p>}
    </section>
  )
}
