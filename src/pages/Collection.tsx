import { useSlidingPill } from '../hooks/useSlidingPill'
import { useMemo, useState } from 'react'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { CardImage } from '../components/CardImage'
import { CardBrowser } from '../components/CardBrowser'
import { CardSheet } from '../components/CardSheet'
import { PackOpening } from '../components/PackOpening'
import { TradeLists } from '../components/TradeLists'
import { ErrorNote, PageTitle } from '../components/Layout'
import { artUrl } from '../lib/deckEdit'
import { cardMatchScore } from '../lib/cardSearch'
import { toBuyList, yuyuteiSearchUrl, type CollectionItem } from '../lib/extras'
import { listText } from '../lib/lists'
import type { Card } from '../lib/types'

type Tab = 'mine' | 'buy' | 'lists' | 'all'
const EMPTY: CollectionItem = { owned: 0, ordered: 0 }

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <span className="w-14 text-xs text-muted">{label}</span>
      <button className="btn-ghost h-11 w-11 p-0" onClick={() => onChange(Math.max(0, value - 1))} aria-label={`${label} minus one`}>−</button>
      <span className="w-6 text-center font-display tabular-nums">{value}</span>
      <button className="btn-ghost h-11 w-11 p-0" onClick={() => onChange(value + 1)} aria-label={`${label} plus one`}>+</button>
    </div>
  )
}

function Row({ cardId, card, item, need, onSet, onOpen, extra }: { cardId: string; card?: Card; item: CollectionItem; need?: number; onSet: (i: CollectionItem) => void; onOpen: () => void; extra?: React.ReactNode }) {
  return (
    <li className="flex gap-3 py-3">
      <button className="w-16 shrink-0" onClick={onOpen} aria-label={`Details for ${card?.name ?? cardId}`}><CardImage cardId={cardId} card={card} /></button>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <button className="flex min-w-0 items-baseline justify-between gap-2 text-left" onClick={onOpen}>
          <span className="min-w-0 truncate font-semibold">{card?.name ?? cardId}</span>
          <span className="shrink-0 text-xs text-muted">{cardId}</span>
        </button>
        {need != null && <p className="text-xs text-muted">Decks need {need}</p>}
        <Stepper label="Owned" value={item.owned} onChange={owned => onSet({ ...item, owned })} />
        <Stepper label="Ordered" value={item.ordered} onChange={ordered => onSet({ ...item, ordered })} />
        {extra}
      </div>
    </li>
  )
}

// a card picture with how many you own; tap for details, quick +/- under it
function OwnTile({ card, rarity, item, onOpen, onSet, onClear }: { card: Card; rarity?: string; item: CollectionItem; onOpen: () => void; onSet: (i: CollectionItem) => void; onClear?: () => void }) {
  return (
    <li className="relative">
      {onClear && item.owned > 0 && (
        <button className="absolute -right-2 -top-2 z-10 grid h-11 w-11 place-items-center" onClick={onClear} aria-label={`Remove all ${card.name} from your cards`}>
          <span className="grid h-7 w-7 place-items-center rounded-full border border-line bg-base text-sm text-muted shadow">✕</span>
        </button>
      )}
      <button className="block w-full text-left" onClick={onOpen} aria-label={`Details for ${card.name}`}>
        <CardImage cardId={card.id} card={card} src={artUrl(card, undefined, rarity)} qty={item.owned || undefined} dim={!item.owned && !item.ordered} />
      </button>
      <p className="mt-1 truncate text-[0.6875rem] text-muted">{card.id}{item.ordered ? ` · ${item.ordered} on the way` : ''}</p>
      <div className="mt-1 flex items-center justify-between rounded-md bg-panel">
        <button className="h-11 w-11 rounded-md text-lg text-muted hover:bg-raised hover:text-ink disabled:opacity-30" disabled={!item.owned}
          onClick={() => onSet({ ...item, owned: item.owned - 1 })} aria-label={`Own one fewer ${card.id}`}>−</button>
        <span className={`font-display text-base font-bold tabular-nums ${item.owned ? 'text-fin' : 'text-muted'}`} aria-label={`You own ${item.owned}`}>{item.owned}</span>
        <button className="h-11 w-11 rounded-md text-lg text-muted hover:bg-raised hover:text-ink" onClick={() => onSet({ ...item, owned: item.owned + 1 })} aria-label={`Own one more ${card.id}`}>+</button>
      </div>
    </li>
  )
}

