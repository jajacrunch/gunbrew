import { useEffect, useMemo, useRef, useState } from 'react'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { useFx } from '../hooks/useFx'
import { CardImage } from '../components/CardImage'
import { ErrorNote, PageTitle } from '../components/Layout'
import { formatConverted } from '../lib/currency'
import { searchCards } from '../lib/cardSearch'
import { yen } from '../lib/buyList'
import { NOTE_LEFTOVERS, NOTE_PRICES } from '../lib/priceSeed'
import {
  agoText, cardVersions, daysAgo, localDate, shopKey, STALE_DAYS, summarise, verdict, versionKey, versionOf,
  type PriceEntry, type PriceTarget, type Summary,
} from '../lib/prices'
import type { Card } from '../lib/types'

type Prefill = { shop: string; priceYen: number; leftover?: number }
type Open = { cardId: string; art: string | null; prefill?: Prefill }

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
  const [sort, setSort] = useState<'name' | 'gap' | 'recent'>('recent')
  const [open, setOpen] = useState<Open | null>(null)
  const [pending, setPending] = useState<Prefill | null>(null)
  const [done, setDone] = useState<number[]>(readDone)
  const [importing, setImporting] = useState(false)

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
    const t = find.trim().toLowerCase()
    if (t.length >= 2) { const ids = new Set(found.map(c => c.id)); l = l.filter(s => ids.has(s.cardId)) }
    const cmp = sort === 'gap' ? (a: Summary, b: Summary) => b.gap - a.gap
      : sort === 'recent' ? (a: Summary, b: Summary) => b.lastSeen.localeCompare(a.lastSeen) || nameOf(a).localeCompare(nameOf(b))
      : (a: Summary, b: Summary) => nameOf(a).localeCompare(nameOf(b))
    return [...l].sort(cmp)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sums, shop, sort, found, find, cards])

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
            <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} className="ml-auto py-1 text-sm" aria-label="Sort">
              <option value="recent">Recently seen</option><option value="gap">Biggest price gap</option><option value="name">A–Z</option>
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
        onSave={savePrice} onDelete={deletePrice} onTarget={setTarget} />
    </>
  )
}

interface SheetProps {
  open: Open | null; card?: Card; prices: PriceEntry[]; targets: PriceTarget[]; shops: string[]; conv: (n: number) => string | null
  onClose: () => void; onArt: (art: string | null) => void
  onSave: (p: Omit<PriceEntry, 'id'> & { id?: string }) => Promise<boolean>; onDelete: (p: PriceEntry) => void; onTarget: (t: PriceTarget) => void
}

