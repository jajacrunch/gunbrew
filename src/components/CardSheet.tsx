import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useBottomSheet } from '../hooks/useBottomSheet'
import { useFoundArts } from '../hooks/useFoundArts'
import { artImage } from '../lib/prices'
import type { Card } from '../lib/types'
import { yuyuteiSearchUrl } from '../lib/extras'
import { setTrade, setWant, tradeQty, wantQty } from '../lib/lists'
import { useFocusOnReturn } from '../hooks/useFocusOnReturn'
import { CardImage, ColourPip, ZoomCard } from './CardImage'
import { store } from '../data'
import type { CollectionItem } from '../lib/extras'

// splits 【Deploy】 / <Repair> keywords out of effect text so they can be styled
export function effectParts(text: string): { kw: boolean; t: string }[] {
  return text.split(/(【[^】]+】|<[^>]+>)/).filter(Boolean).map(t => ({ kw: /^(【|<)/.test(t), t }))
}

// collection mode: what you own of this card, editable in the sheet
export interface Ownership { item: CollectionItem; set: (i: CollectionItem) => void; decksUse: number }
interface Props { cardId: string | null; card?: Card; qtyInDeck?: number; onClose: () => void; onAdd?: () => void; onRemove?: () => void; actions?: React.ReactNode; canAdd?: boolean; art?: string; onPickArt?: (art: string | undefined) => void; own?: Ownership }

export function CardSheet({ cardId, card, qtyInDeck, onClose, onAdd, onRemove, actions, canAdd = true, art, onPickArt, own }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const panel = useBottomSheet<HTMLDivElement>(!!cardId, onClose)
  // play the slide-away, then close (swipe and back gesture close straight away)
  const [closing, setClosing] = useState(false)
  useEffect(() => { if (cardId) setClosing(false) }, [cardId])
  const shut = () => {
    if (closing) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { onClose(); return }
    setClosing(true)
    window.setTimeout(onClose, 190)
  }
  // which version is shown big: '' is the normal art
  const [shown, setShown] = useState(art ?? '')
  useEffect(() => { setShown(art ?? '') }, [cardId, art])
  const found = useFoundArts(card)
  const arts = card ? [...(card.arts ?? []), ...found.map(id => ({ id, rarity: 'Promo/AA', imageUrl: artImage(card, id) }))].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })) : []
  const versions = card && arts.length ? [{ id: '', rarity: card.rarity ?? '', imageUrl: card.imageUrl }, ...arts] : []
  const shownArt = versions.find(v => v.id === shown)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (cardId && !d.open) d.showModal?.()
    if (!cardId && d.open) d.close?.()
  }, [cardId])

  const stats: [string, string | number | null | undefined][] = card
    ? [['Lv', card.level], ['Cost', card.cost], ['AP', card.ap], ['HP', card.hp]]
    : []

  return (
    <dialog ref={ref} onClose={onClose} onCancel={e => { e.preventDefault(); shut() }} onClick={e => { if (e.target === ref.current) shut() }}
      className={`m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/60 sm:m-auto sm:max-w-lg ${closing ? 'is-closing' : ''}`} aria-label={card?.name ?? cardId ?? 'Card'}>
      {cardId && (
        <div ref={panel} className="gb-sheet max-h-[88vh] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-line bg-panel p-4 pb-[calc(1rem+env(safe-area-inset-bottom)+var(--overlay-bottom,0px))] text-ink sm:rounded-2xl sm:border">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line sm:hidden" />
          <div className="flex gap-4">
            <div className="w-36 shrink-0 sm:w-44"><ZoomCard key={shown} cardId={cardId} card={card} src={shownArt?.imageUrl} /></div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">{cardId}</p>
              <h2 className="text-xl font-bold leading-tight">{card?.name ?? 'Unknown card'}</h2>
              <p className="mt-1 flex items-center gap-1.5 text-sm capitalize text-muted"><ColourPip colour={card?.colour ?? null} />{[card?.colour, card?.type].filter(Boolean).join(' ')}</p>
              {card?.trait && <p className="mt-0.5 text-xs text-muted">{card.trait}</p>}
              {card?.series && <p className="mt-0.5 text-xs text-muted">{card.series}</p>}
              <dl className="mt-3 grid grid-cols-4 gap-1 text-center">
                {stats.filter(([, v]) => v != null).map(([k, v]) => (
                  <div key={k}><dt className="text-[0.625rem] text-muted">{k}</dt><dd className="font-display text-lg font-bold">{v}</dd></div>
                ))}
              </dl>
            </div>
          </div>
          {versions.length > 0 && (
            <div className="mt-4">
              <p className="mb-1.5 text-xs text-muted">{versions.length} versions</p>
              <ul data-no-swipe className="-mx-1 flex min-h-24 gap-2 overflow-x-auto px-1 pb-1" aria-label="Card versions">
                {versions.map(v => (
                  <li key={v.id || 'base'} className="w-16 shrink-0">
                    <button className={`block w-full rounded-md ring-2 ${shown === v.id ? 'ring-fin' : 'ring-transparent'}`} onClick={() => setShown(v.id)} aria-label={`Show ${v.rarity || 'normal'} version`} aria-pressed={shown === v.id}>
                      <CardImage cardId={v.id || cardId} card={card} src={v.imageUrl} />
                    </button>
                    <p className="mt-0.5 text-center text-[0.6875rem] text-muted">{v.rarity}{art === v.id || (!art && !v.id && onPickArt) ? ' ✓' : ''}</p>
                  </li>
                ))}
              </ul>
              {onPickArt && shown !== (art ?? '') && (
                <button className="btn-ghost mt-2" onClick={() => onPickArt(shown || undefined)}>Use this art in the deck</button>
              )}
            </div>
          )}
          {card?.effect ? (
            <p className="mt-4 whitespace-pre-line text-sm leading-relaxed">
              {effectParts(card.effect).map((p, i) => p.kw ? <b key={i} className="font-semibold text-fin">{p.t}</b> : <span key={i}>{p.t}</span>)}
            </p>
          ) : <p className="mt-4 text-sm text-muted">No card text.</p>}
          <PricePanel cardId={cardId} own={own} />
          {own && <OwnedPanel own={own} />}
          {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
          <ListControls cardId={cardId} own={own} />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {onRemove && <button className="btn-ghost w-11" onClick={onRemove} aria-label="Remove one">−</button>}
            {qtyInDeck != null && <span className="w-10 text-center font-display text-lg font-bold tabular-nums">{qtyInDeck}</span>}
            {(onAdd || !canAdd) && <button className="btn-ghost w-11" onClick={onAdd} disabled={!canAdd} aria-label="Add one">+</button>}
            {!canAdd && <span className="text-xs text-muted">Max 4 copies</span>}
            
            <button className="btn-primary ml-auto min-h-11" onClick={shut}>Done</button>
          </div>
        </div>
      )}
    </dialog>
  )
}

