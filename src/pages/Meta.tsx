import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { CardImage, ColourPip, ColourPips } from '../components/CardImage'
import { DeckGrid } from '../components/DeckGrid'
import { ExportPanel } from '../components/ExportPanel'
import { BuyPanel } from '../components/BuyPanel'
import { useCardSheet } from '../hooks/useCardSheet'
import { ErrorNote, PageTitle } from '../components/Layout'
import { missingCards } from '../lib/stats'
import { eventTypeFromName } from '../lib/extras'
import { archetypeCard, colourSummary, titleCase, type MetaSnapshot } from '../lib/metaStats'
import { COLOURS, type Colour } from '../lib/types'

const RANK = (r: number) => (r === 1 ? '1st' : r === 2 ? '2nd' : r === 3 ? '3rd' : `${r}th`)

const TIER_STYLE: Record<string, string> = { S: 'bg-fin text-fin-ink', A: 'bg-c-blue/80 text-white', B: 'bg-raised text-ink', Fringe: 'bg-panel text-muted' }

function TopDecks() {
  const cards = useCards()
  const [snap, setSnap] = useState<MetaSnapshot | null>(null)
  useEffect(() => { fetch('/meta.json').then(r => r.json()).then(setSnap).catch(() => setSnap(null)) }, [])
  if (!snap) return null
  const max = Math.max(...snap.archetypes.map(a => a.metaSharePct), 1)
  return (
    <section className="mb-8">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">Top decks right now</h2>
        <span className="text-xs text-muted">{snap.format} format</span>
      </div>
      <p className="mb-3 text-xs text-muted">From {snap.deckTotal} top-8 decks at recent tournaments, updated {new Date(snap.snapshotDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}.</p>
      <ol className="flex flex-col">
        {snap.archetypes.map((a, i) => {
          const card = cards ? archetypeCard(a.name, cards.values()) : undefined
          return (
          <li key={a.slug} className="border-t border-line py-2.5">
            <a href={a.url} target="_blank" rel="noreferrer" className="flex items-center gap-3">
              <span className="w-4 text-right font-display text-sm text-muted">{i + 1}</span>
              <div className="w-10 shrink-0">{card ? <CardImage cardId={card.id} card={card} /> : <div className="aspect-[63/88] rounded-md bg-raised" />}</div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium">{card?.name ?? titleCase(a.name)}</span>
                  <span className={`shrink-0 whitespace-nowrap rounded px-1.5 text-[10px] font-bold ${TIER_STYLE[a.tier] ?? TIER_STYLE.B}`}>{a.tier === 'Fringe' ? 'Fringe' : `Tier ${a.tier}`}</span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <ColourPips colours={a.colors.map(c => c.toLowerCase())} />
                  <div className="h-1.5 flex-1 rounded bg-raised"><div className="h-1.5 rounded bg-fin" style={{ width: `${(a.metaSharePct / max) * 100}%` }} /></div>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-display text-lg font-bold tabular-nums">{Math.round(a.metaSharePct)}%</p>
                <p className="whitespace-nowrap text-[11px] text-muted">{a.firstPlaceCount ? `${a.firstPlaceCount}W ` : ''}{a.top8Count} top 8</p>
              </div>
            </a>
          </li>
          )
        })}
      </ol>
      <p className="mt-2 text-[11px] text-muted">Tap a deck to see its lists on <a className="underline" href={snap.url} target="_blank" rel="noreferrer">Deckodex</a>.</p>
    </section>
  )
}

export function Meta() {
  const { data: events, error, reload } = useLoad(() => store.listMeta())
  const [colours, setColours] = useState<Colour[]>([])
  const [type, setType] = useState('')
  const types = useMemo(() => [...new Set((events ?? []).map(ev => eventTypeFromName(ev.name)))], [events])
  const shown = useMemo(() => (events ?? []).filter(ev => !type || eventTypeFromName(ev.name) === type).map(ev => ({
    ...ev, decks: ev.decks.filter(d => colours.every(c => d.colours.includes(c))),
  })).filter(ev => ev.decks.length > 0), [events, colours, type])
  const summary = useMemo(() => colourSummary(events ?? []).slice(0, 6), [events])

  return (
    <>
      <PageTitle>Meta</PageTitle>
      <TopDecks />
      <h2 className="mb-1 text-lg font-semibold">Japan tournament results</h2>
      <p className="mb-3 text-xs text-muted">Top 8 decklists from BANDAI TCG+ events, checked every night.</p>
      <ErrorNote error={error} />
      {store.mode === 'local' ? (
        <p className="py-6 text-sm text-muted">These show up once you're signed in to the online version.</p>
      ) : (
        <>
          <ImportEvent onDone={reload} />
          {summary.length > 0 && (
            <div className="mb-5">
              <p className="mb-2 text-xs text-muted">Most played colours in these results</p>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
                {summary.map(r => (
                  <li key={r.key} className="flex items-center gap-2 text-sm">
                    <ColourPips colours={r.colours} /><span className="flex-1 capitalize">{r.key.replace('-', ' / ')}</span>
                    <span className="tabular-nums text-muted">{r.share}%{r.wins ? `, ${r.wins}W` : ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {types.length > 1 && (
            <div className="mb-2 flex flex-wrap gap-1.5" aria-label="Filter by event type">
              <button className="chip" aria-pressed={type === ''} onClick={() => setType('')}>All events</button>
              {types.map(t => <button key={t} className="chip" aria-pressed={type === t} onClick={() => setType(t)}>{t}</button>)}
            </div>
          )}
          {(events?.length ?? 0) > 0 && (
            <div className="mb-4 flex flex-wrap gap-1.5" aria-label="Filter by colour">
              {COLOURS.map(c => (
                <button key={c} className="chip capitalize" aria-pressed={colours.includes(c)}
                  onClick={() => setColours(p => (p.includes(c) ? p.filter(x => x !== c) : [...p, c]))}><ColourPip colour={c} />{c}</button>
              ))}
            </div>
          )}
          {events && shown.length === 0 && <p className="py-6 text-sm text-muted">{events.length ? 'No decks match those filters.' : 'No results yet. Paste a BANDAI TCG+ results link above to add one.'}</p>}
          <div className="flex flex-col gap-4">
            {shown.map(ev => (
              <section key={ev.id} className="border-t border-line pt-3">
                <div className="flex items-start justify-between gap-2"><h3 className="font-display text-lg font-semibold leading-snug">{ev.name}</h3><span className="chip shrink-0">{eventTypeFromName(ev.name)}</span></div>
                <p className="mb-2 text-xs text-muted">{[ev.eventDate, ev.store].filter(Boolean).join(', ')} <a href={ev.sourceUrl} target="_blank" rel="noreferrer" className="underline">BANDAI TCG+</a></p>
                <ul className="divide-y divide-line">
                  {ev.decks.map(d => (
                    <li key={d.id}>
                      <Link to={`/meta/${ev.id}/${d.rank}`} className="flex items-center gap-3 py-2 hover:text-fin">
                        <span className="w-10 font-display font-bold text-fin">{RANK(d.rank)}</span>
                        <span className="flex-1 truncate">{d.player}</span>
                        <ColourPips colours={d.colours} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  )
}

function ImportEvent({ onDone }: { onDone: () => void }) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null)
    try { setMsg({ ok: true, text: await store.importEvent(url) }); setUrl(''); onDone() }
    catch (err) { setMsg({ ok: false, text: (err as Error).message }) }
    setBusy(false)
  }
  return (
    <form onSubmit={submit} className="mb-4 flex flex-col gap-2">
      <div className="flex gap-2">
        <input type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="Paste a BANDAI TCG+ results link" className="min-w-0 flex-1" aria-label="BANDAI TCG+ results link" required />
        <button className="btn-ghost" disabled={busy}>{busy ? 'Importing…' : 'Import'}</button>
      </div>
      {msg && <p className={`text-sm ${msg.ok ? 'text-ok' : 'text-bad'}`} role="status">{msg.text}</p>}
    </form>
  )
}

export function MetaDeckPage() {
  const { eventId, rank } = useParams()
  const nav = useNavigate()
  const cards = useCards()
  const { data: events, error } = useLoad(() => store.listMeta())
  const owned = useLoad(() => store.getCollection())
  const ev = events?.find(e => e.id === eventId)
  const deck = ev?.decks.find(d => String(d.rank) === rank)
  const missing = useMemo(() => {
    if (!deck || !owned.data) return {}
    const m = new Map(Object.entries(owned.data).map(([k, v]) => [k, v.owned]))
    return Object.fromEntries(missingCards(deck.entries, m).map(e => [e.cardId, e.qty]))
  }, [deck, owned.data])
  const missingTotal = Object.values(missing).reduce((a, b) => a + b, 0)
  const sheet = useCardSheet(cards)

  const copyDeck = async () => {
    if (!deck || !ev) return
    const d = await store.saveDeck({ name: `${deck.player} (${RANK(deck.rank)})`, visibility: 'private', entries: deck.entries, status: 'wishlist' })
    nav(`/decks/${d.id}`)
  }

  if (error) return <ErrorNote error={error} />
  if (!events || !cards) return <p className="text-muted">Loading…</p>
  if (!ev || !deck) return <p className="text-muted">That deck isn't available.</p>
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link to="/meta" className="text-sm text-muted hover:text-ink">← Top decks</Link>
        <h1 className="mt-1 text-2xl font-bold">{deck.player}</h1>
        <p className="text-sm text-muted">{RANK(deck.rank)} place, {ev.name}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">{missingTotal ? <>You're missing <b className="text-fin">{missingTotal}</b> cards</> : 'You own every card in this deck'}</p>
        <button className="btn-primary" onClick={copyDeck}>Save to Want to build</button>
      </div>
      <DeckGrid entries={deck.entries} cards={cards} missing={missing} onCardTap={sheet.open} />
      {missingTotal > 0 && <div className="border-t border-line pt-4"><h2 className="mb-3 text-lg font-semibold">Buy list</h2><BuyPanel deckName={`${deck.player} ${RANK(deck.rank)}`} entries={deck.entries} cards={cards} onCardTap={sheet.open} /></div>}
      <h2 className="border-t border-line pt-4 text-lg font-semibold">Export</h2>
      {sheet.sheet}
      <ExportPanel name={`${deck.player} ${RANK(deck.rank)}, ${ev.name}`} entries={deck.entries} cards={cards} />
    </div>
  )
}
