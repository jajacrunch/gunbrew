import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { useBottomSheet } from '../hooks/useBottomSheet'
import { useFx } from '../hooks/useFx'
import { CardImage, ColourPip, ZoomCard } from '../components/CardImage'
import { ErrorNote, PageTitle } from '../components/Layout'
import { formatConverted } from '../lib/currency'
import { searchCards } from '../lib/cardSearch'
import { yen } from '../lib/buyList'
import { NOTE_LEFTOVERS, NOTE_PRICES } from '../lib/priceSeed'
import {
  agoText, cardVersions, customId, customName, isCustom, missingArtIds, splitArt, variantsOf, withVariant, daysAgo, localDate, shopKey, STALE_DAYS, summarise, verdict, versionKey, versionOf,
  type PriceEntry, type PriceTarget, type Summary,
} from '../lib/prices'
import { COLOURS, type Card, type Colour } from '../lib/types'
import { getSpot, locationAllowed, mapShopsNear, savedShopSpot, searchShops, yourShopsNear, type ShopSuggestion, type Spot } from '../lib/places'
import { inStock, yytSearchUrl, type YytListing } from '../lib/yuyutei'

// keeps one broken card view from blanking the whole app
class Safe extends Component<{ children: ReactNode; onReset?: () => void }, { err: string | null }> {
  state = { err: null as string | null }
  static getDerivedStateFromError(e: Error) { return { err: e.message } }
  render() {
    if (!this.state.err) return this.props.children
    return <div className="panel p-4 text-sm"><p className="font-semibold">Something went wrong here.</p><p className="mt-1 text-xs text-muted">{this.state.err}</p>
      <button className="btn-ghost mt-3" onClick={() => { this.setState({ err: null }); this.props.onReset?.() }}>Close and try again</button></div>
  }
}

type Prefill = { shop: string; priceYen: number; leftover?: number }
type Open = { cardId: string; art: string | null; prefill?: Prefill }
type Sort = 'recent' | 'low' | 'high' | 'gap' | 'colour' | 'number' | 'name'
const SORTS: [Sort, string][] = [['recent', 'Recent'], ['low', 'Cheapest'], ['high', 'Priciest'], ['gap', 'Biggest gap'], ['colour', 'Colour'], ['number', 'Card no.'], ['name', 'A–Z']]

