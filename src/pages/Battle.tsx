import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { store } from '../data'
import { ErrorNote, PageTitle } from '../components/Layout'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { validateDeck } from '../lib/rules'
import type { Card, Deck, DeckEntry } from '../lib/types'
import { sfx } from '../battle/sfx'
import { Art } from '../battle/Faces'
import { useEngineMatch } from '../battle/useEngineMatch'
import { BoardE } from '../battle/BoardE'
import type { EngineDeck, View } from '../battle/eng/types'
import { engineProblems } from '../battle/eng/client'
import { AI_DECKS, expand } from '../battle/aiDecks'
import type { CardDb } from '../battle/BoardE'
import type { Difficulty } from '../battle/eng/ai'
import { OnlineSetup } from '../battle/Online'
import { Simulator } from './Simulator'
import { ReplayList, ReplayViewer } from './Replays'
import { listReplays, type Replay } from '../lib/replays'
import { markPlayed, recordGame } from '../battle/recordGame'
import { nextTip, passed } from '../battle/tips'
import { CoachBubble } from '../battle/Coach'

export function toDeckList(name: string, entries: DeckEntry[]): DeckList {
  const expand = (zone: DeckEntry['zone']) => entries.filter(e => e.zone === zone).flatMap(e => Array<string>(e.qty).fill(e.cardId))
  return { name, main: expand('main'), resources: expand('resource') }
}

// the AI plays a built-in tournament list, or a copy of your deck
function aiDeck(pick: string, mine: Deck): DeckList {
  const d = AI_DECKS.find(x => x.id === pick)
  if (d) return { name: d.name, main: expand(d.main), resources: expand(d.resources ?? [[10, 'R-001']]) }
  return toDeckList(`Copy of ${mine.name}`, mine.entries)
}

const DOT: Record<string, string> = { blue: '#4c7df0', green: '#3fae6a', red: '#e0503f', white: '#d9d3c2', purple: '#9a6be0' }

// engine refusal → one plain sentence
function friendlyProblem(problems: string[], cards: Map<string, Card>): string {
  const unknown = problems.map(p => p.match(/^([A-Z0-9]+-\d+)\S*: unknown card/)?.[1]).filter((x): x is string => !!x)
  if (unknown.length) return `Not in battles yet: ${[...new Set(unknown)].slice(0, 2).map(n => cards.get(n)?.name ?? n).join(', ')}${unknown.length > 2 ? '…' : ''}`
  return problems[0]
}

export interface DeckList { name: string; main: string[]; resources: string[] }

const LEVELS: [Difficulty, string][] = [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]

