import { useMemo, useState } from 'react'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { CardImage } from '../components/CardImage'
import { ErrorNote, PageTitle } from '../components/Layout'
import { toBuyList, yuyuteiSearchUrl, type CollectionItem } from '../lib/extras'
import type { Card } from '../lib/types'

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <span className="w-14 text-xs text-muted">{label}</span>
      <button className="btn-ghost h-7 w-7 p-0" onClick={() => onChange(Math.max(0, value - 1))} aria-label={`${label} minus one`}>−</button>
      <span className="w-6 text-center font-display tabular-nums">{value}</span>
      <button className="btn-ghost h-7 w-7 p-0" onClick={() => onChange(value + 1)} aria-label={`${label} plus one`}>+</button>
    </div>
  )
}

function Row({ cardId, card, item, need, onSet, extra }: { cardId: string; card?: Card; item: CollectionItem; need?: number; onSet: (i: CollectionItem) => void; extra?: React.ReactNode }) {
  return (
    <li className="flex gap-3 py-3">
      <div className="w-16 shrink-0"><CardImage cardId={cardId} card={card} /></div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate font-semibold">{card?.name ?? cardId}</p>
          <span className="shrink-0 text-xs text-muted">{cardId}</span>
        </div>
        {need != null && <p className="text-xs text-muted">Decks need {need}</p>}
        <Stepper label="Owned" value={item.owned} onChange={owned => onSet({ ...item, owned })} />
        <Stepper label="Ordered" value={item.ordered} onChange={ordered => onSet({ ...item, ordered })} />
        {extra}
      </div>
    </li>
  )
}

export function Collection() {
  const cards = useCards()
  const decks = useLoad(() => store.listDecks())
  const col = useLoad(() => store.getCollection())
  const [error, setError] = useState<string | null>(null)
  const [find, setFind] = useState('')

  const set = async (cardId: string, item: CollectionItem) => {
    col.setData(c => ({ ...c, [cardId]: item }))
    try { await store.setCollection(cardId, item) } catch (e) { setError((e as Error).message); col.reload() }
  }

  const built = useMemo(() => (decks.data ?? []).filter(d => d.status === 'built').map(d => d.entries), [decks.data])
  const wish = useMemo(() => (decks.data ?? []).filter(d => d.status === 'wishlist').map(d => d.entries), [decks.data])
  const c = col.data ?? {}
  const toBuy = useMemo(() => toBuyList(built, wish, c), [built, wish, c])
  const onTheWay = useMemo(() => Object.entries(c).filter(([, v]) => v.ordered > 0), [c])
  const totalToBuy = toBuy.reduce((n, r) => n + r.toBuy, 0)
  const found = useMemo(() => {
    const t = find.trim().toLowerCase()
    if (!cards || t.length < 2) return []
    return [...cards.values()].filter(x => x.id.toLowerCase().includes(t) || x.name.toLowerCase().includes(t)).slice(0, 12)
  }, [find, cards])

  if (!cards || !col.data || !decks.data) return <p className="text-muted">Loading…</p>

  return (
    <>
      <PageTitle>Collection</PageTitle>
      <ErrorNote error={error ?? col.error ?? decks.error} />

      <section className="mb-6">
        <h2 className="mb-1 text-lg font-semibold">To buy <span className="font-display text-fin">{totalToBuy}</span></h2>
        <p className="mb-3 text-sm text-muted">Cards your decks still need, cards marked missing, and single cards you added to the buy list.</p>
        {toBuy.length === 0 ? <p className="py-6 text-sm text-muted">Nothing to buy. Tap any card and choose Add to buy list, or plan a deck in Want to build.</p> : (
          <ul className="grid divide-y divide-line border-y border-line sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0">
            {toBuy.map(r => (
              <Row key={r.cardId} cardId={r.cardId} card={cards.get(r.cardId)} item={c[r.cardId] ?? { owned: r.owned, ordered: r.ordered }} need={r.need}
                onSet={i => set(r.cardId, i)}
                extra={<div className="flex items-center justify-between"><span className="text-sm">Buy <b className="text-fin">{r.toBuy}</b></span>
                  {(c[r.cardId]?.wanted ?? 0) > 0 && <button className="btn-ghost py-1 text-xs" onClick={() => set(r.cardId, { ...c[r.cardId], wanted: 0 })}>Remove</button>}
                  <a className="btn-ghost py-1 text-xs" href={yuyuteiSearchUrl(r.cardId)} target="_blank" rel="noreferrer">YUYU-TEI price</a></div>} />
            ))}
          </ul>
        )}
      </section>

      {onTheWay.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-3 text-lg font-semibold">On the way</h2>
          <ul className="grid divide-y divide-line border-y border-line sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0">
            {onTheWay.map(([id, v]) => (
              <Row key={id} cardId={id} card={cards.get(id)} item={v} onSet={i => set(id, i)}
                extra={<button className="btn-primary self-start py-1 text-xs" onClick={() => set(id, { ...v, owned: v.owned + v.ordered, ordered: 0 })}>Mark {v.ordered} arrived</button>} />
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-lg font-semibold">Add cards you own</h2>
        <input type="search" placeholder="Search name or number" value={find} onChange={e => setFind(e.target.value)} className="mb-3 w-full" aria-label="Find a card" />
        <ul className="grid divide-y divide-line border-y border-line sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0">
          {found.map(x => <Row key={x.id} cardId={x.id} card={x} item={c[x.id] ?? { owned: 0, ordered: 0 }} onSet={i => set(x.id, i)} />)}
        </ul>
      </section>
    </>
  )
}
