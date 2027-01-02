import { useMemo, useState } from 'react'
import { store, type Battle, type Result } from '../data'
import { useLoad } from '../hooks/useLoad'
import { ColourPip, ColourPips } from '../components/CardImage'
import { QuickLog } from '../components/QuickLog'
import { ErrorNote, PageTitle } from '../components/Layout'
import { EVENT_TYPES, winRates, type Record3 } from '../lib/extras'
import { groupEvents } from '../lib/events'
import { COLOURS, type Colour } from '../lib/types'

const lastDeck = () => { try { return localStorage.getItem('gcg:lastDeck') } catch { return null } }
const today = () => new Date().toLocaleDateString('en-CA')

function RateTable({ title, rows, colourKeys }: { title: string; rows: [string, Record3][]; colourKeys?: boolean }) {
  if (!rows.length) return null
  return (
    <section>
      <h2 className="mb-2 text-sm text-muted">{title}</h2>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-muted"><th className="pb-1 font-medium">{colourKeys ? 'Opponent' : 'Deck'}</th><th className="pb-1 text-right font-medium">W-L-D</th><th className="pb-1 text-right font-medium">Win %</th></tr></thead>
        <tbody>
          {rows.map(([k, r]) => (
            <tr key={k} className="border-t border-line">
              <td className="py-1.5">{colourKeys ? (k === 'unknown' ? <span className="text-muted">Not recorded</span> : <span className="inline-flex items-center gap-2"><ColourPips colours={k.split('-')} /><span className="capitalize">{k.replace('-', ' / ')}</span></span>) : k}</td>
              <td className="py-1.5 text-right tabular-nums">{r.w}-{r.l}-{r.d}</td>
              <td className={`py-1.5 text-right font-display font-semibold tabular-nums ${r.pct >= 50 ? 'text-ok' : 'text-bad'}`}>{r.w + r.l ? `${r.pct}%` : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export function Log() {
  const battles = useLoad(() => store.listBattles())
  const decks = useLoad(() => store.listDecks())
  const [view, setView] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  const [quick, setQuick] = useState(false)
  const [quickMsg, setQuickMsg] = useState<string | null>(null)
  const logDecks = (decks.data ?? []).map(d => ({ id: d.id, name: d.name, version: d.versions?.at(-1)?.label ?? null }))

  const types = useMemo(() => [...new Set([...EVENT_TYPES, ...(battles.data ?? []).map(b => b.eventType)])], [battles.data])
  const usedTypes = useMemo(() => [...new Set((battles.data ?? []).map(b => b.eventType))], [battles.data])
  const rates = useMemo(() => winRates(battles.data ?? [], view || undefined), [battles.data, view])
  const events = useMemo(() => groupEvents((battles.data ?? []).filter(b => !view || b.eventType === view)), [battles.data, view])
  const sortRows = (m: Record<string, Record3>) => Object.entries(m).sort((a, b) => (b[1].w + b[1].l + b[1].d) - (a[1].w + a[1].l + a[1].d))

  const remove = async (id: string) => {
    if (!confirm('Delete this game from your log?')) return
    setQuickMsg(null)
    try { await store.deleteBattle(id); battles.reload() } catch (e) { setError((e as Error).message) }
  }

  return (
    <>
      <PageTitle action={<button className="btn-primary min-h-11" onClick={() => { setQuickMsg(null); setQuick(true) }}>Log a game</button>}>Battle log</PageTitle>
      <ErrorNote error={error ?? battles.error} />
      {quickMsg && <p className="mb-2 text-sm text-ok" role="status">{quickMsg}</p>}
      {quick && decks.data && battles.data && <QuickLog decks={logDecks} battles={battles.data} onClose={() => setQuick(false)} onSaved={m => { setQuick(false); setQuickMsg(m); battles.reload() }} />}
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted">Detailed entry: date, opponent colours, draw</summary>
        <AddBattle decks={logDecks} types={types} battles={battles.data ?? []} onAdded={battles.reload} />
      </details>

      {usedTypes.length > 0 && (
        <div className="mb-3 mt-6 flex flex-wrap gap-1.5" role="tablist" aria-label="Event type">
          <button className="chip" aria-pressed={view === ''} onClick={() => setView('')}>All events</button>
          {usedTypes.map(t => <button key={t} className="chip" aria-pressed={view === t} onClick={() => setView(t)}>{t}</button>)}
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <RateTable title={`By deck${view ? ` at ${view}` : ''}`} rows={sortRows(rates.byDeck)} />
        <RateTable title={`By opponent colours${view ? ` at ${view}` : ''}`} rows={sortRows(rates.byMatchup)} colourKeys />
      </div>

      {battles.data && battles.data.length === 0 && <p className="mt-6 text-sm text-muted">No matches logged yet. Tap Log a game after your next round.</p>}
      {events.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-1 text-lg font-semibold">Events</h2>
          <ul className="flex flex-col">
            {events.map(ev => (
              <li key={ev.key} className="border-t border-line py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 truncate"><span className="font-semibold">{ev.eventType}</span> <span className="text-muted">with</span> {ev.deckName}{ev.rounds[0]?.deckVersion ? <span className="text-muted"> {ev.rounds[0].deckVersion.split(' ')[0]}</span> : null}</p>
                  <span className="shrink-0 font-display text-xl font-bold tabular-nums">{ev.record}</span>
                </div>
                <p className="text-xs text-muted">{new Date(ev.date + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</p>
                <ol className="mt-2 flex flex-col gap-1">
                  {ev.rounds.map((b, i) => (
                    <li key={b.id} className="flex items-center gap-3 text-sm">
                      <span className="w-6 text-xs text-muted">R{i + 1}</span>
                      <span className={`w-4 font-display font-bold ${b.result === 'W' ? 'text-ok' : b.result === 'L' ? 'text-bad' : 'text-muted'}`}>{b.result}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {b.opponentColours.length ? <ColourPips colours={b.opponentColours} /> : null} {b.opponentNote || (b.opponentColours.length ? '' : <span className="text-muted">Opponent not noted</span>)}
                      </span>
                      <button className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-bad/10 hover:text-bad" onClick={() => remove(b.id)} aria-label={`Delete round ${i + 1}`}>✕</button>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function AddBattle({ decks, types, battles, onAdded }: { decks: { id: string; name: string; version: string | null }[]; types: string[]; battles: Battle[]; onAdded: () => void }) {
  const [deckId, setDeckId] = useState('')
  const [eventType, setEventType] = useState<string>(() => { try { return localStorage.getItem('gcg:lastEvent') ?? 'Shop Battle' } catch { return 'Shop Battle' } })
  const [custom, setCustom] = useState('')
  const [opp, setOpp] = useState<Colour[]>([])
  const [note, setNote] = useState('')
  const [date, setDate] = useState(today())
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const deck = decks.find(d => d.id === deckId) ?? decks.find(d => d.id === lastDeck()) ?? decks[0]
  const typeNow = eventType === '__custom' ? custom.trim() : eventType
  const round = battles.filter(b => b.playedOn === date && b.eventType === typeNow && b.deckName === deck?.name).length + 1

  const add = async (result: Result) => {
    setError(null)
    const type = (eventType === '__custom' ? custom : eventType).trim()
    if (!deck) { setError('Create a deck first, then log matches with it.'); return }
    if (!type) { setError('Enter a name for the event type.'); return }
    try {
      await store.addBattle({ deckId: deck.id, deckName: deck.name, deckVersion: deck.version, eventType: type, opponentColours: opp, opponentNote: note.trim(), result, playedOn: date })
      try { localStorage.setItem('gcg:lastEvent', type); localStorage.setItem('gcg:lastDeck', deck.id) } catch { /* ignore */ }
      if (eventType === '__custom') { setEventType(type); setCustom('') }
      setOpp([]); setNote(''); setSaved(result === 'W' ? 'Win logged' : result === 'L' ? 'Loss logged' : 'Draw logged')
      onAdded()
    } catch (e) { setError((e as Error).message) }
  }

  return (
    <section className="panel flex flex-col gap-3 p-3">
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted">Deck
          <select value={deck?.id ?? ''} onChange={e => setDeckId(e.target.value)}>{decks.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">Date
          <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        </label>
      </div>
      <div>
        <p className="mb-1 text-xs text-muted">Event</p>
        <div className="flex flex-wrap gap-1.5">
          {types.map(t => <button key={t} className="chip" aria-pressed={eventType === t} onClick={() => setEventType(t)}>{t}</button>)}
          <button className="chip" aria-pressed={eventType === '__custom'} onClick={() => setEventType('__custom')}>Other…</button>
        </div>
        {eventType === '__custom' && <input className="mt-2 w-full" placeholder="Event type, e.g. Store Championship" value={custom} onChange={e => setCustom(e.target.value)} maxLength={40} aria-label="Custom event type" />}
      </div>
      <div>
        <p className="mb-1 text-xs text-muted">Opponent colours</p>
        <div className="flex flex-wrap gap-1.5">
          {COLOURS.map(c => (
            <button key={c} className="chip capitalize" aria-pressed={opp.includes(c)} onClick={() => setOpp(p => (p.includes(c) ? p.filter(x => x !== c) : [...p, c]))}><ColourPip colour={c} />{c}</button>
          ))}
        </div>
      </div>
      <input placeholder="Opponent deck (optional), e.g. Strike Freedom" value={note} onChange={e => setNote(e.target.value)} aria-label="Opponent deck" />
      <p className="-mb-1 text-xs text-muted">Round {round} result</p>
      <div className="grid grid-cols-3 gap-2">
        <button className="btn bg-ok/15 py-3 text-ok hover:bg-ok/25" onClick={() => add('W')}>Win</button>
        <button className="btn bg-bad/15 py-3 text-bad hover:bg-bad/25" onClick={() => add('L')}>Loss</button>
        <button className="btn-ghost py-3" onClick={() => add('D')}>Draw</button>
      </div>
      {saved && <p className="text-sm text-ok" role="status">{saved}</p>}
    </section>
  )
}
