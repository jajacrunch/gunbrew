import { useState } from 'react'
import { store, type Battle, type Result } from '../data'
import { coloursFor, joinNote, opponentName, QUICK_EVENTS, recentOpponents, type Score } from '../lib/quickLog'
import { Sheet } from './Sheet'

export interface LogDeck { id: string; name: string; version: string | null }
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }

export function QuickLog({ decks, battles, onSaved, onClose }: { decks: LogDeck[]; battles: Battle[]; onSaved: (msg: string) => void; onClose: () => void }) {
  const [deckId, setDeckId] = useState('')
  const [opponent, setOpponent] = useState('')
  const [score, setScore] = useState<Score | null>(null)
  const [event, setEvent] = useState<string>(() => QUICK_EVENTS.find(e => e === read('gcg:lastEvent')) ?? QUICK_EVENTS[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // last used deck, unless you pick another
  const deck = [deckId, read('gcg:lastDeck'), battles[0]?.deckId].map(id => decks.find(d => d.id === id)).find(Boolean) ?? decks[0]
  const typed = opponent.trim().toLowerCase()
  const recent = recentOpponents(battles, 50).filter(n => n.toLowerCase() !== typed && n.toLowerCase().includes(typed)).slice(0, 6)

  const save = async (result: Result) => {
    if (!deck || busy) return
    setBusy(true); setError(null)
    try {
      const name = opponentName(opponent)
      await store.addBattle({ deckId: deck.id, deckName: deck.name, deckVersion: deck.version, eventType: event, opponentColours: coloursFor(battles, name), opponentNote: joinNote(name, score, result), result, playedOn: new Date().toLocaleDateString('en-CA') })
      try { localStorage.setItem('gcg:lastDeck', deck.id); localStorage.setItem('gcg:lastEvent', event) } catch { /* ignore */ }
      onSaved(result === 'W' ? 'Win logged' : 'Loss logged')
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }

  return (
    <Sheet title="Log a game" onClose={onClose}>
      {!deck ? <p className="text-sm text-muted">Create a deck first, then log games with it.</p> : (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-xs text-muted">My deck
            <select className="min-h-11" value={deck.id} onChange={e => setDeckId(e.target.value)}>{decks.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          </label>
          <div className="flex flex-col gap-1.5">
            <input className="min-h-11" value={opponent} onChange={e => setOpponent(e.target.value)} maxLength={60} placeholder="Opponent deck (optional)" aria-label="Opponent deck" />
            {recent.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto" data-no-swipe aria-label="Recent opponents">
                {recent.map(n => <button key={n} className="chip min-h-11 shrink-0 px-3.5" onClick={() => setOpponent(n)}>{n}</button>)}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Event type">
            {QUICK_EVENTS.map(t => <button key={t} className="chip min-h-11 px-3.5" aria-pressed={event === t} onClick={() => setEvent(t)}>{t === 'Shop Battle' ? 'Shop battle' : t}</button>)}
          </div>
          <div className="flex items-center gap-1.5" role="group" aria-label="Score">
            <span className="mr-auto text-xs text-muted">Games score (optional)</span>
            {(['2-0', '2-1'] as const).map(s => <button key={s} className="chip min-h-11 min-w-14 justify-center" aria-pressed={score === s} onClick={() => setScore(score === s ? null : s)}>{s.replace('-', '–')}</button>)}
          </div>
          {error && <p className="text-sm text-bad" role="alert">{error}</p>}
          <p className="-mb-1 text-xs text-muted">Tap the result to save</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn min-h-16 bg-ok/20 text-lg text-ok" disabled={busy} onClick={() => save('W')}>Win</button>
            <button className="btn min-h-16 bg-bad/20 text-lg text-bad" disabled={busy} onClick={() => save('L')}>Loss</button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
