import { useEffect, useMemo, useRef, useState } from 'react'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { useFx } from '../hooks/useFx'
import { CardImage, ColourPip } from '../components/CardImage'
import { ErrorNote, PageTitle } from '../components/Layout'
import { formatConverted } from '../lib/currency'
import { searchCards } from '../lib/cardSearch'
import { yen } from '../lib/buyList'
import { NOTE_LEFTOVERS, NOTE_PRICES } from '../lib/priceSeed'
import {
  agoText, cardVersions, splitArt, variantsOf, withVariant, daysAgo, localDate, shopKey, STALE_DAYS, summarise, verdict, versionKey, versionOf,
  type PriceEntry, type PriceTarget, type Summary,
} from '../lib/prices'
import { COLOURS, type Card, type Colour } from '../lib/types'
import { getSpot, locationAllowed, mapShopsNear, savedShopSpot, searchShops, yourShopsNear, type ShopSuggestion, type Spot } from '../lib/places'
import { inStock, type YytListing } from '../lib/yuyutei'

type Prefill = { shop: string; priceYen: number; leftover?: number }
type Open = { cardId: string; art: string | null; prefill?: Prefill }
type Sort = 'recent' | 'low' | 'high' | 'gap' | 'colour' | 'number' | 'name'
const SORTS: [Sort, string][] = [['recent', 'Recently seen'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['gap', 'Biggest price gap'], ['colour', 'Colour'], ['number', 'Card number'], ['name', 'A–Z']]

const DONE_KEY = 'gcg:price-notes-done'
const readDone = (): number[] => { try { return JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]') } catch { return [] } }

export function Prices() {
  const cards = useCards()
  const prices = useLoad(() => store.listPrices())
  const targets = useLoad(() => store.listPriceTargets())
  const fx = useFx()
  const conv = (n: number) => (fx.currency !== 'none' && fx.rates ? formatConverted(n, fx.currency, fx.rates) : null)
  const [error, setError] = useState<string | null>(null)
  const [find, setFind] = useState('')
  const [shop, setShop] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const [colour, setColour] = useState<Colour | ''>('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [open, setOpen] = useState<Open | null>(null)
  const [pending, setPending] = useState<Prefill | null>(null)
  const [done, setDone] = useState<number[]>(readDone)
  const [importing, setImporting] = useState(false)
  const [spot, setSpot] = useState<Spot | null>(null)

  const all = prices.data ?? []
  const sums = useMemo(() => summarise(all), [all])
  const shops = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of all) if (!m.has(shopKey(p.shop))) m.set(shopKey(p.shop), p.shop.trim())
    return [...m.values()].sort()
  }, [all])
  const found = useMemo(() => (cards && find.trim().length >= 2 ? searchCards(cards.values(), find, 24) : []), [cards, find])

  const nameOf = (s: Summary) => cards?.get(s.cardId)?.name ?? s.cardId
  const list = useMemo(() => {
    let l = sums
    if (shop) l = l.filter(s => s.shops.some(x => shopKey(x.shop) === shop))
    if (colour) l = l.filter(s => cards?.get(s.cardId)?.colour === colour)
    const t = find.trim().toLowerCase()
    if (t.length >= 2) { const ids = new Set(found.map(c => c.id)); l = l.filter(s => ids.has(s.cardId)) }
    const byName = (a: Summary, b: Summary) => nameOf(a).localeCompare(nameOf(b))
    const col = (s: Summary) => { const c = cards?.get(s.cardId)?.colour; return c ? COLOURS.indexOf(c) : 99 }
    const cmp: Record<Sort, (a: Summary, b: Summary) => number> = {
      recent: (a, b) => b.lastSeen.localeCompare(a.lastSeen) || byName(a, b),
      low: (a, b) => a.best.priceYen - b.best.priceYen || byName(a, b),
      high: (a, b) => b.best.priceYen - a.best.priceYen || byName(a, b),
      gap: (a, b) => b.gap - a.gap || byName(a, b),
      colour: (a, b) => col(a) - col(b) || byName(a, b),
      number: (a, b) => a.cardId.localeCompare(b.cardId) || (a.art ?? '').localeCompare(b.art ?? ''),
      name: byName,
    }
    return [...l].sort(cmp[sort])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sums, shop, colour, sort, found, find, cards])
  const colours = useMemo(() => COLOURS.filter(c => sums.some(s => cards?.get(s.cardId)?.colour === c)), [sums, cards])

  const savePrice = async (p: Omit<PriceEntry, 'id'> & { id?: string }) => {
    try {
      const saved = await store.savePrice(p)
      prices.setData(l => [...(l ?? []).filter(x => x.id !== saved.id), saved])
      if (open?.prefill?.leftover != null) markDone(open.prefill.leftover)
      setOpen(o => (o ? { ...o, prefill: undefined } : o))
      return true
    } catch (e) { setError((e as Error).message); return false }
  }
  const deletePrice = async (p: PriceEntry) => {
    prices.setData(l => (l ?? []).filter(x => x.id !== p.id))
    try { await store.deletePrice(p.id) } catch (e) { setError((e as Error).message); prices.reload() }
  }
  const setTarget = async (t: PriceTarget) => {
    targets.setData(l => [...(l ?? []).filter(x => !(x.cardId === t.cardId && x.art === t.art)), ...(t.maxYen > 0 ? [t] : [])])
    try { await store.setPriceTarget(t) } catch (e) { setError((e as Error).message); targets.reload() }
  }
  const renameShop = async (from: string, to: string, at?: Spot) => {
    const name = to.trim()
    setRenaming(null)
    if (!name || (shopKey(name) === from && !at)) return
    const ids = all.filter(p => shopKey(p.shop) === from).map(p => p.id)
    prices.setData(l => (l ?? []).map(p => (ids.includes(p.id) ? { ...p, shop: name, ...(at ?? {}) } : p)))
    setShop(shopKey(name))
    try { await store.renameShop(ids, name, at) } catch (e) { setError((e as Error).message); prices.reload() }
  }
  const markDone = (i: number) => setDone(d => { const n = [...new Set([...d, i])]; try { localStorage.setItem(DONE_KEY, JSON.stringify(n)) } catch { /* ignore */ } return n })
  const importNotes = async () => {
    setImporting(true)
    try { for (const p of NOTE_PRICES) await store.savePrice(p); prices.reload() } catch (e) { setError((e as Error).message) }
    setImporting(false)
  }
  const pickCard = (c: Card) => { setOpen({ cardId: c.id, art: c.arts?.length ? c.arts[0].id : null, prefill: pending ?? undefined }); setPending(null) }

  if (!cards || !prices.data || !targets.data) return <p className="text-muted">Loading…</p>
  const leftovers = NOTE_LEFTOVERS.map((n, i) => ({ ...n, i })).filter(n => !done.includes(n.i))

  return (
    <>
      <PageTitle>Prices</PageTitle>
      <ErrorNote error={error ?? prices.error ?? targets.error} />

      <input type="search" value={find} onChange={e => setFind(e.target.value)} className="mb-1 w-full" aria-label="Find a card"
        placeholder="Card number, name, pilot, group or series" />
      <p className="mb-4 text-xs text-muted">Try GD05-017, gd5-17, Nu, Setsuna, CB, Londo Bell, 00</p>

      {pending && (
        <p className="mb-3 rounded-lg border border-fin/40 bg-fin/10 px-3 py-2 text-sm">
          Tap the right card for <b>{yen(pending.priceYen)}</b> at <b>{pending.shop}</b>. <button className="underline" onClick={() => { setPending(null); setFind('') }}>Cancel</button>
        </p>
      )}

      {found.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold text-muted">Cards · tap to check or log a price</h2>
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6">
            {found.map(c => (
              <li key={c.id}>
                <button className="block w-full text-left" onClick={() => pickCard(c)}>
                  <CardImage cardId={c.id} card={c} src={c.arts?.[0]?.imageUrl} />
                  <p className="mt-1 truncate text-xs font-semibold">{c.name}</p>
                  <p className="text-[11px] text-muted">{c.id}{c.arts?.length ? ` · ${c.arts.length} AA` : ''}</p>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {find.trim().length >= 2 && found.length === 0 && <p className="mb-6 text-sm text-muted">No card matches “{find}”.</p>}

      {all.length === 0 && (
        <section className="panel mb-6 p-4">
          <h2 className="text-lg font-semibold">Start with your shop notes</h2>
          <p className="mt-1 text-sm text-muted">{NOTE_PRICES.length} prices from your notes are matched to the right cards. Add them, then check each picture.</p>
          <button className="btn-primary mt-3" disabled={importing} onClick={importNotes}>{importing ? 'Adding…' : `Add ${NOTE_PRICES.length} prices`}</button>
        </section>
      )}

      {all.length > 0 && leftovers.length > 0 && (
        <details className="panel mb-6 p-4">
          <summary className="cursor-pointer text-sm font-semibold">From your notes: {leftovers.length} to match by picture</summary>
          <p className="mt-1 text-xs text-muted">These could be more than one card or version. Tap one, then tap the card that looks right.</p>
          <ul className="mt-2 divide-y divide-line">
            {leftovers.map(n => (
              <li key={n.i} className="flex items-center justify-between gap-2 py-2 text-sm">
                <button className="min-w-0 flex-1 text-left" onClick={() => { setPending({ shop: n.shop, priceYen: n.priceYen, leftover: n.i }); setFind(n.search); window.scrollTo({ top: 0 }) }}>
                  <span className="font-semibold">{n.note}</span> <span className="text-muted">· {n.shop}</span>
                </button>
                <span className="font-display">{yen(n.priceYen)}</span>
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => markDone(n.i)} aria-label={`Skip ${n.note}`}>Skip</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {all.length > 0 && (
        <section>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button className="chip" aria-pressed={!shop} onClick={() => setShop('')}>All shops</button>
            {shops.map(s => <button key={s} className="chip" aria-pressed={shop === shopKey(s)} onClick={() => setShop(shopKey(s))}>{s}</button>)}
          </div>
          {shop && (renaming !== null ? (
            <form className="mb-3 flex gap-2" onSubmit={e => { e.preventDefault(); renameShop(shop, renaming) }}>
              <input className="flex-1" value={renaming} onChange={e => setRenaming(e.target.value)} aria-label="Shop name" autoFocus />
              <button className="btn-primary">Save</button><button type="button" className="btn-ghost" onClick={() => setRenaming(null)}>Cancel</button>
            </form>
          ) : null)}
          {shop && renaming !== null && (
            <div className="mb-3 grid grid-cols-2">
              <p className="col-span-2 mb-1 text-xs text-muted">Or find the real shop on the map. It also saves where the shop is, so it fills in when you're there.</p>
              <ShopFinder prices={all} spot={spot} onSpot={setSpot} onPick={x => renameShop(shop, x.name, { lat: x.lat, lng: x.lng })} />
            </div>
          )}
          {shop && renaming === null && (
            <p className="mb-3 text-xs text-muted">Don't know this shop's real name? <button className="font-semibold text-fin" onClick={() => setRenaming(shops.find(x => shopKey(x) === shop) ?? '')}>Rename it</button> and every price there updates.</p>
          )}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {colours.map(c => (
              <button key={c} className="chip capitalize" aria-pressed={colour === c} onClick={() => setColour(colour === c ? '' : c)}><ColourPip colour={c} />{c}</button>
            ))}
            <select value={sort} onChange={e => setSort(e.target.value as Sort)} className="ml-auto py-1 text-sm" aria-label="Sort">
              {SORTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </div>
          <ul className="grid divide-y divide-line border-y border-line sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0">
            {list.map(s => {
              const card = cards.get(s.cardId), v = versionOf(card, s.art)
              const t = targets.data!.find(x => x.cardId === s.cardId && x.art === s.art)
              return (
                <li key={s.key}>
                  <button className="flex w-full gap-3 py-3 text-left" onClick={() => setOpen({ cardId: s.cardId, art: s.art })}>
                    <div className="w-14 shrink-0"><CardImage cardId={s.cardId} card={card} src={v?.imageUrl} /></div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{card?.name ?? s.cardId}</p>
                      <p className="text-xs text-muted">{s.cardId} · <span className={s.art ? 'text-fin' : ''}>{v ? `${v.label}${v.rarity ? ` · ${v.rarity}` : ''}` : 'Normal'}</span></p>
                      <p className="mt-1 text-xs">{s.shops.length > 1 && s.gap === 0 ? <span className="text-muted">Same price at {s.shops.length} shops</span> : s.shops.length > 1 ? <><span className="font-semibold text-ok">Save {yen(s.gap)}</span> <span className="text-muted">vs {s.worst.shop}</span></> : <span className="text-muted">Only seen at 1 shop</span>}
                        {t && s.best.priceYen <= t.maxYen && <span className="ml-1.5 rounded bg-ok/20 px-1.5 text-[11px] font-semibold text-ok">under your max</span>}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-xl font-bold">{yen(s.best.priceYen)}</p>
                      <p className="text-xs text-muted">{s.best.shop}</p>
                      {conv(s.best.priceYen) && <p className="text-[11px] text-muted">{conv(s.best.priceYen)}</p>}
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
          {list.length === 0 && <p className="py-6 text-sm text-muted">No prices match. Search a card above to log one.</p>}
        </section>
      )}

      <PriceSheet open={open} card={open ? cards.get(open.cardId) : undefined} prices={all} targets={targets.data} shops={shops} conv={conv}
        onClose={() => setOpen(null)} onArt={art => setOpen(o => (o ? { ...o, art } : o))}
        onSave={savePrice} onDelete={deletePrice} onTarget={setTarget} spot={spot} onSpot={setSpot} />
    </>
  )
}

interface SheetProps {
  open: Open | null; card?: Card; prices: PriceEntry[]; targets: PriceTarget[]; shops: string[]; conv: (n: number) => string | null
  onClose: () => void; onArt: (art: string | null) => void
  onSave: (p: Omit<PriceEntry, 'id'> & { id?: string }) => Promise<boolean>; onDelete: (p: PriceEntry) => void; onTarget: (t: PriceTarget) => void
  spot: Spot | null; onSpot: (s: Spot) => void
}

// YUYU-TEI prices per card, fetched once per visit
const yytCache = new Map<string, Promise<{ url: string; listings: YytListing[] }>>()
function loadYyt(cardId: string) {
  if (!yytCache.has(cardId)) {
    const p = fetch(`/api/yyt?card=${encodeURIComponent(cardId)}`).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error ?? 'YUYU-TEI didn\'t load'); return d })
    p.catch(() => yytCache.delete(cardId))
    yytCache.set(cardId, p)
  }
  return yytCache.get(cardId)!
}
// listings for the version on screen: normal = not parallel, AA = parallel of that rarity
function yytFor(listings: YytListing[], art: string | null, rarity: string): YytListing[] {
  const same = listings.filter(l => l.parallel === !!art && (!rarity || l.rarity === rarity))
  return same.length ? same : listings.filter(l => l.parallel === !!art && !art)
}

const metres = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`)

function ShopFinder({ prices, spot, onSpot, onPick }: { prices: PriceEntry[]; spot: Spot | null; onSpot: (s: Spot) => void; onPick: (s: ShopSuggestion) => void }) {
  const [busy, setBusy] = useState<'near' | 'name' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [list, setList] = useState<ShopSuggestion[] | null>(null)
  const [q, setQ] = useState('')
  const near = async () => {
    setBusy('near'); setErr(null)
    try {
      const here = await getSpot(); onSpot(here)
      const yours = yourShopsNear(prices, here), mine = new Set(yours.map(y => shopKey(y.name)))
      const map = await mapShopsNear(here).catch(() => [])
      setList([...yours.slice(0, 4), ...map.filter(m => !mine.has(shopKey(m.name))).slice(0, 8)])
    } catch (e) { setErr((e as Error).message) }
    setBusy(null)
  }
  const byName = async (e: React.FormEvent) => {
    e.preventDefault()
    if (q.trim().length < 2) return
    setBusy('name'); setErr(null)
    // use where you are so the closest shops come first
    let here = spot
    if (!here) { here = await getSpot().catch(() => null); if (here) onSpot(here) }
    try { setList(await searchShops(q.trim(), here)) } catch (x) { setErr((x as Error).message) }
    setBusy(null)
  }
  return (
    <div className="col-span-2">
      <div className="flex gap-2">
        <button type="button" className="btn-ghost shrink-0" onClick={near} disabled={!!busy}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" /><circle cx="12" cy="9" r="2.5" /></svg>
          {busy === 'near' ? 'Finding…' : 'Near me'}
        </button>
        <form className="flex min-w-0 flex-1 gap-2" onSubmit={byName}>
          <input className="min-w-0 flex-1" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Find shop by name" aria-label="Find shop by name" />
          <button className="btn-ghost shrink-0" disabled={!!busy}>{busy === 'name' ? '…' : 'Find'}</button>
        </form>
      </div>
      {err && <p className="mt-1 text-xs text-bad">{err}</p>}
      {list && list.length === 0 && <p className="mt-1 text-xs text-muted">No shops found. Try another name, or type it in the Shop box.</p>}
      {list && list.length > 0 && (
        <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
          {list.map((x, i) => (
            <li key={i}><button type="button" className="flex w-full items-baseline justify-between gap-2 px-3 py-2 text-left text-sm" onClick={() => { onPick(x); setList(null); setQ('') }}>
              <span className="min-w-0"><span className="font-semibold">{x.source === 'yours' && <span className="text-fin">★ </span>}{x.name}</span>{x.address && <span className="block truncate text-xs text-muted">{x.address}</span>}</span>
              {x.metres != null && <span className="shrink-0 text-xs text-muted">{metres(x.metres)}</span>}
            </button></li>
          ))}
        </ul>
      )}
    </div>
  )
}

function PriceSheet({ open, card, prices, targets, shops, conv, onClose, onArt, onSave, onDelete, onTarget, spot, onSpot }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [price, setPrice] = useState('')
  const [shop, setShop] = useState('')
  const [date, setDate] = useState(localDate())
  const [note, setNote] = useState('')
  const [editId, setEditId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ text: string; undo?: PriceEntry } | null>(null)
  const lastShop = useRef('')
  const [yyt, setYyt] = useState<{ url: string; listings: YytListing[] } | string | null>(null)
  const [autoShop, setAutoShop] = useState(false)
  // where the chosen shop is (from search, Near me or your saved shops)
  const [shopSpot, setShopSpot] = useState<Spot | null>(null)
  const [naming, setNaming] = useState<string | null>(null)
  const [finding, setFinding] = useState(false)
  const [confirmAll, setConfirmAll] = useState(false)
  useEffect(() => {
    if (!open) return
    let live = true
    setYyt(null)
    loadYyt(open.cardId).then(d => live && setYyt(d), (e: Error) => live && setYyt(e.message || 'error'))
    return () => { live = false }
  }, [open?.cardId])
  // if location is already allowed, fill in the shop you're standing in
  useEffect(() => {
    if (!open || open.prefill) return
    let live = true
    locationAllowed().then(ok => (ok ? getSpot() : null)).then(here => {
      if (!live || !here) return
      onSpot(here)
      const near = yourShopsNear(prices, here, 150)[0]
      if (near) { setShop(near.name); setShopSpot({ lat: near.lat, lng: near.lng }); setAutoShop(true) }
    }).catch(() => {})
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.cardId])

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal?.()
    if (!open && d.open) d.close?.()
  }, [open])
  // fresh form for each card; switching version keeps what you typed
  useEffect(() => {
    setEditId(null); setMsg(null); setDate(localDate()); setNote(''); setAutoShop(false); setShopSpot(null); setNaming(null); setFinding(false)
    setPrice(open?.prefill ? String(open.prefill.priceYen) : '')
    setShop(open?.prefill?.shop ?? lastShop.current)
  }, [open?.cardId, open?.prefill])
  useEffect(() => { setEditId(null); setMsg(null); setConfirmAll(false) }, [open?.art])

  if (!open) return <dialog ref={ref} onClose={onClose} className="hidden" />
  const versions = card ? cardVersions(card) : []
  const { variant } = splitArt(open.art)
  const pickedRaw = splitArt(open.art).base
  const picked = pickedRaw === open.cardId ? null : pickedRaw // which picture
  const variants = [...new Set([...variantsOf(prices, open.cardId, picked), ...(variant ? [variant] : [])])].sort()
  // shops you used most recently first, for one-tap picking
  const recentShops = (() => {
    const last = new Map<string, { name: string; at: string }>()
    for (const p of prices) { const k = shopKey(p.shop); if (!last.has(k) || p.seenOn > last.get(k)!.at) last.set(k, { name: p.shop.trim(), at: p.seenOn }) }
    return [...last.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6).map(x => x.name)
  })()
  const v = versionOf(card, open.art)
  const key = versionKey(open.cardId, open.art)
  const mine = prices.filter(p => versionKey(p.cardId, p.art) === key)
  const sum = mine.length ? summarise(mine)[0] : null
  const n = Math.round(Number(price.replace(/[^\d]/g, '')))
  const vd = editId ? null : verdict(n, shop, mine)
  const target = targets.find(t => t.cardId === open.cardId && t.art === open.art)
  const max = sum ? sum.worst.priceYen : 1

  const startEdit = (p: PriceEntry) => { setEditId(p.id); setPrice(String(p.priceYen)); setShop(p.shop); setDate(p.seenOn); setNote(p.note); setMsg(null) }
  const reset = () => { setEditId(null); setPrice(''); setNote(''); setDate(localDate()) }
  const save = async () => {
    if (!(n > 0)) return setMsg({ text: 'Enter the price' })
    if (!shop.trim()) return setMsg({ text: 'Which shop?' })
    setSaving(true)
    const old = editId ? prices.find(p => p.id === editId) : undefined
    // only a known shop spot is saved, never just where your phone is
    const at = shopSpot ?? savedShopSpot(prices, shop)
    const where = old ? { lat: old.lat ?? null, lng: old.lng ?? null } : at ? { lat: at.lat, lng: at.lng } : {}
    const ok = await onSave({ id: editId ?? undefined, cardId: open.cardId, art: open.art, shop: shop.trim(), priceYen: n, seenOn: date || localDate(), note, ...where })
    setSaving(false)
    if (ok) { lastShop.current = shop.trim(); setMsg({ text: editId ? 'Updated' : `Logged ${yen(n)} at ${shop.trim()}` }); reset() }
  }
  const remove = (p: PriceEntry) => { onDelete(p); setMsg({ text: `Deleted ${yen(p.priceYen)} at ${p.shop}`, undo: p }) }
  const removeAll = () => { for (const p of mine) onDelete(p); setConfirmAll(false); setMsg({ text: `Deleted ${mine.length} price${mine.length > 1 ? 's' : ''} for this version` }) }

  const tone = { best: 'bg-ok/15 text-ok', close: 'bg-fin/15 text-fin', over: 'bg-bad/15 text-bad' }

  return (
    <dialog ref={ref} onClose={onClose} onClick={e => { if (e.target === ref.current) onClose() }}
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/60 sm:m-auto sm:max-w-lg" aria-label={card?.name ?? open.cardId}>
      <div className="max-h-[90vh] overflow-y-auto rounded-t-2xl border-t border-line bg-panel p-4 pb-[calc(1rem+env(safe-area-inset-bottom)+var(--overlay-bottom,0px))] text-ink sm:rounded-2xl sm:border">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line sm:hidden" />
        <div tabIndex={-1} autoFocus className="outline-none" />
        <div className="flex gap-3">
          <div className="w-28 shrink-0 sm:w-36"><CardImage key={key} cardId={open.cardId} card={card} src={v?.imageUrl} /></div>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">{open.cardId}</p>
            <h2 className="text-xl font-bold leading-tight">{card?.name ?? 'Unknown card'}</h2>
            <p className="mt-1 text-sm"><span className={open.art ? 'font-semibold text-fin' : ''}>{v?.label ?? 'Normal'}</span>{v?.rarity && <span className="text-muted"> · {v.rarity}</span>}</p>
            {sum ? <>
              <p className="mt-3 text-xs text-muted">Best you've seen</p>
              <p className="font-display text-2xl font-bold leading-tight">{yen(sum.best.priceYen)}</p>
              <p className="text-xs text-muted">{sum.best.shop} · {agoText(sum.best.seenOn)}</p>
            </> : <p className="mt-3 text-xs text-muted">No prices for this version yet.</p>}
          </div>
          <button className="btn-ghost h-10 w-10 shrink-0 p-0 text-lg" onClick={onClose} aria-label="Close">✕</button>
        </div>

        {versions.length > 1 && (
          <ul className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Which version">
            {versions.map(x => {
              const on = x.art === picked
              return (
                <li key={x.art ?? 'normal'} className="w-[4.5rem] shrink-0">
                  <button className={`block w-full rounded-md ring-2 ${on ? 'ring-fin' : 'ring-transparent'}`} onClick={() => onArt(x.art)} aria-pressed={on} aria-label={`${x.label} ${x.rarity}`}>
                    <CardImage cardId={open.cardId} card={card} src={x.imageUrl} />
                  </button>
                  <p className={`mt-1 text-center text-[11px] leading-tight ${on ? 'font-semibold text-fin' : 'text-muted'}`}>{x.label} · {x.rarity}</p>
                </li>
              )
            })}
          </ul>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Which print">
          {(variants.length > 0 || variant) && <button className="chip" aria-pressed={!variant} onClick={() => onArt(picked)}>Standard</button>}
          {variants.map(x => <button key={x} className="chip" aria-pressed={variant === x} onClick={() => onArt(withVariant(picked, x, open.cardId))}>{x}</button>)}
          {naming === null
            ? <button className="chip" onClick={() => setNaming('')}>+ Other print{variants.length ? '' : ' (e.g. no logo)'}</button>
            : <form className="flex w-full gap-2" onSubmit={e => { e.preventDefault(); if (naming.trim()) onArt(withVariant(picked, naming, open.cardId)); setNaming(null) }}>
                <input className="min-w-0 flex-1" value={naming} onChange={e => setNaming(e.target.value)} maxLength={30} placeholder="Name it, e.g. No logo, Promo, Signed" aria-label="Print name" autoFocus />
                <button className="btn-primary">Add</button><button type="button" className="btn-ghost" onClick={() => setNaming(null)}>Cancel</button>
              </form>}
        </div>

        <section className="mt-4 rounded-xl border border-line bg-base p-3">
          <label className="block text-sm font-semibold text-muted" htmlFor="price-now">{editId ? 'Edit price' : 'Price you see'}</label>
          <div className="mt-1 flex items-center gap-2 rounded-lg border border-line bg-panel px-3 focus-within:border-fin">
            <span className="font-display text-2xl text-muted">¥</span>
            <input id="price-now" className="min-w-0 flex-1 border-0 bg-transparent px-0 py-2 font-display !text-3xl font-bold focus:border-0" inputMode="numeric" autoComplete="off" value={price} onChange={e => setPrice(e.target.value)} placeholder="0" />
            {n > 0 && conv(n) && <span className="shrink-0 text-xs text-muted">{conv(n)}</span>}
          </div>

          {vd && n > 0 && (vd.kind === 'none'
            ? <p className="mt-2 rounded-lg bg-raised px-3 py-2 text-sm">First price for this version. Log it so next time you'll know.</p>
            : <div className={`mt-2 rounded-lg px-3 py-2 ${tone[vd.kind]}`}>
                <p className="font-display text-lg font-bold">{vd.kind === 'best' ? 'Cheapest you’ve seen. Buy it' : vd.kind === 'close' ? `Close: ${yen(vd.diff)} more than best` : `Skip it. You'd overpay ${yen(vd.diff)}`}</p>
                <p className="text-sm text-ink">{vd.kind === 'best' ? `${vd.diff ? `${yen(vd.diff)} less than` : 'Same as'} ${vd.vs.shop} (${yen(vd.vs.priceYen)})` : `${vd.vs.shop} had it for ${yen(vd.vs.priceYen)}`}, {agoText(vd.vs.seenOn)}{daysAgo(vd.vs.seenOn) > STALE_DAYS ? ' (old price)' : ''}.</p>
              </div>)}
          {target && n > 0 && !editId && (
            <p className={`mt-2 text-sm ${n <= target.maxYen ? 'text-ok' : 'text-bad'}`}>{n <= target.maxYen ? `Under your max of ${yen(target.maxYen)}` : `${yen(n - target.maxYen)} over your max of ${yen(target.maxYen)}`}</p>
          )}

          <label className="mt-3 block text-sm font-semibold text-muted" htmlFor="price-shop">Shop{autoShop && <span className="ml-1 font-normal text-fin">· filled from your location</span>}</label>
          <input id="price-shop" className="mt-1 w-full" list="price-shops" autoComplete="off" value={shop} onChange={e => { setShop(e.target.value); setAutoShop(false); setShopSpot(null) }} placeholder="Tap a shop below or type it" />
          <datalist id="price-shops">{shops.map(x => <option key={x} value={x} />)}</datalist>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {recentShops.map(x => (
              <button key={x} className="chip" aria-pressed={shopKey(shop) === shopKey(x)} onClick={() => { setShop(x); setShopSpot(null); setAutoShop(false) }}>{x}</button>
            ))}
            {!editId && <button className="chip text-fin" aria-expanded={finding} onClick={() => setFinding(f => !f)}>{finding ? 'Hide map' : '⌖ Find a shop'}</button>}
          </div>
          {finding && !editId && <div className="mt-2 grid grid-cols-2"><ShopFinder prices={prices} spot={spot} onSpot={onSpot} onPick={x => { setShop(x.name); setShopSpot({ lat: x.lat, lng: x.lng }); setAutoShop(false); setFinding(false) }} /></div>}

          <details className="mt-3" open={!!editId || date !== localDate() || !!note}>
            <summary className="cursor-pointer text-sm text-muted">{date === localDate() ? 'Seen today' : `Seen ${date}`}{note ? ` · ${note}` : ''} · change date or add a note</summary>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="min-w-0 text-xs text-muted">Date<input className="mt-1 block w-full min-w-0 appearance-none" type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
              <label className="min-w-0 text-xs text-muted">Note<input className="mt-1 block w-full min-w-0" value={note} maxLength={200} onChange={e => setNote(e.target.value)} placeholder="e.g. 2 left" /></label>
            </div>
          </details>

          <div className="mt-3 flex gap-2">
            <button className="btn-primary flex-1 py-3 text-base" disabled={saving} onClick={save}>{saving ? 'Saving…' : editId ? 'Save changes' : n > 0 && shop.trim() ? `Log ${yen(n)} at ${shop.trim()}` : 'Log this price'}</button>
            {editId && <button className="btn-ghost" onClick={reset}>Cancel</button>}
          </div>
          {editId && <button className="btn-danger mt-2 w-full" onClick={() => { const p = prices.find(x => x.id === editId); if (p) remove(p); reset() }}>Delete this price</button>}
          {msg && <p className="mt-2 text-sm text-muted" role="status">{msg.text}{msg.undo && <button className="ml-2 font-semibold text-fin" onClick={() => { const { id: _id, ...p } = msg.undo!; onSave(p); setMsg(null) }}>Undo</button>}</p>}
        </section>

        <section className="mt-4 rounded-xl border border-line p-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-muted">YUYU-TEI · online</h3>
            {yyt && typeof yyt !== 'string' && <a className="text-xs font-semibold text-fin" href={yyt.url} target="_blank" rel="noreferrer">Open YUYU-TEI</a>}
          </div>
          {yyt === null ? <p className="mt-1 text-sm text-muted">Checking YUYU-TEI…</p>
            : typeof yyt === 'string' ? <p className="mt-1 text-sm text-muted">Couldn't load YUYU-TEI right now. <a className="font-semibold text-fin" href={`https://yuyu-tei.jp/sell/gcg/s/search?search_word=${encodeURIComponent(open.cardId)}`} target="_blank" rel="noreferrer">Open it</a><span className="block text-[11px]">{yyt}</span></p>
            : (() => {
              const ls = yytFor(yyt.listings, picked, v?.rarity ?? '')
              if (!ls.length) return <p className="mt-1 text-sm text-muted">Not listed for this version.</p>
              return <ul className="mt-1">{ls.map((l, i) => (
                <li key={i} className="flex items-center justify-between gap-2 py-1">
                  <span className="min-w-0 truncate text-sm">{l.rarity}{ls.length > 1 ? ` · ${l.name}` : ''} <span className={inStock(l) ? 'text-ok' : 'text-bad'}>{l.stock === null ? '' : inStock(l) ? (typeof l.stock === 'number' ? `${l.stock} left` : 'in stock') : 'sold out'}</span></span>
                  <span className="text-right"><span className="font-display text-lg font-bold">{yen(l.priceYen)}</span>{conv(l.priceYen) && <span className="block text-[11px] text-muted">{conv(l.priceYen)}</span>}</span>
                </li>))}
                {n > 0 && !editId && ls.some(l => inStock(l) && l.priceYen < n) && <li className="text-xs text-fin">YUYU-TEI is {yen(n - Math.min(...ls.filter(inStock).map(l => l.priceYen)))} cheaper online (plus shipping).</li>}
              </ul>
            })()}
        </section>

        <section className="mt-4">
          <h3 className="mb-1 text-sm font-semibold text-muted">By shop · newest price at each</h3>
          {!sum ? <p className="py-2 text-sm text-muted">No prices for this version yet.</p> : (
            <ul>
              {sum.shops.map((s, i) => (
                <li key={s.id} className="border-t border-line py-2 first:border-t-0">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{s.shop}{i === 0 && sum.shops.length > 1 && <span className="ml-1.5 text-[11px] font-semibold text-ok">CHEAPEST</span>}</p>
                      <p className={`text-xs ${daysAgo(s.seenOn) > STALE_DAYS ? 'text-fin' : 'text-muted'}`}>{agoText(s.seenOn)}{s.note && ` · ${s.note}`}</p>
                    </div>
                    <div className="text-right"><p className="font-display text-lg font-bold">{yen(s.priceYen)}</p>{conv(s.priceYen) && <p className="text-[11px] text-muted">{conv(s.priceYen)}</p>}</div>
                    <button className="btn-ghost px-2 py-1 text-xs" onClick={() => startEdit(s)}>Edit / delete</button>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-raised"><div className={`h-full ${i === 0 ? 'bg-ok' : 'bg-muted'}`} style={{ width: `${Math.max(4, (s.priceYen / max) * 100)}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-4 flex items-end gap-2">
          <label className="flex-1 text-xs text-muted">Most I'll pay for this version (¥)
            <input key={key} className="mt-1 w-full" inputMode="numeric" defaultValue={target?.maxYen ?? ''} placeholder="optional"
              onBlur={e => { const m = Math.round(Number(e.target.value.replace(/[^\d]/g, ''))) || 0; if (m !== (target?.maxYen ?? 0)) onTarget({ cardId: open.cardId, art: open.art, maxYen: m }) }} />
          </label>
        </section>

        {mine.length > 0 && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm text-muted">All {mine.length} logged prices · delete</summary>
            <ul className="mt-2 text-sm">
              {[...mine].sort((a, b) => b.seenOn.localeCompare(a.seenOn)).map(p => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-1">
                  <span className="min-w-0 truncate">{p.seenOn} · {p.shop}</span>
                  <span className="flex items-center gap-2"><span className="font-display">{yen(p.priceYen)}</span>
                    <button className="btn-danger px-2 py-1 text-xs" onClick={() => remove(p)} aria-label={`Delete ${yen(p.priceYen)} at ${p.shop}`}>Delete</button></span>
                </li>
              ))}
            </ul>
            {confirmAll
              ? <div className="mt-2 flex gap-2"><button className="btn-danger flex-1 border border-bad/40" onClick={removeAll}>Yes, delete all {mine.length}</button><button className="btn-ghost" onClick={() => setConfirmAll(false)}>Keep</button></div>
              : <button className="btn-danger mt-2 w-full" onClick={() => setConfirmAll(true)}>Delete all prices for this version</button>}
          </details>
        )}
      </div>
    </dialog>
  )
}