export function Collection() {
  const cards = useCards()
  const decks = useLoad(() => store.listDecks())
  const col = useLoad(() => store.getCollection())
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab | null>(null)
  const [pillRef, pill] = useSlidingPill<HTMLDivElement>()
  const [open, setOpen] = useState<string | null>(null)
  const [mineFind, setMineFind] = useState('')
  const [packs, setPacks] = useState(false)

  const set = async (cardId: string, item: CollectionItem) => {
    col.setData(c => ({ ...c, [cardId]: item }))
    try { await store.setCollection(cardId, item) } catch (e) { setError((e as Error).message); col.reload() }
  }

  // saves a pack's new counts one card at a time; throws so the pack screen can offer a retry
  const addPack = async (items: [string, CollectionItem][]) => {
    for (const [cardId, item] of items) {
      await store.setCollection(cardId, item)
      col.setData(c => ({ ...c, [cardId]: item }))
    }
  }

  const built = useMemo(() => (decks.data ?? []).filter(d => d.status === 'built').map(d => d.entries), [decks.data])
  const wish = useMemo(() => (decks.data ?? []).filter(d => d.status === 'wishlist').map(d => d.entries), [decks.data])
  const c = col.data ?? {}
  const toBuy = useMemo(() => toBuyList(built, wish, c), [built, wish, c])
  const onTheWay = useMemo(() => Object.entries(c).filter(([, v]) => v.ordered > 0), [c])
  // cards you removed from To buy that a deck still needs: hidden on this phone until the need grows
  const [hidden, setHidden] = useState<Record<string, number>>(() => { try { return JSON.parse(localStorage.getItem('gcg:buyHidden') ?? '{}') } catch { return {} } })
  const saveHidden = (h: Record<string, number>) => { setHidden(h); try { localStorage.setItem('gcg:buyHidden', JSON.stringify(h)) } catch { /* ignore */ } }
  const [showHidden, setShowHidden] = useState(false)
  const [undo, setUndo] = useState<{ id: number; label: string; run: () => void } | null>(null)
  const visibleBuy = toBuy.filter(r => showHidden || !(hidden[r.cardId] >= r.toBuy))
  const hiddenCount = toBuy.length - toBuy.filter(r => !(hidden[r.cardId] >= r.toBuy)).length
  const totalToBuy = toBuy.filter(r => !(hidden[r.cardId] >= r.toBuy)).reduce((n, r) => n + r.toBuy, 0)
  const flash = (label: string, run: () => void) => { const id = Date.now() + Math.random(); setUndo({ id, label, run }); window.setTimeout(() => setUndo(u => (u?.id === id ? null : u)), 5000) }
  const removeBuy = (r: (typeof toBuy)[number]) => {
    const item = c[r.cardId]
    const name = cards?.get(r.cardId)?.name ?? r.cardId
    if ((item?.wanted ?? 0) > 0) {
      // clear your own want, and hide it too in case a deck still needs it
      const before = hidden
      void set(r.cardId, { ...item, wanted: 0 })
      saveHidden({ ...hidden, [r.cardId]: r.toBuy })
      flash(`Removed ${name}`, () => { void set(r.cardId, item); saveHidden(before) })
    } else {
      const before = hidden
      saveHidden({ ...hidden, [r.cardId]: r.toBuy })
      flash(`Hid ${name}`, () => saveHidden(before))
    }
  }
  const gotThem = (r: (typeof toBuy)[number]) => {
    const item = c[r.cardId] ?? { owned: 0, ordered: 0 }
    void set(r.cardId, { ...item, owned: item.owned + r.toBuy })
    flash(`Added ${r.toBuy} to your cards`, () => void set(r.cardId, item))
  }
  // share what you're looking for, e.g. in a trade chat
  const [wantMsg, setWantMsg] = useState<string | null>(null)
  const copyWants = async () => {
    const text = listText('Cards I want', toBuy.filter(r => !(hidden[r.cardId] >= r.toBuy)).map(r => ({ cardId: r.cardId, qty: r.toBuy })), cards ?? new Map())
    try { await navigator.clipboard.writeText(text); setWantMsg('List copied') } catch { setWantMsg(`Copy blocked. Here it is:\n${text}`) }
  }
  const decksUse = useMemo(() => {
    const m = new Map<string, number>()
    for (const d of built) for (const e of d) if (e.zone === 'main') m.set(e.cardId, (m.get(e.cardId) ?? 0) + e.qty)
    return m
  }, [built])
  const mine = useMemo(() => {
    const t = mineFind.trim().toLowerCase()
    return Object.entries(c).filter(([, v]) => v.owned > 0 || v.ordered > 0)
      .map(([id, v]) => ({ id, v, card: cards?.get(id) }))
      .map(x => ({ ...x, score: !t ? 1 : x.card ? cardMatchScore(x.card, t) : x.id.toLowerCase().includes(t) ? 1 : 0 }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  }, [c, cards, mineFind])

  if (!cards || !col.data || !decks.data) return <p className="text-muted">Loading…</p>

  const ownedCopies = Object.values(c).reduce((n, v) => n + v.owned, 0)
  const ownedKinds = Object.values(c).filter(v => v.owned > 0).length
  // pick the starting tab once, so adding your first card doesn't switch tabs on you
  if (tab === null) { setTab(ownedKinds || onTheWay.length ? 'mine' : 'all'); return null }
  const current: Tab = tab
  const tabs: [Tab, string][] = [['mine', `My cards${ownedKinds ? ` (${ownedKinds})` : ''}`], ['buy', `To buy${totalToBuy ? ` (${totalToBuy})` : ''}`], ['lists', 'Trade'], ['all', 'All cards']]

  return (
    <>
      <PageTitle action={<button className="btn-primary min-h-11" onClick={() => setPacks(true)}>Open a pack</button>}>Collection</PageTitle>
      <ErrorNote error={error ?? col.error ?? decks.error} />

      <div ref={pillRef} className="gb-tabs mb-4 flex gap-1 rounded-xl bg-panel p-1" role="tablist">
        <span aria-hidden className="gb-pill" style={pill} />
        {tabs.map(([t, label]) => (
          <button key={t} role="tab" aria-selected={current === t} onClick={() => { setTab(t); setUndo(null) }}
            className={`min-h-11 flex-auto whitespace-nowrap rounded-lg px-1 text-[13px] font-semibold ${current === t ? 'text-ink' : 'text-muted'}`}>{label}</button>
        ))}
      </div>

      {current === 'mine' && (
        <section>
          {ownedKinds === 0 && onTheWay.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-muted">No cards marked as owned yet.</p>
              <button className="btn-primary mt-3" onClick={() => setTab('all')}>Find cards to add</button>
            </div>
          ) : <>
            <p className="mb-3 text-sm text-muted"><b className="font-display text-ink">{ownedCopies}</b> cards, {ownedKinds} different. Tap a card for details.</p>
            <input type="search" placeholder="Filter my cards: number, name, pilot, group" value={mineFind} onChange={e => setMineFind(e.target.value)} className="mb-3 w-full" aria-label="Filter my cards" />
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
              {mine.map(x => x.card
                ? <OwnTile key={x.id} card={x.card} item={x.v} onOpen={() => setOpen(x.id)} onSet={i => set(x.id, i)}
                    onClear={() => { const before = x.v; void set(x.id, { ...x.v, owned: 0, trade: 0 }); flash(`Removed ${x.card?.name ?? x.id}`, () => void set(x.id, before)) }} />
                : <li key={x.id}><button className="block w-full" onClick={() => setOpen(x.id)}><CardImage cardId={x.id} qty={x.v.owned || undefined} /></button></li>)}
            </ul>
            {mine.length === 0 && <p className="py-6 text-sm text-muted">None of your cards match “{mineFind}”.</p>}
          </>}
        </section>
      )}

      {current === 'buy' && <>
        <section className="mb-6">
          <div className="mb-3 flex items-start gap-3">
            <p className="flex-1 text-sm text-muted">Everything you want: cards your decks still need, cards marked missing, and cards you added yourself.</p>
            {toBuy.length > 0 && <button className="btn-ghost min-h-11 shrink-0" onClick={copyWants}>Copy list</button>}
          </div>
          {wantMsg && <p className="mb-2 whitespace-pre-line text-sm text-ok" role="status">{wantMsg}</p>}
          {visibleBuy.length === 0 ? <p className="py-6 text-sm text-muted">Nothing to buy. Tap any card and choose Add to buy list, or plan a deck in Want to build.</p> : (
            <ul className="grid grid-cols-1 divide-y divide-line border-y border-line sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0">
              {visibleBuy.map(r => (
                <Row key={r.cardId} cardId={r.cardId} card={cards.get(r.cardId)} item={c[r.cardId] ?? { owned: r.owned, ordered: r.ordered }} need={r.need}
                  onSet={i => set(r.cardId, i)} onOpen={() => setOpen(r.cardId)}
                  extra={<div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1"><span className="text-sm">Buy <b className="text-fin">{r.toBuy}</b></span>
                    <span className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
                      <a className="btn-ghost min-h-11 px-2.5 text-xs" href={yuyuteiSearchUrl(r.cardId)} target="_blank" rel="noreferrer">YUYU-TEI</a>
                      <button className="btn-ghost min-h-11 px-2.5 text-xs" onClick={() => gotThem(r)}>Got them</button>
                      {hidden[r.cardId] >= r.toBuy
                        ? <button className="btn-ghost min-h-11 px-2.5 text-xs" onClick={() => { const h = { ...hidden }; delete h[r.cardId]; saveHidden(h) }}>Show</button>
                        : <button className="grid h-11 w-11 place-items-center rounded-lg text-lg text-muted hover:bg-bad/10 hover:text-bad" onClick={() => removeBuy(r)} aria-label={`Remove ${cards.get(r.cardId)?.name ?? r.cardId} from To buy`}>✕</button>}
                    </span></div>} />
              ))}
            </ul>
          )}
        </section>
        {hiddenCount > 0 && <button className="-mt-3 mb-6 text-sm text-muted underline" onClick={() => setShowHidden(v => !v)}>{showHidden ? 'Hide removed cards' : `Show removed cards (${hiddenCount})`}</button>}
        {onTheWay.length > 0 && (
          <section className="mb-6">
            <h2 className="mb-3 text-lg font-semibold">On the way</h2>
            <ul className="grid grid-cols-1 divide-y divide-line border-y border-line sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0">
              {onTheWay.map(([id, v]) => (
                <Row key={id} cardId={id} card={cards.get(id)} item={v} onSet={i => set(id, i)} onOpen={() => setOpen(id)}
                  extra={<button className="btn-primary self-start py-1 text-xs" onClick={() => set(id, { ...v, owned: v.owned + v.ordered, ordered: 0 })}>Mark {v.ordered} arrived</button>} />
              ))}
            </ul>
          </section>
        )}
      </>}

      {undo && (
        <div role="status" className="gb-toast fixed inset-x-4 z-30 mx-auto flex max-w-md items-center gap-3 rounded-xl border border-line bg-raised px-4 py-2 shadow-2xl" style={{ bottom: 'calc(5.5rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
          <span className="min-w-0 flex-1 truncate text-sm">{undo.label}</span>
          <button className="btn min-h-11 text-fin" onClick={() => { undo.run(); setUndo(null) }}>Undo</button>
        </div>
      )}

      {current === 'lists' && <TradeLists col={c} cards={cards} onSet={set} onOpen={setOpen}
        onRemove={id => { const before = c[id]; void set(id, { ...before, trade: 0 }); flash(`Took ${cards.get(id)?.name ?? id} off the trade list`, () => void set(id, before)) }} />}

      {current === 'all' && (
        <CardBrowser cards={cards} placeholder="Search every card: name, number, trait or series" hint="Tap + under a card to add one you own. Tap the card for details."
          tile={(card, rarity) => <OwnTile key={card.id} card={card} rarity={rarity} item={c[card.id] ?? EMPTY} onOpen={() => setOpen(card.id)} onSet={i => set(card.id, i)} />} />
      )}

      <PackOpening open={packs} onClose={() => setPacks(false)} cards={cards} collection={c} onAdd={addPack} />

      <CardSheet cardId={open} card={open ? cards.get(open) : undefined} onClose={() => setOpen(null)}
        own={open ? { item: c[open] ?? EMPTY, set: i => set(open, i), decksUse: decksUse.get(open) ?? 0 } : undefined} />
    </>
  )
}