const PRINT_PRESETS = ['Winner promo', 'Shop battle promo', 'NTC promo', 'Event promo', 'No logo', 'Pre-release', 'Signed']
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
  const searching = find.trim().length >= 2
  const sums = useMemo(() => summarise(all), [all])
  const shops = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of all) if (!m.has(shopKey(p.shop))) m.set(shopKey(p.shop), p.shop.trim())
    return [...m.values()].sort()
  }, [all])
  const found = useMemo(() => (cards && find.trim().length >= 2 ? searchCards(cards.values(), find, 24) : []), [cards, find])

  const nameOf = (s: Summary) => cards?.get(s.cardId)?.name ?? (isCustom(s.cardId) ? customName(s.cardId) : s.cardId)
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
      if (!p.id) setFind('') // ready for the next card once you close this one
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
        placeholder="Search a card to check its price" />
      <p className="mb-4 text-xs text-muted">{searching ? '' : 'Card number, name, pilot, group or series. Try GD05-017, Nu, Setsuna, CB.'}</p>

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
      {find.trim().length >= 2 && (
        <div className={`mb-6 rounded-lg border border-dashed border-line px-3 py-2.5 text-sm ${found.length ? '' : 'mt-1'}`}>
          {found.length === 0 && <p className="mb-1">No card matches “{find}”.</p>}
          <p className="text-muted">{found.length ? 'Not the card you want? ' : 'Promo or collab card not in the list? '}
            <button className="font-semibold text-fin" onClick={() => { setOpen({ cardId: customId(find), art: null, prefill: pending ?? undefined }); setPending(null) }}>Add “{find.trim()}” as its own card</button></p>
        </div>
      )}

      {all.length === 0 && (
        <section className="panel mb-6 p-4">
          <h2 className="text-lg font-semibold">Start with your shop notes</h2>
          <p className="mt-1 text-sm text-muted">{NOTE_PRICES.length} prices from your notes are matched to the right cards. Add them, then check each picture.</p>
          <button className="btn-primary mt-3" disabled={importing} onClick={importNotes}>{importing ? 'Adding…' : `Add ${NOTE_PRICES.length} prices`}</button>
        </section>
      )}

      {all.length > 0 && leftovers.length > 0 && (!searching || pending) && (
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

      {all.length > 0 && (!searching || list.length > 0) && (
        <section>
          {searching && <h2 className="mb-2 text-sm font-semibold text-muted">Your prices for these cards</h2>}
          <div className="-mx-4 mb-3 flex items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" aria-label="Sort and filter">
            <select value={sort} onChange={e => setSort(e.target.value as Sort)} className="!w-[8.5rem] shrink-0 rounded-full py-1.5 pl-3 pr-8 text-sm" aria-label="Sort">
              {SORTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
            <span className="h-6 w-px shrink-0 bg-line" />
            <button className="chip shrink-0" aria-pressed={!shop} onClick={() => setShop('')}>All shops</button>
            {shops.map(x => <button key={x} className="chip shrink-0" aria-pressed={shop === shopKey(x)} onClick={() => { setShop(shop === shopKey(x) ? '' : shopKey(x)); setRenaming(null) }}>{x}</button>)}
            {colours.length > 1 && <span className="h-6 w-px shrink-0 bg-line" />}
            {colours.length > 1 && colours.map(c => (
              <button key={c} className="chip shrink-0 px-2.5 capitalize" aria-pressed={colour === c} aria-label={`${c} cards only`} title={c} onClick={() => setColour(colour === c ? '' : c)}><ColourPip colour={c} />{colour === c && c}</button>
            ))}
          </div>
          {shop && renaming !== null ? (
            <form className="mb-3 flex gap-2" onSubmit={e => { e.preventDefault(); renameShop(shop, renaming) }}>
              <input className="min-w-0 flex-1" value={renaming} onChange={e => setRenaming(e.target.value)} aria-label="Shop name" autoFocus />
              <button className="btn-primary">Save</button><button type="button" className="btn-ghost" onClick={() => setRenaming(null)}>Cancel</button>
            </form>
          ) : null}
          {shop && renaming !== null && (
            <div className="mb-3 grid grid-cols-2">
              <p className="col-span-2 mb-1 text-xs text-muted">Or find the real shop on the map. It also saves where the shop is, so it fills in when you're there.</p>
              <ShopFinder prices={all} spot={spot} onSpot={setSpot} onPick={x => renameShop(shop, x.name, { lat: x.lat, lng: x.lng })} />
            </div>
          )}
          {shop && renaming === null && (
            <p className="mb-3 text-xs text-muted">Don't know this shop's real name? <button className="font-semibold text-fin" onClick={() => setRenaming(shops.find(x => shopKey(x) === shop) ?? '')}>Rename it</button> and every price there updates.</p>
          )}
          <ul className="grid divide-y divide-line border-y border-line sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0">
            {list.map(s => {
              const card = cards.get(s.cardId), v = versionOf(card, s.art)
              const t = targets.data!.find(x => x.cardId === s.cardId && x.art === s.art)
              return (
                <li key={s.key}>
                  <button className="flex w-full gap-3 py-3 text-left" onClick={() => setOpen({ cardId: s.cardId, art: s.art })}>
                    <div className="w-14 shrink-0"><CardImage cardId={s.cardId} card={card} src={v?.imageUrl} /></div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{nameOf(s)}</p>
                      <p className="text-xs text-muted">{isCustom(s.cardId) ? 'Not in card list' : s.cardId} · <span className={s.art ? 'text-fin' : ''}>{v ? `${v.label}${v.rarity ? ` · ${v.rarity}` : ''}` : 'Normal'}</span></p>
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

      <Safe onReset={() => setOpen(null)}><PriceSheet open={open} card={open ? cards.get(open.cardId) : undefined} prices={all} targets={targets.data} shops={shops} conv={conv}
        onClose={() => setOpen(null)} onArt={art => setOpen(o => (o ? { ...o, art } : o))}
        onSave={savePrice} onDelete={deletePrice} onTarget={setTarget} spot={spot} onSpot={setSpot} /></Safe>
    </>
  )
}

interface SheetProps {
  open: Open | null; card?: Card; prices: PriceEntry[]; targets: PriceTarget[]; shops: string[]; conv: (n: number) => string | null
  onClose: () => void; onArt: (art: string | null) => void
  onSave: (p: Omit<PriceEntry, 'id'> & { id?: string }) => Promise<boolean>; onDelete: (p: PriceEntry) => void; onTarget: (t: PriceTarget) => void
  spot: Spot | null; onSpot: (s: Spot) => void
}

// YUYU-TEI prices saved by the Gunbrew Shortcut (YUYU-TEI blocks servers, so your phone fetches the page)
type YytData = { url: string; listings: YytListing[]; fetchedAt: string | null }
const yytCache = new Map<string, Promise<YytData>>()
function loadYyt(cardId: string, fresh = false): Promise<YytData> {
  if (fresh || !yytCache.has(cardId)) {
    const p = fetch(`/api/yyt?card=${encodeURIComponent(cardId)}`, { cache: 'no-store' }).then(async r => {
      const d = await r.json().catch(() => null)
      if (!r.ok || !d || !Array.isArray(d.listings)) throw new Error(d?.error ?? 'YUYU-TEI prices didn\'t load')
      return { url: d.url ?? yytSearchUrl(cardId), listings: d.listings, fetchedAt: d.fetchedAt ?? null } as YytData
    })
    p.catch(() => yytCache.delete(cardId))
    yytCache.set(cardId, p)
  }
  return yytCache.get(cardId)!
}
const SHORTCUT = 'Gunbrew YUYU-TEI'
const SHORTCUT_KEY = 'gcg:yyt-shortcut'
const shortcutReady = () => { try { return localStorage.getItem(SHORTCUT_KEY) === '1' } catch { return false } }
const agoTime = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false)
  return (
    <span className="mt-1 flex items-center gap-2 rounded-md bg-raised px-2 py-1.5">
      <code className="min-w-0 flex-1 truncate text-xs">{value}</code>
      <button type="button" className="shrink-0 text-xs font-semibold text-fin" onClick={() => navigator.clipboard?.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1500) }, () => {})}>{done ? 'Copied' : `Copy ${label}`}</button>
    </span>
  )
}

function YytPanel({ cardId, art, rarity, priceNow, conv }: { cardId: string; art: string | null; rarity: string; priceNow: number; conv: (n: number) => string | null }) {
  const [data, setData] = useState<YytData | string | null>(null)
  const [waiting, setWaiting] = useState<number | null>(null) // when the Shortcut was started
  const [setup, setSetup] = useState(false)
  useEffect(() => {
    let live = true
    setData(null); setWaiting(null); setSetup(false)
    loadYyt(cardId).then(d => live && setData(d), (e: Error) => live && setData(e.message))
    return () => { live = false }
  }, [cardId])
  // when you come back from the Shortcut, pick up the new prices (retries while the save lands)
  useEffect(() => {
    if (waiting == null) return
    let tries = 0, timer = 0
    const check = () => {
      if (document.visibilityState !== 'visible') return
      loadYyt(cardId, true).then(d => {
        setData(d)
        if (d.fetchedAt && Date.parse(d.fetchedAt) >= waiting - 5000) setWaiting(null)
        else if (++tries < 4) timer = window.setTimeout(check, 2000)
      }, () => {})
    }
    document.addEventListener('visibilitychange', check)
    return () => { document.removeEventListener('visibilitychange', check); clearTimeout(timer) }
  }, [waiting, cardId])
  const run = () => {
    try { localStorage.setItem(SHORTCUT_KEY, '1') } catch { /* ignore */ }
    setSetup(false); setWaiting(Date.now())
    window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT)}&input=text&text=${encodeURIComponent(yytSearchUrl(cardId))}`
  }
  const d = typeof data === 'object' ? data : null
  const ls = d ? yytFor(d.listings, art, rarity) : []
  const cheapest = ls.filter(inStock).sort((a, b) => a.priceYen - b.priceYen)[0]

  return (
    <section className="mt-4 rounded-xl border border-line p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-muted">YUYU-TEI · online</h3>
        {d?.fetchedAt && <span className="text-xs text-muted">checked {agoTime(d.fetchedAt)}</span>}
      </div>

      {data === null ? <p className="mt-1 text-sm text-muted">Loading…</p>
        : typeof data === 'string' ? <p className="mt-1 text-sm text-muted">Couldn't load saved prices. <span className="text-[11px]">{data}</span></p>
        : !d!.fetchedAt ? <p className="mt-1 text-sm text-muted">No YUYU-TEI price yet for this card.</p>
        : ls.length === 0 ? <p className="mt-1 text-sm text-muted">YUYU-TEI doesn't list this version.</p>
        : <ul className="mt-1">{ls.map((l, i) => (
            <li key={i} className="flex items-center justify-between gap-2 py-1">
              <span className="min-w-0 text-sm"><span className="font-semibold">{l.rarity}</span>{ls.length > 1 && <span className="text-muted"> · {l.name}</span>}
                <span className={`ml-1.5 text-xs ${inStock(l) ? 'text-ok' : 'text-bad'}`}>{inStock(l) ? (typeof l.stock === 'number' ? `${l.stock} left` : 'in stock') : 'sold out'}</span></span>
              <span className="shrink-0 text-right"><span className="font-display text-lg font-bold">{yen(l.priceYen)}</span>{conv(l.priceYen) && <span className="block text-[11px] text-muted">{conv(l.priceYen)}</span>}</span>
            </li>))}
          </ul>}
      {cheapest && priceNow > 0 && cheapest.priceYen < priceNow && <p className="mt-1 text-xs text-fin">YUYU-TEI is {yen(priceNow - cheapest.priceYen)} cheaper online (plus shipping).</p>}

      {waiting != null && <p className="mt-2 rounded-lg bg-fin/10 px-3 py-2 text-sm">Getting prices… When the Shortcut finishes, tap <b>◀ Gunbrew</b> at the top-left to come back.</p>}

      {setup ? (
        <div className="mt-3 rounded-lg bg-base p-3 text-sm">
          <p className="font-semibold">One-time setup (about a minute)</p>
          <p className="mt-0.5 text-xs text-muted">YUYU-TEI blocks Gunbrew's server, so your phone fetches the page and Gunbrew reads it.</p>
          <ol className="mt-2 list-decimal space-y-2.5 pl-5">
            <li>Open the <b>Shortcuts</b> app and tap <b>+</b>. Rename it:<CopyRow label="name" value={SHORTCUT} /></li>
            <li>Add <b>Get Contents of URL</b>. Tap the blue <b>URL</b> and pick <b>Shortcut Input</b>.</li>
            <li>Add another <b>Get Contents of URL</b> and set its URL to:<CopyRow label="link" value={`${location.origin}/api/yyt`} />
              Tap <b>›</b> to show more, then set <b>Method</b> to <b>POST</b> and <b>Request Body</b> to <b>File</b>. For the file, pick <b>Contents of URL</b>.</li>
            <li>Tap <b>Done</b>.</li>
          </ol>
          <div className="mt-3 flex gap-2">
            <button className="btn-primary flex-1" onClick={run}>I made it. Get price</button>
            <button className="btn-ghost" onClick={() => setSetup(false)}>Later</button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          <button className="btn-ghost flex-1" onClick={() => (shortcutReady() ? run() : setSetup(true))}>{d?.fetchedAt ? 'Refresh YUYU-TEI price' : 'Get YUYU-TEI price'}</button>
          <a className="btn-ghost shrink-0" href={yytSearchUrl(cardId)} target="_blank" rel="noreferrer">Open site</a>
        </div>
      )}
      {!setup && shortcutReady() && <button className="mt-2 text-xs text-muted underline" onClick={() => setSetup(true)}>Shortcut not working? See setup again</button>}
    </section>
  )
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
  const panel = useBottomSheet<HTMLDivElement>(!!open, onClose)
  const [price, setPrice] = useState('')
  const [shop, setShop] = useState('')
  const [date, setDate] = useState(localDate())
  const [note, setNote] = useState('')
  const [editId, setEditId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ text: string; undo?: PriceEntry; ok?: boolean } | null>(null)
  // a success message fades after a few seconds
  useEffect(() => { if (!msg?.ok) return; const t = setTimeout(() => setMsg(m => (m === msg ? null : m)), 3500); return () => clearTimeout(t) }, [msg])
  const lastShop = useRef('')
  const [autoShop, setAutoShop] = useState(false)
  // where the chosen shop is (from search, Near me or your saved shops)
  const [shopSpot, setShopSpot] = useState<Spot | null>(null)
  const [naming, setNaming] = useState<string | null>(null)
  const [finding, setFinding] = useState(false)
  const [confirmAll, setConfirmAll] = useState(false)
  // alt arts missing from the card list: show the ones the image server actually has
  const [found, setFound] = useState<string[]>([])
  useEffect(() => {
    setFound([])
    if (!card) return
    let live = true
    for (const id of missingArtIds(card)) {
      const img = new Image()
      img.onload = () => live && img.naturalWidth >= 200 && setFound(f => (f.includes(id) ? f : [...f, id]))
      img.src = cardVersions(card, [id]).find(v => v.art === id)!.imageUrl
    }
    return () => { live = false }
  }, [card])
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
  const logged = prices.filter(p => p.cardId === open.cardId).map(p => splitArt(p.art).base).filter((b): b is string => !!b && b.startsWith(`${open.cardId}_p`))
  const versions = card ? cardVersions(card, [...found, ...logged]) : []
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
    if (ok) { lastShop.current = shop.trim(); setMsg({ text: editId ? 'Price updated' : `Logged ${yen(n)} at ${shop.trim()}`, ok: true }); reset() }
  }
  const remove = (p: PriceEntry) => { onDelete(p); setMsg({ text: `Deleted ${yen(p.priceYen)} at ${p.shop}`, undo: p }) }
  const removeAll = () => { for (const p of mine) onDelete(p); setConfirmAll(false); setMsg({ text: `Deleted ${mine.length} price${mine.length > 1 ? 's' : ''} for this version` }) }

  const tone = { best: 'bg-ok/15 text-ok', close: 'bg-fin/15 text-fin', over: 'bg-bad/15 text-bad' }

  return (
    <dialog ref={ref} onClose={onClose} onClick={e => { if (e.target === ref.current) onClose() }}
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/60 sm:m-auto sm:max-w-lg" aria-label={card?.name ?? open.cardId}>
      <div ref={panel} className="max-h-[90vh] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-line bg-panel p-4 pb-[calc(1rem+env(safe-area-inset-bottom)+var(--overlay-bottom,0px))] text-ink sm:rounded-2xl sm:border">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line sm:hidden" />
        <div tabIndex={-1} autoFocus className="outline-none" />
        <div className="flex gap-3">
          <div className="w-28 shrink-0 sm:w-36"><ZoomCard key={key} cardId={open.cardId} card={card} src={v?.imageUrl} /></div>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">{isCustom(open.cardId) ? 'Not in the card list' : open.cardId}</p>
            <h2 className="text-xl font-bold leading-tight">{card?.name ?? (isCustom(open.cardId) ? customName(open.cardId) : 'Unknown card')}</h2>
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
          <ul data-no-swipe className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Which version">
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
            ? <button className="chip" onClick={() => setNaming('')}>+ Other print{variants.length ? '' : ' (promo, no logo…)'}</button>
            : <div className="w-full rounded-lg border border-line bg-base p-3">
                <p className="text-sm font-semibold">Which print is it?</p>
                <p className="text-xs text-muted">For the picture you picked above. Each print keeps its own prices.</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {PRINT_PRESETS.filter(x => !variants.includes(x)).map(x => <button key={x} className="chip" onClick={() => { onArt(withVariant(picked, x, open.cardId)); setNaming(null) }}>{x}</button>)}
                </div>
                <form className="mt-2 flex gap-2" onSubmit={e => { e.preventDefault(); if (naming.trim()) onArt(withVariant(picked, naming, open.cardId)); setNaming(null) }}>
                  <input className="min-w-0 flex-1" value={naming} onChange={e => setNaming(e.target.value)} maxLength={30} placeholder="Or type a name" aria-label="Print name" />
                  <button className="btn-primary" disabled={!naming.trim()}>Add</button><button type="button" className="btn-ghost" onClick={() => setNaming(null)}>Cancel</button>
                </form>
              </div>}
        </div>

        <section className="mt-4 rounded-xl border border-line bg-base p-3">
          <label className="block text-sm font-semibold text-muted" htmlFor="price-now">{editId ? 'Edit price' : 'Price you see'}</label>
          <div className="mt-1 flex items-center gap-2 rounded-lg border border-line bg-panel px-3 focus-within:border-fin">
            <span className="font-display text-2xl text-muted">¥</span>
            <input id="price-now" className="min-w-0 flex-1 border-0 bg-transparent px-0 py-2 font-display !text-3xl font-bold placeholder:font-sans placeholder:!text-lg placeholder:font-normal focus:border-0" inputMode="numeric" autoComplete="off" value={price} onChange={e => setPrice(e.target.value)} placeholder="Type price" />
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

          <div className="sticky bottom-0 z-10 -mx-3 mt-3 flex gap-2 rounded-b-xl bg-base px-3 pb-1 pt-2">
            <button className="btn-primary flex-1 py-3 text-base" disabled={saving} onClick={save}>{saving ? 'Saving…' : editId ? 'Save changes' : n > 0 && shop.trim() ? `Log ${yen(n)} at ${shop.trim()}` : 'Log this price'}</button>
            {editId && <button className="btn-ghost" onClick={reset}>Cancel</button>}
          </div>
          {editId && <button className="btn-danger mt-2 w-full" onClick={() => { const p = prices.find(x => x.id === editId); if (p) remove(p); reset() }}>Delete this price</button>}
          {msg && <p className={`mt-2 text-sm ${msg.ok ? 'rounded-lg bg-ok/15 px-3 py-2 font-semibold text-ok' : 'text-muted'}`} role="status">{msg.ok && '✓ '}{msg.text}{msg.undo && <button className="ml-2 font-semibold text-fin" onClick={() => { const { id: _id, ...p } = msg.undo!; onSave(p); setMsg(null) }}>Undo</button>}</p>}
        </section>

        {isCustom(open.cardId) ? (
          <a className="btn-ghost mt-4 w-full" href={`https://yuyu-tei.jp/sell/gcg/s/search?search_word=${encodeURIComponent(customName(open.cardId))}`} target="_blank" rel="noreferrer">Search YUYU-TEI for it</a>
        ) : <YytPanel cardId={open.cardId} art={picked} rarity={v?.rarity ?? ''} priceNow={editId ? 0 : n} conv={conv} />}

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