// want and for-trade counts from any card; wanted copies also sit on the buy list
function ListControls({ cardId, own }: { cardId: string; own?: Ownership }) {
  const [loaded, setItem] = useState<CollectionItem | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setError(null)
    if (own) return // the page already has it
    let live = true
    setItem(null)
    store.getCollection().then(c => { if (live) setItem(c[cardId] ?? { owned: 0, ordered: 0 }) }).catch(() => live && setError("Couldn't load your lists."))
    return () => { live = false }
  }, [cardId, own])
  const item = own ? own.item : loaded
  if (!item) return error ? null : <div className="mt-4 h-24" />
  const want = wantQty(item), trade = tradeQty(item)
  const change = async (apply: (i: CollectionItem) => CollectionItem) => {
    if (own) return own.set(apply(own.item))
    setError(null)
    setItem(apply(item))
    try {
      // re-read first, so a price or count changed elsewhere in the sheet isn't overwritten
      const next = apply((await store.getCollection())[cardId] ?? { owned: 0, ordered: 0 })
      await store.setCollection(cardId, next)
      setItem(next)
    } catch (e) { setItem(item); setError((e as Error).message || "Couldn't save. Try again.") }
  }
  const row = (label: ReactNode, qty: number, add: string, max: number, set: (n: number) => void, names: [string, string]) => (
    <div className="flex min-h-11 items-center gap-2">
      <p className="flex-1 text-sm">{label}</p>
      {qty > 0 ? <>
        <button className="btn-ghost h-11 w-11 px-0" onClick={() => set(qty - 1)} aria-label={names[0]}>−</button>
        <button className="btn-ghost h-11 w-11 px-0" onClick={() => set(qty + 1)} disabled={qty >= max} aria-label={names[1]}>+</button>
      </> : <button className="btn-ghost min-h-11" onClick={() => set(1)} disabled={max < 1}>{add}</button>}
    </div>
  )
  return (
    <div className="mt-4 flex flex-col gap-1 rounded-xl bg-raised/60 px-3 py-2">
      {row(want ? <>On your buy list <b className="text-fin">{want}</b></> : <span className="text-muted">Want more copies?</span>,
        want, 'Add to buy list', 99 - item.owned - item.ordered, n => change(i => setWant(i, n)), ['Want one fewer', 'Want one more'])}
      {row(trade ? <>For trade <b className="text-fin">{trade}</b> <span className="text-xs text-muted">of {item.owned}</span></> : <span className="text-muted">{item.owned ? 'Spare to swap?' : 'Own a copy to trade it'}</span>,
        trade, 'Add to trade list', item.owned, n => change(i => setTrade(i, n)), ['Trade one fewer', 'Trade one more'])}
      {error && <p className="text-xs text-bad" role="alert">{error}</p>}
    </div>
  )
}

