import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { store, type MetaEvent } from '../data'
import { useLoad } from '../hooks/useLoad'
import { builtDeckName, rankBuildable, type Buildable } from '../lib/buildable'
import { yen } from '../lib/buyList'
import { ColourPips } from './CardImage'
import { ErrorNote } from './Layout'

// winning decks ranked by how much of each you already own
export function BuildList({ events, rankLabel }: { events: MetaEvent[]; rankLabel: (r: number) => string }) {
  const col = useLoad(() => store.getCollection())
  const nav = useNavigate()
  const [count, setCount] = useState(5)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ranked = useMemo(() => rankBuildable(events, col.data ?? {}), [events, col.data])
  const hasCards = Object.values(col.data ?? {}).some(v => v.owned > 0)

  const build = async ({ deck, event }: Buildable) => {
    setBusy(true); setError(null)
    try {
      const d = await store.saveDeck({ name: builtDeckName(deck.colours, event.name, deck.rank), visibility: 'private', entries: deck.entries, status: 'wishlist' })
      nav(`/decks/${d.id}`)
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }

  if (!col.data || !ranked.length) return <ErrorNote error={col.error} />
  return (
    <section aria-label="What can I build?" className="mb-6">
      <h2 className="mb-1 text-lg font-semibold">What can I build?</h2>
      <ErrorNote error={error} />
      {!hasCards ? <p className="text-sm text-muted">Mark the cards you own in <Link to="/collection" className="underline">Collection</Link> to see which of these decks you're closest to.</p> : <>
        <ul className="flex flex-col gap-2">
          {ranked.slice(0, count).map(r => (
            <li key={r.deck.id} className="panel p-3">
              <Link to={`/meta/${r.event.id}/${r.deck.rank}`} className="flex items-center gap-2 text-sm hover:text-fin">
                <ColourPips colours={r.deck.colours} />
                <b className="font-display text-fin">{rankLabel(r.deck.rank)}</b>
                <span className="min-w-0 flex-1 truncate">{r.event.name}</span>
              </Link>
              <div className="my-2 h-1.5 rounded bg-raised"><div className="h-1.5 rounded bg-fin" style={{ width: `${r.pct * 100}%` }} /></div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted">You own <b className="text-ink">{r.owned}/{r.need}</b>{r.priceYen != null && <><br />{yen(r.priceYen)} to finish</>}</p>
                <button className="btn-ghost min-h-11 shrink-0" disabled={busy} onClick={() => build(r)}>Build this deck</button>
              </div>
            </li>
          ))}
        </ul>
        {ranked.length > count && <button className="btn-ghost mt-2 min-h-11 w-full" onClick={() => setCount(c => c + 10)}>Show more</button>}
      </>}
    </section>
  )
}