function PriceSheet({ open, card, prices, targets, shops, conv, onClose, onArt, onSave, onDelete, onTarget }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [price, setPrice] = useState('')
  const [shop, setShop] = useState('')
  const [date, setDate] = useState(localDate())
  const [note, setNote] = useState('')
  const [editId, setEditId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ text: string; undo?: PriceEntry } | null>(null)
  const lastShop = useRef('')

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal?.()
    if (!open && d.open) d.close?.()
  }, [open])
  // fresh form for each card/version
  useEffect(() => {
    setEditId(null); setMsg(null); setDate(localDate()); setNote('')
    setPrice(open?.prefill ? String(open.prefill.priceYen) : '')
    setShop(open?.prefill?.shop ?? lastShop.current)
  }, [open?.cardId, open?.art, open?.prefill])

  if (!open) return <dialog ref={ref} onClose={onClose} className="hidden" />
  const versions = card ? cardVersions(card) : []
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
    const ok = await onSave({ id: editId ?? undefined, cardId: open.cardId, art: open.art, shop: shop.trim(), priceYen: n, seenOn: date || localDate(), note })
    setSaving(false)
    if (ok) { lastShop.current = shop.trim(); setMsg({ text: editId ? 'Updated' : `Logged ${yen(n)} at ${shop.trim()}` }); reset() }
  }
  const remove = (p: PriceEntry) => { onDelete(p); setMsg({ text: `Deleted ${yen(p.priceYen)} at ${p.shop}`, undo: p }) }

  const tone = { best: 'bg-ok/15 text-ok', close: 'bg-fin/15 text-fin', over: 'bg-bad/15 text-bad' }

  return (
    <dialog ref={ref} onClose={onClose} onClick={e => { if (e.target === ref.current) onClose() }}
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/60 sm:m-auto sm:max-w-lg" aria-label={card?.name ?? open.cardId}>
      <div className="max-h-[90vh] overflow-y-auto rounded-t-2xl border-t border-line bg-panel p-4 pb-[calc(1rem+env(safe-area-inset-bottom)+var(--overlay-bottom,0px))] text-ink sm:rounded-2xl sm:border">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line sm:hidden" />
        <div className="flex gap-4">
          <div className="w-32 shrink-0 sm:w-40"><CardImage key={key} cardId={open.cardId} card={card} src={v?.imageUrl} /></div>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">{open.cardId}</p>
            <h2 className="text-xl font-bold leading-tight">{card?.name ?? 'Unknown card'}</h2>
            <p className="mt-1 text-sm"><span className={open.art ? 'font-semibold text-fin' : ''}>{v?.label ?? 'Normal'}</span>{v?.rarity && <span className="text-muted"> · {v.rarity}</span>}</p>
            {card?.trait && <p className="mt-0.5 text-xs text-muted">{card.trait}</p>}
            {sum && <p className="mt-3 text-xs text-muted">Best seen</p>}
            {sum && <p className="font-display text-2xl font-bold">{yen(sum.best.priceYen)} <span className="text-sm font-normal text-muted">{sum.best.shop}</span></p>}
          </div>
          <button className="btn-ghost h-9 w-9 shrink-0 p-0" onClick={onClose} aria-label="Close">✕</button>
        </div>

        {versions.length > 1 && (
          <ul className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Which version">
            {versions.map(x => (
              <li key={x.art ?? 'normal'} className="w-16 shrink-0">
                <button className={`block w-full rounded-md ring-2 ${x.art === open.art ? 'ring-fin' : 'ring-transparent'}`} onClick={() => onArt(x.art)} aria-pressed={x.art === open.art}>
                  <CardImage cardId={open.cardId} card={card} src={x.imageUrl} />
                </button>
                <p className={`mt-0.5 text-center text-[11px] leading-tight ${x.art === open.art ? 'font-semibold text-fin' : 'text-muted'}`}>{x.label}<br />{x.rarity}</p>
              </li>
            ))}
          </ul>
        )}

        <section className="mt-4 rounded-xl border border-line bg-base p-3">
          <h3 className="mb-2 text-sm font-semibold text-muted">{editId ? 'Edit price' : 'Price I see now'}</h3>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-muted">Price (¥)<input className="mt-1 w-full" inputMode="numeric" value={price} onChange={e => setPrice(e.target.value)} placeholder="2780" /></label>
            <label className="text-xs text-muted">Shop<input className="mt-1 w-full" list="price-shops" value={shop} onChange={e => setShop(e.target.value)} placeholder="Kirin" /></label>
            <label className="text-xs text-muted">Date<input className="mt-1 w-full" type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
            <label className="text-xs text-muted">Note<input className="mt-1 w-full" value={note} maxLength={200} onChange={e => setNote(e.target.value)} placeholder="optional" /></label>
          </div>
          <datalist id="price-shops">{shops.map(s => <option key={s} value={s} />)}</datalist>
          {vd && n > 0 && (vd.kind === 'none'
            ? <p className="mt-3 rounded-lg bg-raised px-3 py-2 text-sm">Nothing to compare yet. Log it so next time you'll know.</p>
            : <div className={`mt-3 rounded-lg px-3 py-2 ${tone[vd.kind]}`}>
                <p className="font-display text-lg font-bold">{vd.kind === 'best' ? 'Cheapest you’ve seen. Buy it' : vd.kind === 'close' ? `Close: ${yen(vd.diff)} more than best` : `Skip it. You'd overpay ${yen(vd.diff)}`}</p>
                <p className="text-sm text-ink">{vd.kind === 'best' ? (vd.diff ? `${yen(vd.diff)} less than ` : 'Same as ') : ''}{vd.vs.shop}{vd.kind === 'best' ? '' : ' had it for'} {vd.kind === 'best' ? `(${yen(vd.vs.priceYen)})` : yen(vd.vs.priceYen)}, {agoText(vd.vs.seenOn)}{daysAgo(vd.vs.seenOn) > STALE_DAYS ? ' (old price)' : ''}.</p>
              </div>)}
          {target && n > 0 && !editId && (
            <p className={`mt-2 text-sm ${n <= target.maxYen ? 'text-ok' : 'text-bad'}`}>{n <= target.maxYen ? `Under your max of ${yen(target.maxYen)}` : `${yen(n - target.maxYen)} over your max of ${yen(target.maxYen)}`}</p>
          )}
          <div className="mt-3 flex gap-2">
            <button className="btn-primary flex-1" disabled={saving} onClick={save}>{editId ? 'Save changes' : 'Log this price'}</button>
            {editId && <button className="btn-ghost" onClick={reset}>Cancel</button>}
          </div>
          {msg && <p className="mt-2 text-sm text-muted" role="status">{msg.text}{msg.undo && <button className="ml-2 font-semibold text-fin" onClick={() => { const { id: _id, ...p } = msg.undo!; onSave(p); setMsg(null) }}>Undo</button>}</p>}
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
                    <button className="btn-ghost px-2 py-1 text-xs" onClick={() => startEdit(s)}>Edit</button>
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
            <summary className="cursor-pointer text-sm text-muted">All {mine.length} logged prices</summary>
            <ul className="mt-2 text-sm">
              {[...mine].sort((a, b) => b.seenOn.localeCompare(a.seenOn)).map(p => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-1">
                  <span className="min-w-0 truncate">{p.seenOn} · {p.shop}</span>
                  <span className="flex items-center gap-2"><span className="font-display">{yen(p.priceYen)}</span>
                    <button className="btn-danger px-2 py-1 text-xs" onClick={() => remove(p)} aria-label={`Delete ${yen(p.priceYen)} at ${p.shop}`}>Delete</button></span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </dialog>
  )
}
