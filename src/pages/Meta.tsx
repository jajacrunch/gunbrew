import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { ColourPip, ColourPips } from '../components/CardImage'
import { DeckGrid } from '../components/DeckGrid'
import { ExportPanel } from '../components/ExportPanel'
import { BuyPanel } from '../components/BuyPanel'
import { useCardSheet } from '../hooks/useCardSheet'
import { ErrorNote, PageTitle } from '../components/Layout'
import { missingCards } from '../lib/stats'
import { eventTypeFromName } from '../lib/extras'
import { COLOURS, type Colour } from '../lib/types'

const RANK = (r: number) => (r === 1 ? '1st' : r === 2 ? '2nd' : r === 3 ? '3rd' : `${r}th`)

export function Meta() {
  const { data: events, error, reload } = useLoad(() => store.listMeta())
  const [colours, setColours] = useState<Colour[]>([])
  const [type, setType] = useState('')
  const types = useMemo(() => [...new Set((events ?? []).map(ev => eventTypeFromName(ev.name)))], [events])
  const shown = useMemo(() => (events ?? []).filter(ev => !type || eventTypeFromName(ev.name) === type).map(ev => ({
    ...ev, decks: ev.decks.filter(d => colours.every(c => d.colours.includes(c))),
  })).filter(ev => ev.decks.length > 0), [events, colours, type])

  return (
    <>
      <PageTitle>Top decks</PageTitle>
      <ErrorNote error={error} />
      {store.mode === 'local' ? (
        <p className="py-8 text-sm text-muted">Tournament results come from BANDAI TCG+ once the app is online with accounts. In offline mode there's nothing to show here yet.</p>
      ) : (
        <>
          <ImportEvent onDone={reload} />
          {types.length > 1 && (
            <div className="mb-2 flex flex-wrap gap-1.5" aria-label="Filter by event type">
              <button className="chip" aria-pressed={type === ''} onClick={() => setType('')}>All events</button>
              {types.map(t => <button key={t} className="chip" aria-pressed={type === t} onClick={() => setType(t)}>{t}</button>)}
            </div>
          )}
          <div className="mb-4 flex flex-wrap gap-1.5" aria-label="Filter by colour">
            {COLOURS.map(c => (
              <button key={c} className="chip capitalize" aria-pressed={colours.includes(c)}
                onClick={() => setColours(p => (p.includes(c) ? p.filter(x => x !== c) : [...p, c]))}><ColourPip colour={c} />{c}</button>
            ))}
          </div>
          {events && shown.length === 0 && <p className="py-8 text-sm text-muted">{events.length ? 'No decks match those colours.' : 'No results yet. New BANDAI TCG+ results are checked every night, or paste a results link above.'}</p>}
          <div className="flex flex-col gap-4">
            {shown.map(ev => (
              <section key={ev.id} className="border-t border-line pt-3">
                <div className="flex items-start justify-between gap-2"><h2 className="font-display text-lg font-semibold leading-snug">{ev.name}</h2><span className="chip shrink-0">{eventTypeFromName(ev.name)}</span></div>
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
    const d = await store.saveDeck({ name: `${deck.player} (${RANK(deck.rank)}) copy`, visibility: 'private', entries: deck.entries })
    nav(`/builder/${d.id}`)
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
        <button className="btn-primary" onClick={copyDeck}>Copy to my decks</button>
      </div>
      <DeckGrid entries={deck.entries} cards={cards} missing={missing} onCardTap={sheet.open} />
      {missingTotal > 0 && <div className="border-t border-line pt-4"><h2 className="mb-3 text-lg font-semibold">Buy list</h2><BuyPanel deckName={`${deck.player} ${RANK(deck.rank)}`} entries={deck.entries} cards={cards} onCardTap={sheet.open} /></div>}
      <h2 className="border-t border-line pt-4 text-lg font-semibold">Export</h2>
      {sheet.sheet}
      <ExportPanel name={`${deck.player} ${RANK(deck.rank)}, ${ev.name}`} entries={deck.entries} cards={cards} />
    </div>
  )
}