export function Battle() {
  const cards = useCards()
  const { data: decks, error } = useLoad(() => store.listDecks())
  const [level, setLevel] = useState<Difficulty>(() => { try { return (localStorage.getItem('gcg:ai') as Difficulty) || 'normal' } catch { return 'normal' } })
  const [deckId, setDeckId] = useState<string>(() => { try { return localStorage.getItem('gcg:battleDeck') ?? '' } catch { return '' } })
  const [aiPick, setAiPick] = useState<string>(() => { try { return localStorage.getItem('gcg:aiDeck') ?? AI_DECKS[0].id } catch { return AI_DECKS[0].id } })
  useEffect(() => { try { localStorage.setItem('gcg:aiDeck', aiPick) } catch { /* ignore */ } }, [aiPick])
  const [game, setGame] = useState<{ mine: DeckList; theirs: DeckList; deck: Deck; round: number } | null>(null)
  const [params, setParams] = useSearchParams()
  const joinCode = (params.get('join') ?? '').toUpperCase().slice(0, 6)
  const roomId = params.get('room') ?? ''
  const [online, setOnline] = useState(!!joinCode || !!roomId)
  // sub-screens live in the address, so the back button works
  const sim = params.get('sim'), replaysOpen = params.has('replays')
  const [watching, setWatching] = useState<Replay | null>(null)
  // sub-screens open as a new history entry, so Back (and their own Back button) return here
  const loc = useLocation(), nav = useNavigate()
  const openSub = (p: Record<string, string>) => setParams(p, { state: { inApp: true } })
  const closeSub = () => { if ((loc.state as { inApp?: boolean } | null)?.inApp) nav(-1); else setParams({}, { replace: true }) }
  const openReplay = (r: Replay) => { setWatching(r); openSub({ replays: '', watch: '1' }) }
  // Back (or ‹) left the replay: only when the address goes from watching to not watching
  const hadWatch = useRef(params.has('watch'))
  useEffect(() => {
    const has = params.has('watch')
    if (hadWatch.current && !has) setWatching(null)
    hadWatch.current = has
  }, [params])

  const built = useMemo(() => (decks ?? []).filter(d => d.status === 'built'), [decks])
  // the battle engine checks each deck too: it refuses cards it doesn't know yet (newest sets)
  const [engineIssues, setEngineIssues] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    if (!cards) return
    let off = false
    void (async () => {
      const out = new Map<string, string>()
      for (const d of built) { const p = await engineProblems(engineDeck(toDeckList(d.name, d.entries))); if (p.length) out.set(d.id, friendlyProblem(p, cards)) }
      if (!off) setEngineIssues(out)
    })().catch(() => { /* engine failed to load: the game screen will say so */ })
    return () => { off = true }
  }, [built, cards])
  const checked = useMemo(() => cards ? built.map(d => {
    const issues = validateDeck(d.entries, cards)
    const eng = engineIssues.get(d.id)
    return { d, issues: issues.length ? issues : eng ? [{ code: 'ENGINE', message: eng } as unknown as (typeof issues)[0]] : [] }
  }) : [], [built, cards, engineIssues])
  const picked = checked.find(x => x.d.id === deckId && x.issues.length === 0) ?? checked.find(x => x.issues.length === 0)

  useEffect(() => { try { localStorage.setItem('gcg:ai', level) } catch { /* ignore */ } }, [level])
  const pick = (id: string) => { setDeckId(id); try { localStorage.setItem('gcg:battleDeck', id) } catch { /* ignore */ } }

  if (error) return <ErrorNote error={error} />
  if (!cards || !decks) return <p className="text-muted">Loading…</p>
  if (watching && params.has('watch')) return <ReplayViewer db={cards} replay={watching} onExit={closeSub} />
  if (replaysOpen) return <ReplayList onOpen={openReplay} onExit={closeSub} />
  if (sim !== null) return <Simulator decks={decks} cards={cards} initialDeck={sim || deckId} onExit={closeSub} />
  if (game) return <LocalGame key={game.round} db={cards} {...game} level={level} onExit={() => setGame(null)} onRematch={() => setGame({ ...game, theirs: aiDeck(aiPick, game.deck), round: game.round + 1 })} />
  if (online && picked) return <OnlineSetup db={cards} deck={picked.d} joinCode={joinCode} roomId={roomId} onExit={() => { setOnline(false); if (joinCode || roomId) setParams({}) }} />

  const startAi = () => {
    if (!picked) return
    const theirs = aiDeck(aiPick, picked.d)
    setGame({ mine: toDeckList('You', picked.d.entries), theirs, deck: picked.d, round: 1 })
  }

  return (
    <>
      <PageTitle>Battle</PageTitle>
      <div className="flex flex-col gap-3">
        <section className="flex flex-col gap-3 rounded-2xl border-2 border-fin bg-panel p-4">
          <div>
            <b className="font-display text-lg">Vs AI</b>
            <p className="text-xs text-muted">Play any time. Pick what the AI plays: real tournament-winning lists, each with where it placed.</p>
          </div>
          <div role="radiogroup" aria-label="AI difficulty" className="grid grid-cols-3 gap-1 rounded-lg bg-base p-1">
            {LEVELS.map(([l, label]) => (
              <button key={l} role="radio" aria-checked={level === l} onClick={() => setLevel(l)}
                className={`h-11 rounded-md text-sm ${level === l ? 'bg-raised font-semibold text-ink' : 'text-muted'}`}>{label}</button>
            ))}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-muted">AI's deck</span>
            <div role="radiogroup" aria-label="AI's deck" className="grid grid-cols-2 gap-1.5">
              {AI_DECKS.map(d => {
                const on = (AI_DECKS.some(d => d.id === aiPick) || aiPick === 'mirror' ? aiPick : AI_DECKS[0].id) === d.id
                return (
                  <button key={d.id} role="radio" aria-checked={on} onClick={() => setAiPick(d.id)}
                    className={`flex min-h-[64px] flex-col items-start justify-center gap-0.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${on ? 'border-fin bg-fin/10' : 'border-white/10 bg-base'}`}>
                    <span className="flex gap-1">{d.colours.map(c => <span key={c} className="h-2.5 w-2.5 rounded-full" style={{ background: DOT[c] ?? '#888' }} />)}</span>
                    <b className="text-[14px] leading-tight">{d.name}</b>
                    <span className="text-[10px] leading-tight text-muted">{d.result.split(' · ')[0]}</span>
                  </button>
                )
              })}
              <button role="radio" aria-checked={(AI_DECKS.some(d => d.id === aiPick) || aiPick === 'mirror' ? aiPick : AI_DECKS[0].id) === 'mirror'} onClick={() => setAiPick('mirror')}
                className={`flex min-h-[64px] flex-col items-start justify-center gap-0.5 rounded-xl border px-2.5 py-2 text-left ${(AI_DECKS.some(d => d.id === aiPick) || aiPick === 'mirror' ? aiPick : AI_DECKS[0].id) === 'mirror' ? 'border-fin bg-fin/10' : 'border-white/10 bg-base'}`}>
                <b className="text-[14px] leading-tight">Copy of my deck</b>
                <span className="text-[10px] text-muted">Mirror match</span>
              </button>
            </div>
            {(() => { const d = AI_DECKS.find(x => x.id === (AI_DECKS.some(d => d.id === aiPick) || aiPick === 'mirror' ? aiPick : AI_DECKS[0].id)); return d && (
              <p className="text-[11px] text-muted">{d.name}: {d.result}. <a className="underline" href={d.source} target="_blank" rel="noreferrer">See the list</a></p>
            ) })()}
          </div>
          {/* the deck you'll play, right where you press Play */}
          {picked ? (
            <a href="#your-deck" className="flex h-11 items-center justify-between rounded-xl bg-white/5 px-3 text-sm">
              <span className="truncate">You play <b>{picked.d.name}</b></span><span className="shrink-0 pl-2 text-fin">Change</span>
            </a>
          ) : <p className="text-sm text-bad">{checked.length ? 'None of your decks can battle yet. Fix one below.' : <>No decks yet. <Link to="/decks/new" className="text-fin">Build one</Link> first.</>}</p>}
          <button className="btn-primary h-12" disabled={!picked} onClick={startAi}>Play vs AI</button>
        </section>

        <section className="flex flex-col gap-2 rounded-2xl border border-line bg-panel p-4">
          <b className="font-display text-lg">Vs a friend online</b>
          <p className="text-xs text-muted">Each of you plays on your own phone and sees only your own hand. Make a room and share the code.</p>
          <button className="btn-ghost h-12" disabled={!picked || store.mode === 'local'} onClick={() => setOnline(true)}>
            {store.mode === 'local' ? 'Sign in to play online' : 'Make or join a room'}
          </button>
        </section>

        <section className="flex flex-col gap-2 rounded-2xl border border-line bg-panel p-4">
          <b className="font-display text-lg">Test your deck</b>
          <p className="text-xs text-muted">Let the AI play your deck against every tournament list and see your win rate for each.</p>
          <button className="btn-ghost h-12" onClick={() => openSub({ sim: picked?.d.id ?? '' })}>Run matchup simulator</button>
        </section>

        <button className="btn-ghost h-12" onClick={() => openSub({ replays: '' })}>Replays ({listReplays().length})</button>

        <section id="your-deck" className="scroll-mt-20">
          <h2 className="mb-2 text-sm font-semibold text-muted">Your deck</h2>
          {checked.length === 0 && <p className="text-sm text-muted">No decks yet. <Link to="/decks/new" className="text-fin">Build one</Link> first.</p>}
          <ul className="flex flex-col gap-2">
            {checked.map(({ d, issues }) => {
              const ok = issues.length === 0
              return (
                <li key={d.id}>
                  {ok ? (
                    <label className={`flex min-h-12 items-center gap-3 rounded-xl border bg-panel px-3 py-2 ${picked?.d.id === d.id ? 'border-fin' : 'border-line'}`}>
                      <input type="radio" name="deck" checked={picked?.d.id === d.id} onChange={() => pick(d.id)} className="h-5 w-5 accent-[var(--color-fin)]" />
                      <span className="font-semibold">{d.name}</span>
                      <span className="ml-auto text-xs text-ok">Legal</span>
                    </label>
                  ) : (
                    <Link to={`/decks/${d.id}`} className="flex min-h-12 items-center gap-3 rounded-xl border border-dashed border-bad/50 bg-panel px-3 py-2">
                      <input type="radio" disabled aria-label={`${d.name}, can't be used`} className="h-5 w-5" />
                      <span className="min-w-0 flex-1"><b className="text-[#c9d0e4]">{d.name}</b><span className="block truncate text-xs text-bad">Not legal: {issues[0].message}</span></span>
                      <span className="text-xs font-semibold text-fin">Fix</span>
                    </Link>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
        <p className="px-1 text-[11px] leading-relaxed text-muted">
          Battles run on <a className="underline" href="https://github.com/fpfrankma/gundam-engine-public" target="_blank" rel="noreferrer">gundam-engine</a> by F. Martin (AGPL-3.0).
          Gunbrew's <a className="underline" href="https://github.com/jajacrunch/gunbrew" target="_blank" rel="noreferrer">source code</a> is available under the same licence.
        </p>
      </div>
    </>
  )
}

// Gunbrew deck list → engine deck: the resource deck is always 10 (6-1-1-2), empty slots are plain Resources
export function engineDeck(d: DeckList): EngineDeck {
  const resources = d.resources.map(id => (/^R-\d+$/.test(id) ? id : 'R-001')).slice(0, 10)
  while (resources.length < 10) resources.push('R-001')
  return { main: d.main, resources }
}

// deck is null in the guided game, which stays out of your Log
// games on screen, so a rematch keeps the one back-gesture guard
let liveGames = 0

function LocalGame({ db, mine, theirs, deck, level, tutorial, onExit, onRematch }: { db: CardDb; mine: DeckList; theirs: DeckList; deck: Deck | null; level: Difficulty; tutorial?: boolean; onExit: () => void; onRematch: () => void }) {
  const decks = useMemo<[EngineDeck, EngineDeck]>(() => [engineDeck(mine), engineDeck(theirs)], [mine, theirs])
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31))
  const names = useCallback((n: string) => db.get(n)?.name ?? n, [db])
  const g = useEngineMatch(decks, level, seed, names)
  const label = `AI · ${level[0].toUpperCase()}${level.slice(1)}`
  const send = g.send
  const concede = () => { const c = g.actions.find(a => a.act === 'Concede'); if (c) send(c) }
  const save = useCallback(() => {
    const s = g.snapshot()
    if (s) recordGame({ id: `ai-${seed}`, mode: 'ai', side: 0, record: s.record, view: s.view, deckNames: [deck?.name ?? 'Starter deck', theirs.name] })
  }, [g.snapshot, seed, deck, theirs]) // eslint-disable-line react-hooks/exhaustive-deps
  const over = !!g.view?.outcome
  useEffect(() => { if (over) save() }, [over, save])
  const leave = () => { if (g.view?.outcome || confirm('Leave this game? It counts as a loss if you leave.')) { if (!g.view?.outcome) { concede(); save() } onExit() } }
  // the phone's back gesture asks before leaving, like the Leave button
  const leaveRef = useRef(leave)
  leaveRef.current = leave
  useEffect(() => {
    liveGames++
    // one guard entry per game table, tagged so an old one from an earlier game isn't mistaken for it
    type Guard = { game?: boolean; gbg?: string; sheet?: boolean }
    const here = () => window.history.state as Guard | null
    let token = here()?.gbg
    const guard = () => { token = Math.random().toString(36).slice(2); window.history.pushState({ ...window.history.state, game: true, gbg: token }, '') }
    if (!token) guard()
    // a sheet entry left behind by the last game (no sheet is open yet): step back onto the guard
    else if (here()?.sheet) window.history.back()
    let gone = false
    const onPop = (e: PopStateEvent) => {
      // a sheet closing lands back on our own guard entry: that's not leaving the game
      const st = e.state as Guard | null
      if (st?.gbg === token) {
        // landed on a leftover sheet entry with nothing open: skip past it
        if (st?.sheet && !document.querySelector('.gb-table [role=dialog], dialog[open]')) window.history.back()
        return
      }
      const before = gone
      gone = true
      leaveRef.current()
      // still here (they cancelled): put the guard back
      window.setTimeout(() => { if (!before && document.querySelector('.gb-table')) { gone = false; guard() } }, 0)
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      liveGames--
      // a rematch mounts a new game straight away and keeps the same guard
      window.setTimeout(() => { if (liveGames === 0 && !gone && (window.history.state as Guard | null)?.gbg) window.history.back() }, 0)
    }
  }, [])

  // the coach: one bubble at a time, gone once read or once its moment has passed
  const [coaching, setCoaching] = useState(!!tutorial)
  const [seen, setSeen] = useState<Set<string>>(() => new Set())
  const [shown, setShown] = useState<string | null>(null)
  const state = coaching && g.view ? { view: g.view, actions: g.actions, me: 0 } : null
  const tip = state ? nextTip(state, seen) : undefined
  if (state && shown !== (tip?.id ?? null)) {
    if (shown && passed(shown, state)) setSeen(new Set(seen).add(shown))
    setShown(tip?.id ?? null)
  }
  const ok = () => { if (tip) setSeen(new Set(seen).add(tip.id)) }
  const skip = () => { setCoaching(false); markPlayed() }
  const bubble = tip && <CoachBubble key={tip.id} title={tip.title} text={tip.text} onOk={ok} onSkip={g.view?.outcome ? undefined : skip} />
  if (g.failed) return <EngineFailed message={g.failed} onExit={onExit} />
  if (!g.view) return <Loading />
  const v = g.view
  if (v.ask?.why === 'GoFirst') return <><GoFirst actions={g.actions} send={send} oppName="AI" />{bubble}</>
  if (v.ask?.why === 'Redraw' && g.actions.some(a => a.act !== 'Concede')) return <><OpeningHandE db={db} view={v} me={0} oppName={`AI (${level})`} actions={g.actions} send={send} />{bubble}</>
  // in the guided game the coach has the last word before the result screen
  const endTip = !!v.outcome && (tip?.id === 'win' || tip?.id === 'lose')
  return (
    <>
      <BoardE db={db} view={v} actions={g.actions} me={0} send={send} log={g.log} error={g.error} clearError={g.clearError} oppLabel={label} oppStatus={theirs.name} thinking={g.thinking} spots={g.spots}
        undo={{ label: 'Undo', enabled: g.canUndo, run: () => { void g.undo() }, steps: g.undoSteps, runTo: i => { void g.undo(i) } }} onLeave={leave} />
      {bubble}
      {v.outcome && !endTip && <GameOverE db={db} view={v} me={0} log={g.log} deck={deck} eventType="Gunbrew vs AI" oppName="AI" onDone={onExit} next={onRematch} nextLabel="Rematch" />}
    </>
  )
}

// the coin toss winner picks (6-2-5): Yes = go first
// the coin toss, shown to both players: the coin spins and lands, then the winner picks
export function GoFirst({ actions, send, oppName = 'Your opponent', extra }: { actions: import('../battle/eng/types').Action[]; send: (a: import('../battle/eng/types').Action) => void; oppName?: string; extra?: import('react').ReactNode }) {
  const pick = (o: 'Yes' | 'No') => actions.find(a => typeof a.act === 'object' && 'Pick' in a.act && a.act.Pick === o)
  const won = !!pick('Yes')
  const [landed, setLanded] = useState(false)
  useEffect(() => { const t = setTimeout(() => setLanded(true), 1700); return () => clearTimeout(t) }, [])
  return (
    <div className="gb-table fixed inset-0 z-30 flex flex-col items-center justify-center gap-6 px-6 text-center text-ink" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px))' }}>
      <span className="text-xs font-semibold tracking-[0.2em] text-muted">Coin toss</span>
      <div className="gb-coin-stage">
        <div className={`gb-coin ${won ? 'gb-coin-me' : 'gb-coin-opp'}`} aria-hidden>
          <span className="gb-coin-face gb-coin-front">YOU</span>
          <span className="gb-coin-face gb-coin-back">{oppName.slice(0, 3).toUpperCase()}</span>
        </div>
        <span className="gb-coin-shadow" aria-hidden />
      </div>
      <div className={`flex w-full max-w-xs flex-col items-center gap-4 transition-all duration-500 ${landed ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'}`} aria-live="polite">
        {landed && (won ? (
          <>
            <div><b className="font-display text-2xl">You won the toss</b><p className="mt-1 text-sm text-muted">Going second gives you 1 EX Resource.</p></div>
            <div className="grid w-full gap-2">
              <button className="gb-plate h-12 bg-fin font-display text-base font-bold text-fin-ink" onClick={() => { const a = pick('Yes'); if (a) send(a) }}>Go first</button>
              <button className="gb-plate h-12 bg-white/5 font-semibold" onClick={() => { const a = pick('No'); if (a) send(a) }}>Go second</button>
            </div>
          </>
        ) : (
          <><div><b className="font-display text-2xl">{oppName} won the toss</b><p className="mt-1 text-sm text-muted">They're choosing whether to go first…</p></div>{extra}</>
        ))}
      </div>
    </div>
  )
}

function Loading() {
  return <div className="gb-table fixed inset-0 z-30 grid place-items-center text-sm text-[#c9d0e4]">Shuffling up…</div>
}
function EngineFailed({ message, onExit }: { message: string; onExit: () => void }) {
  return (
    <div className="gb-table fixed inset-0 z-30 flex flex-col items-center justify-center gap-3 px-6 text-center text-ink">
      <b className="font-display text-lg">This game couldn't start</b>
      <p className="max-w-sm whitespace-pre-line text-sm text-[#c9d0e4]">{message}</p>
      <button className="btn-primary h-11 px-6" onClick={onExit}>Back</button>
    </div>
  )
}

export function OpeningHandE({ db, view, me, oppName, actions, send }: { db: CardDb; view: View; me: number; oppName: string; actions: import('../battle/eng/types').Action[]; send: (a: import('../battle/eng/types').Action) => void }) {
  const p = view.players[me]
  const second = view.active !== p.side
  const hand = p.hand.own, n = hand.length, mid = (n - 1) / 2
  const pick = (o: 'Yes' | 'No') => actions.find(a => typeof a.act === 'object' && 'Pick' in a.act && a.act.Pick === o)
  return (
    <div className="gb-table fixed inset-0 z-30 flex flex-col items-center overflow-y-auto px-5 text-ink landscape:pt-3" style={{ paddingTop: 'calc(1.5rem + env(safe-area-inset-top))', paddingBottom: 'calc(1.25rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
      <span className={`rounded-full border px-3 py-1 font-display text-xs font-bold tracking-[.2em] ${second ? 'border-white/15 text-[#c9d0e4]' : 'border-fin/60 text-fin'}`}>{second ? 'YOU GO SECOND' : 'YOU GO FIRST'}</span>
      <p className="mt-2 text-center text-[13px] text-muted">{second ? `${oppName} starts. You get 1 EX Resource.` : `${oppName} gets 1 EX Resource.`}</p>
      {/* cards size to the screen: narrow phones and landscape get smaller ones, so none are cut off */}
      <div className="relative my-auto flex h-56 w-full justify-center landscape:h-[38dvh]" style={{ ['--w' as string]: `min(118px, calc((100vw - 80px) / ${1 + Math.max(0, n - 1) * 0.44}), 24dvh)` }}>
        {hand.map(([obj, id], i) => (
          <span key={obj} className="absolute bottom-0 block w-[var(--w)] origin-bottom" style={{ transform: `translateX(calc(${i - mid} * var(--w) * 0.44)) rotate(${(i - mid) * 6}deg) translateY(${Math.abs(i - mid) * 8}px)`, zIndex: i }}>
            <span className="gb-pop relative block aspect-[63/88] rounded-[9px] shadow-[0_14px_30px_#000c]" style={{ animationDelay: `${i * 70}ms` }}>
              <Art card={db.get(id)} cardId={id} />
              <span className="absolute -left-1.5 -top-1.5 grid h-7 w-7 place-items-center rounded-full border-2 border-white/40 bg-[#0b0f1d] font-display text-sm font-bold">{db.get(id)?.cost ?? 0}</span>
            </span>
          </span>
        ))}
      </div>
      <div className="flex w-full max-w-sm flex-col gap-2">
        <p className="mb-1 text-center text-xs text-muted">Redraw once: your 5 go to the bottom, you draw 5 new ones.</p>
        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <button className="gb-plate h-12 bg-white/5 font-semibold text-[#c9d0e4]" onClick={() => { const a = pick('Yes'); if (a) send(a) }}>Redraw</button>
          <button className="gb-plate h-12 bg-fin font-display text-base font-bold text-fin-ink shadow-[0_6px_20px_#f2c23055]" onClick={() => { const a = pick('No'); if (a) send(a) }}>Keep hand</button>
        </div>
      </div>
    </div>
  )
}

export function GameOverE({ db, view, me, log, deck, eventType, oppName, onDone, next, nextLabel = 'Next game' }: { db: CardDb; view: View; me: number; log: string[]; deck: Deck | null; eventType: string; oppName: string; onDone: () => void; next?: () => void; nextLabel?: string }) {
  const won = !!view.outcome?.winners.includes(me)
  const [saved, setSaved] = useState<'no' | 'yes' | 'error'>('no')
  const opp = view.players[1 - me]
  // a beat of slow motion on the final hit before the result lands
  const still = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const [shown, setShown] = useState(still)
  useEffect(() => {
    if (shown) return
    const table = document.querySelector('.gb-table')
    table?.classList.add('gb-slowmo')
    const t = setTimeout(() => { table?.classList.remove('gb-slowmo'); setShown(true) }, 950)
    return () => { clearTimeout(t); table?.classList.remove('gb-slowmo') }
  }, [shown])
  useEffect(() => { if (!shown) return; const t = setTimeout(won ? sfx.win : sfx.lose, 350); return () => clearTimeout(t) }, [won, shown])
  useEffect(() => {
    if (!deck) return
    const colours = [...new Set([...opp.trash, ...opp.battle].map(c => db.get(c.number)?.colour).filter((c): c is NonNullable<Card['colour']> => !!c))]
    store.addBattle({ deckId: deck.id, deckName: deck.name, eventType, opponentColours: colours.slice(0, 2), opponentNote: oppName, result: won ? 'W' : 'L', playedOn: new Date().toISOString().slice(0, 10) })
      .then(() => setSaved('yes')).catch(() => setSaved('error'))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const rev = [...log].reverse()
  const reason = rev.find(l => /took \d+ battle damage|conceded|deck/.test(l)) ?? rev.find(l => / lost$/.test(l)) ?? ''
  const word = won ? 'VICTORY' : 'DEFEAT'
  const done = 0.3 + word.length * 0.09 // when the last letter lands
  // drain the board behind a defeat
  useEffect(() => {
    if (won) return
    const t = document.querySelector('.gb-table')
    t?.classList.add('gb-drain')
    return () => t?.classList.remove('gb-drain')
  }, [won])
  const shards = useMemo(() => Array.from({ length: 18 }, (_, i) => {
    const g = (i / 18) * Math.PI * 2 + (i % 3) * 0.2, d = 140 + (i % 5) * 45
    return { dx: Math.cos(g) * d, dy: Math.sin(g) * d, rot: (i % 2 ? 1 : -1) * (180 + i * 37), w: 6 + (i % 3) * 5 }
  }), [])
  const accent = won ? '#f2c230' : '#d8392f'
  // a short recap from the game log
  const recap = useMemo(() => {
    const count = (re: RegExp) => log.filter(l => re.test(l)).length
    const mine = count(/^You played /), theirs = log.filter(l => l.startsWith(`${oppName} played `)).length
    const destroyed = log.filter(l => l.startsWith('Destroyed: ')).reduce((n, l) => n + l.slice(11).split(', ').length, 0)
    const moments = log.filter(l => /^Destroyed: |^Shield flipped|blocked with|deployed$|battle damage/.test(l) && !/^EX /.test(l)).slice(-4)
    return { mine, theirs, destroyed, blocks: count(/blocked with/), moments }
  }, [log, oppName])
  if (!shown) return <div className="gb-finisher pointer-events-none fixed inset-0 z-50" aria-hidden />
  return (
    <div className="gb-fin-bg fixed inset-0 z-50 flex flex-col items-center justify-center-safe gap-4 overflow-y-auto overflow-x-hidden bg-[#0d1117]/92 px-6 pt-6 text-center landscape:gap-2 landscape:pt-2 text-ink" style={{ paddingBottom: 'calc(1rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
      {won ? (<>
        <span className="gb-fin-flash pointer-events-none absolute inset-0 bg-white" aria-hidden />
        <span className="gb-fin-ring pointer-events-none absolute left-1/2 top-[40%] block h-[90vmin] w-[90vmin] rounded-full border-[3px]" style={{ borderColor: accent, boxShadow: `0 0 40px ${accent}55` }} aria-hidden />
        {shards.map((sh, i) => (
          <span key={i} className="gb-fin-shard pointer-events-none absolute left-1/2 top-[40%] block" aria-hidden
            style={{ width: sh.w, height: sh.w * 2.4, background: i % 3 ? 'linear-gradient(135deg,#e8ebef,#6b7480)' : accent, clipPath: 'polygon(50% 0,100% 100%,0 75%)', ['--dx' as string]: `${sh.dx}px`, ['--dy' as string]: `${sh.dy}px`, ['--rot' as string]: `${sh.rot}deg` }} />
        ))}
      </>) : <span className="gb-static pointer-events-none absolute inset-0" aria-hidden />}

      <div className="relative w-full py-7 landscape:py-3">
        <span className="gb-hazard gb-rise-late absolute inset-x-0 top-0 h-2" style={{ ['--hz' as string]: accent, ['--at' as string]: '0.15s' }} aria-hidden />
        <span className="gb-hazard gb-rise-late absolute inset-x-0 bottom-0 h-2" style={{ ['--hz' as string]: accent, ['--at' as string]: '0.15s' }} aria-hidden />
        <h1 aria-label={word} className={`relative overflow-hidden font-display text-[56px] font-bold leading-none landscape:text-[40px] tracking-[.1em] ${won ? '' : 'gb-glitch text-[#e8ebef]'}`}>
          {won
            ? word.split('').map((ch, i) => (
              <span key={i} className="gb-hitshake inline-block" style={{ ['--n' as string]: i }}>
                <span className="gb-stamp-gild" style={{ ['--d' as string]: `${0.3 + i * 0.09}s`, ['--at' as string]: `${done + 0.45}s` }}>{ch}</span>
              </span>
            ))
            : <span className="gb-flicker inline-block" style={{ color: '#ff5a4d', textShadow: '3px 0 #2f63e0, -3px 0 #d8392f' }}>{word}</span>}
          {won && <span className="gb-slash pointer-events-none absolute inset-y-0 left-0 block w-1/3" style={{ ['--at' as string]: `${done}s`, background: 'linear-gradient(90deg, transparent, #fff 45%, #f2c230 55%, transparent)' }} aria-hidden />}
        </h1>
      </div>
      <p className="gb-rise-late max-w-xs text-sm text-[#c9d0e4]" style={{ ['--at' as string]: `${done + 0.7}s` }}>{reason}</p>
      <p className="gb-rise-late text-xs text-muted" style={{ ['--at' as string]: `${done + 0.8}s` }}>{view.turn} {view.turn === 1 ? 'turn' : 'turns'}{saved === 'yes' ? ' · Saved to your Log' : saved === 'error' ? " · Couldn't save to your Log" : ''}</p>
      <div className="gb-rise-late w-full max-w-xs" style={{ ['--at' as string]: `${done + 0.9}s` }}>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[['Cards played', `You ${recap.mine} · AI ${recap.theirs}`], ['Units destroyed', String(recap.destroyed)], ['Blocks', String(recap.blocks)]].map(([k, v]) => (
            <div key={k} className="gb-panel bg-white/5 px-2 py-2"><b className="block font-display text-lg leading-tight">{v}</b><span className="text-[10px] text-muted">{k}</span></div>
          ))}
        </div>
        {recap.moments.length > 0 && (
          <ol className="mt-3 flex flex-col gap-1 text-left text-xs text-[#c9d0e4] landscape:hidden">
            <li className="text-[10px] font-semibold text-muted">Last big moments</li>
            {recap.moments.map((m, i) => <li key={i} className="border-l-2 pl-2" style={{ borderColor: accent }}>{m}</li>)}
          </ol>
        )}
      </div>
      <div className="gb-rise-late mt-3 grid w-full max-w-xs gap-2 landscape:max-w-md landscape:grid-cols-2" style={{ ['--at' as string]: `${done + 1.05}s` }}>
        {next && <button className="gb-plate h-12 bg-fin font-display text-base font-bold text-fin-ink" onClick={next}>{nextLabel}</button>}
        <button className={next ? 'gb-plate h-12 bg-white/5 font-semibold' : 'gb-plate h-12 bg-fin font-display text-base font-bold text-fin-ink'} onClick={onDone}>Back to Battle</button>
      </div>
    </div>
  )
}

