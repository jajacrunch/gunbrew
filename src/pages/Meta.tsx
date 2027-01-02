import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { ColourPip, ColourPips } from '../components/CardImage'
import { DeckGrid } from '../components/DeckGrid'
import { ExportPanel } from '../components/ExportPanel'
import { BuyPanel } from '../components/BuyPanel'
import { BuildList } from '../components/BuildList'
import { useCardSheet } from '../hooks/useCardSheet'
import { ErrorNote, PageTitle } from '../components/Layout'
import { missingCards } from '../lib/stats'
import { ownedCounts } from '../lib/ownership'
import { eventTypeFromName } from '../lib/extras'
import { colourSummary } from '../lib/metaStats'
import { COLOURS, type Colour } from '../lib/types'

const RANK = (r: number) => (r === 1 ? '1st' : r === 2 ? '2nd' : r === 3 ? '3rd' : `${r}th`)

export function Meta() {
  const { data: events, error } = useLoad(() => store.listMeta())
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
      {/* official results only: top 8 lists from BANDAI TCG+, synced each night */}
      <ErrorNote error={error} />
      {store.mode === 'local' && <p className="text-sm text-muted">Sign in to see official tournament results.</p>}
      {store.mode !== 'local' && (events?.length ?? 0) > 0 && (
        <>
          <h2 className="mb-1 text-lg font-semibold">Official tournament results</h2>
          <p className="mb-3 text-xs text-muted">Top 8 decklists from official BANDAI TCG+ events in Japan, added every night. Japan gets new sets first, so some lists use cards not out in English yet.</p>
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
          <BuildList events={shown} rankLabel={RANK} />
          {events && shown.length === 0 && <p className="py-6 text-sm text-muted">No decks match those filters.</p>}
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
      <DeckGrid entries={deck.entries} cards={cards} missing={missing} have={ownedCounts(owned.data)} onCardTap={sheet.open} />
      {missingTotal > 0 && <div className="border-t border-line pt-4"><h2 className="mb-3 text-lg font-semibold">Buy list</h2><BuyPanel deckName={`${deck.player} ${RANK(deck.rank)}`} entries={deck.entries} cards={cards} onCardTap={sheet.open} /></div>}
      <h2 className="border-t border-line pt-4 text-lg font-semibold">Export</h2>
      {sheet.sheet}
      <ExportPanel name={`${deck.player} ${RANK(deck.rank)}, ${ev.name}`} entries={deck.entries} cards={cards} />
    </div>
  )
}