function Count({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm">{label}</span>
      <div className="flex items-center gap-1">
        <button className="btn-ghost h-10 w-10 px-0 text-lg" onClick={() => onChange(Math.max(0, value - 1))} disabled={value === 0} aria-label={`${label}: one fewer`}>−</button>
        <span className="w-9 text-center font-display text-xl font-bold tabular-nums">{value}</span>
        <button className="btn-ghost h-10 w-10 px-0 text-lg" onClick={() => onChange(Math.min(99, value + 1))} aria-label={`${label}: one more`}>+</button>
      </div>
    </div>
  )
}

// how many you own and have ordered, right in the card view
function OwnedPanel({ own: { item, set, decksUse } }: { own: Ownership }) {
  const short = Math.max(0, decksUse - item.owned - item.ordered)
  return (
    <section className="mt-4 rounded-xl border border-line bg-base p-3">
      <Count label="You own" value={item.owned} onChange={owned => set({ ...item, owned })} />
      <div className="mt-2"><Count label="Ordered, on the way" value={item.ordered} onChange={ordered => set({ ...item, ordered })} /></div>
      {item.ordered > 0 && <button className="btn-primary mt-3 w-full" onClick={() => set({ ...item, owned: item.owned + item.ordered, ordered: 0 })}>Mark {item.ordered} arrived</button>}
      {decksUse > 0 && <p className="mt-3 text-sm text-muted">Your built decks use {decksUse}.{short ? <> You're <b className="text-fin">{short} short</b>.</> : ' You have enough.'}</p>}
    </section>
  )
}

// the price you saw on YUYU-TEI: open the card there, come back, type it in
function PricePanel({ cardId, own }: { cardId: string; own?: Ownership }) {
  const [mine, setMine] = useState<CollectionItem | null>(null)
  useEffect(() => {
    if (own) return
    let live = true
    store.getCollection().then(c => { if (live) setMine(c[cardId] ?? { owned: 0, ordered: 0 }) }).catch(() => {})
    return () => { live = false }
  }, [cardId, own])
  const item = own?.item ?? mine
  const price = useRef<HTMLInputElement>(null)
  const ret = useFocusOnReturn()
  const savePrice = (raw: string) => {
    if (!item) return
    const n = raw.trim() === '' ? null : Math.max(0, Math.round(Number(raw.replace(/[^\d]/g, ''))))
    if ((item.priceYen ?? null) === n) return
    const next = { ...item, priceYen: n }
    if (own) own.set(next)
    else { setMine(next); void store.setCollection(cardId, next).then(() => window.dispatchEvent(new Event('gcg:collection'))).catch(() => {}) }
  }
  return (
    <section className="mt-4 flex items-center gap-2 rounded-xl border border-line bg-base p-3" aria-label="Price">
      <a className="btn-ghost h-10 shrink-0" href={yuyuteiSearchUrl(cardId)} target="_blank" rel="noreferrer" onClick={() => ret.arm(price.current)}>Check YUYU-TEI</a>
      <label className="ml-auto flex w-28 items-center gap-1 rounded-lg border border-line bg-panel px-2 focus-within:border-fin">
        <span className="text-muted">¥</span>
        <input ref={price} key={`${cardId}-${item?.priceYen ?? ''}`} inputMode="numeric" defaultValue={item?.priceYen ?? ''} placeholder="price" disabled={!item}
          aria-label="Price you saw" className="w-full border-0 bg-transparent px-0 py-2 text-right tabular-nums"
          onBlur={e => savePrice(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      </label>
    </section>
  )
}
