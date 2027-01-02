// Matchup simulator: the AI plays your deck against every built-in list and reports how it goes.
import { useEffect, useMemo, useRef, useState } from 'react'
import { PageTitle } from '../components/Layout'
import { AI_DECKS, expand } from '../battle/aiDecks'
import { engineProblems } from '../battle/eng/client'
import { runSim } from '../battle/runSim'
import { aggregate, buildJobs, summarise, type SimResult } from '../battle/sim'
import { validateDeck } from '../lib/rules'
import type { Card, Deck } from '../lib/types'
import { engineDeck, toDeckList } from './Battle'

const COUNTS = [10, 20, 50]
const FOES = AI_DECKS.map(d => engineDeck({ name: d.name, main: expand(d.main), resources: expand(d.resources ?? [[10, 'R-001']]) }))
const NAMES = AI_DECKS.map(d => d.name)

export function Simulator({ decks, cards, initialDeck, onExit }: { decks: Deck[]; cards: Map<string, Card>; initialDeck: string; onExit: () => void }) {
  // any playable list counts, built or not: testing before buying is the point
  const [playable, setPlayable] = useState<Deck[] | null>(null)
  useEffect(() => {
    let off = false
    const legal = decks.filter(d => validateDeck(d.entries, cards).length === 0)
    Promise.all(legal.map(async d => ((await engineProblems(engineDeck(toDeckList(d.name, d.entries)))).length ? null : d)))
      .then(x => { if (!off) setPlayable(x.filter((d): d is Deck => !!d)) })
      .catch(() => { if (!off) setPlayable([]) })
    return () => { off = true }
  }, [decks, cards])

  const [deckId, setDeckId] = useState(initialDeck)
  const deck = playable?.find(d => d.id === deckId) ?? playable?.[0]
  const wanted = decks.find(d => d.id === initialDeck)
  const blocked = !!wanted && !!playable && !playable.some(d => d.id === wanted.id)
  const [games, setGames] = useState(20)
  const [results, setResults] = useState<SimResult[]>([])
  const [run, setRun] = useState<{ total: number; deck: string; state: 'running' | 'done' | 'cancelled'; started: number } | null>(null)
  const [slow, setSlow] = useState(false)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  const start = () => {
    if (!deck) return
    stop.current?.()
    const jobs = buildJobs(engineDeck(toDeckList(deck.name, deck.entries)), FOES, games, Math.floor(Math.random() * 2 ** 30))
    setResults([]); setSlow(false)
    setRun({ total: jobs.length, deck: deck.name, state: 'running', started: Date.now() })
    stop.current = runSim(jobs, r => setResults(x => [...x, r]), () => setRun(x => x && { ...x, state: 'done' }), () => setSlow(true))
  }
  const cancel = () => { stop.current?.(); setRun(x => x && { ...x, state: 'cancelled' }) }

  const stats = useMemo(() => aggregate(NAMES, results), [results])
  const running = run?.state === 'running'
  const minsLeft = running && results.length >= 5 ? Math.ceil(((Date.now() - run.started) / results.length) * (run.total - results.length) / 60000) : 0
  const draws = results.filter(r => r.result === 'D').length

  return (
    <>
      <div className="mb-4 flex items-center gap-1 [&>div]:mb-0">
        <button onClick={onExit} aria-label="Back" className="-ml-2 grid h-11 w-11 place-items-center rounded-full">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m15 6-6 6 6 6" /></svg>
        </button>
        <PageTitle>Test your deck</PageTitle>
      </div>
      <div className="flex flex-col gap-3 pb-[max(env(safe-area-inset-bottom),var(--overlay-bottom,0px))]">
        <p className="text-sm text-muted">The AI pilots your deck against each tournament list, taking turns going first. It plays simply, so use the numbers as a guide.</p>
        {!playable ? <p className="text-muted">Checking your decks…</p> : !deck ? <p className="text-sm text-bad">None of your decks can battle yet. A deck has to be legal and use cards the battle engine knows.</p> : (
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-panel p-4">
            {blocked && <p className="text-xs text-bad">{wanted.name} can't battle yet (not legal, or uses cards the engine doesn't know). Pick another.</p>}
            <label className="flex flex-col gap-1.5 text-xs text-muted">Your deck
              <select value={deck.id} disabled={running} onChange={e => setDeckId(e.target.value)} className="h-11 w-full bg-base text-ink">
                {playable.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Games per matchup</span>
              <div role="radiogroup" aria-label="Games per matchup" className="grid grid-cols-3 gap-1 rounded-lg bg-base p-1">
                {COUNTS.map(n => (
                  <button key={n} role="radio" aria-checked={games === n} disabled={running} onClick={() => setGames(n)}
                    className={`h-11 rounded-md text-sm ${games === n ? 'bg-raised font-semibold text-ink' : 'text-muted'}`}>{n}</button>
                ))}
              </div>
              <span className="text-[11px] text-muted">{games * FOES.length} games in all. More games give steadier numbers but take longer.</span>
            </div>
            {running ? <button className="btn-ghost h-12" onClick={cancel}>Cancel</button>
              : <button className="btn-primary h-12" onClick={start}>{run ? 'Run again' : 'Run simulation'}</button>}
          </section>
        )}

        {run && (
          <section aria-label="Results" className="flex flex-col gap-3 rounded-2xl border border-line bg-panel p-4">
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0"><b className="block truncate font-display text-lg">{run.deck}</b>
                <span className="text-xs text-muted" aria-live="polite">{results.length} of {run.total} games{running ? (minsLeft ? ` · about ${minsLeft} min left` : '') : run.state === 'done' ? ' · finished' : ' · stopped'}</span></div>
              <div className="text-right leading-none"><b className="font-display text-3xl text-fin">{stats.games ? `${stats.winPct}%` : '–'}</b><span className="block text-[11px] text-muted">overall wins</span></div>
            </div>
            <div role="progressbar" aria-label="Simulation progress" aria-valuemin={0} aria-valuemax={run.total} aria-valuenow={results.length} className="h-1.5 overflow-hidden rounded bg-raised">
              <div className="h-full bg-fin transition-[width]" style={{ width: `${(results.length / run.total) * 100}%` }} />
            </div>
            {!running && stats.games > 0 && <p className="rounded-xl bg-base px-3 py-2 text-sm">{summarise(stats.rows)}</p>}
            {slow && running && <p className="text-xs text-muted">Running on the main screen on this phone, so it's slower. Keep this page open.</p>}
            <table className="w-full table-fixed text-sm">
              <thead><tr className="text-left text-[11px] text-muted"><th className="w-[44%] font-normal">Matchup</th><th className="w-[16%] text-right font-normal">Games</th><th className="w-[18%] text-right font-normal">Win %</th><th className="text-right font-normal">Avg turns</th></tr></thead>
              <tbody>
                {stats.rows.map(r => (
                  <tr key={r.name} className="border-t border-line align-top">
                    <td className="py-2 pr-2"><span className="block truncate">{r.name}</span>
                      <span className="mt-1 block h-1.5 rounded bg-raised" aria-hidden><span className={`block h-full rounded ${r.winPct >= 55 ? 'bg-ok' : r.winPct <= 45 ? 'bg-bad' : 'bg-fin'}`} style={{ width: `${r.winPct}%` }} /></span></td>
                    <td className="py-2 text-right tabular-nums text-muted">{r.games}</td>
                    <td className="py-2 text-right font-semibold tabular-nums">{r.games ? `${r.winPct}%` : '–'}</td>
                    <td className="py-2 text-right tabular-nums text-muted">{r.games ? r.avgTurns : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {draws > 0 && <p className="text-[11px] text-muted">{draws} game{draws === 1 ? '' : 's'} ran too long and counted as {draws === 1 ? 'a draw' : 'draws'}.</p>}
          </section>
        )}
      </div>
    </>
  )
}
