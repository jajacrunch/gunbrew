import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { store } from '../data'
import type { MetaEvent } from '../data/store'
import { ErrorNote, PageTitle } from '../components/Layout'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { validateDeck } from '../lib/rules'
import type { Card, Deck, DeckEntry } from '../lib/types'
import { Art } from '../battle/Faces'
import { useEngineMatch } from '../battle/useEngineMatch'
import { BoardE } from '../battle/BoardE'
import type { EngineDeck, View } from '../battle/eng/types'
import { engineProblems } from '../battle/eng/client'
import type { CardDb } from '../battle/BoardE'
import type { Difficulty } from '../battle/eng/ai'
import { OnlineSetup } from '../battle/Online'

export function toDeckList(name: string, entries: DeckEntry[]): DeckList {
  const expand = (zone: DeckEntry['zone']) => entries.filter(e => e.zone === zone).flatMap(e => Array<string>(e.qty).fill(e.cardId))
  return { name, main: expand('main'), resources: expand('resource') }
}

// a legal top-8 deck from the meta for the AI
type MetaPick = { id: string; label: string; rank: number; colours: string[]; entries: Deck['entries'] }

// legal top-8 decks from Meta, newest event first
function legalMeta(events: MetaEvent[], cards: Map<string, Card>): MetaPick[] {
  return events.flatMap(e => e.decks
    .filter(d => validateDeck(d.entries, cards).length === 0)
    .sort((x, y) => x.rank - y.rank)
    .map(d => ({ id: d.id, rank: d.rank, colours: [...d.colours].sort(), entries: d.entries,
      label: `#${d.rank} ${d.player}${e.eventDate ? ` · ${e.eventDate}` : ''}` })))
}

// one choice per kind of deck: colour pair, named after its key card, using the best-placing list of that kind
export type DeckType = { key: string; colours: string[]; name: string; deck: MetaPick; lists: number; why?: string }
function deckTypes(meta: MetaPick[], why: Map<string, string>, cards: Map<string, Card>): DeckType[] {
  const cap = (c: string) => c[0].toUpperCase() + c.slice(1)
  const groups = new Map<string, MetaPick[]>()
  for (const d of meta) { const k = d.colours.join('-') || 'deck'; groups.set(k, [...(groups.get(k) ?? []), d]) }
  const out: DeckType[] = []
  for (const [key, list] of groups) {
    const playable = list.filter(d => !why.has(d.id)).sort((x, y) => x.rank - y.rank)
    const deck = playable[0] ?? [...list].sort((x, y) => x.rank - y.rank)[0]
    // key card: the highest-level unit the lists play most
    const count = new Map<string, number>()
    for (const d of list) for (const e of d.entries) { const c = cards.get(e.cardId); if (c?.type === 'unit' && e.zone === 'main') count.set(c.name, (count.get(c.name) ?? 0) + e.qty * (1 + (c.level ?? 0) / 4)) }
    const keyCard = [...count].sort((x, y) => y[1] - x[1])[0]?.[0]
    out.push({ key, colours: deck.colours, name: `${deck.colours.map(cap).join(' ')}${keyCard ? ` · ${keyCard}` : ''}`, deck, lists: list.length, why: playable.length ? undefined : why.get(deck.id) })
  }
  // playable kinds first, then the most played
  return out.sort((x, y) => Number(!!x.why) - Number(!!y.why) || y.lists - x.lists).slice(0, 8)
}

// 'mirror' = your own deck, otherwise a deck type key
function aiDeck(types: DeckType[], pick: string, mine: Deck): DeckList {
  const t = types.find(x => x.key === pick && !x.why) ?? types.find(x => !x.why)
  if (pick !== 'mirror' && t) return toDeckList(`${t.name} (${t.deck.label})`, t.deck.entries)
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
  const { data: events } = useLoad(() => store.listMeta().catch(() => [] as MetaEvent[]))
  const meta = useMemo(() => (events && cards?.size ? legalMeta(events, cards) : []), [events, cards])
  const [aiPick, setAiPick] = useState<string>(() => { try { return localStorage.getItem('gcg:aiDeck') ?? 'random' } catch { return 'random' } })
  useEffect(() => { try { localStorage.setItem('gcg:aiDeck', aiPick) } catch { /* ignore */ } }, [aiPick])
  const [game, setGame] = useState<{ mine: DeckList; theirs: DeckList; deck: Deck; round: number } | null>(null)
  const [params, setParams] = useSearchParams()
  const joinCode = (params.get('join') ?? '').toUpperCase().slice(0, 6)
  const [online, setOnline] = useState(!!joinCode)

  const built = useMemo(() => (decks ?? []).filter(d => d.status === 'built'), [decks])
  // the battle engine checks each deck too: it refuses cards it doesn't know yet (newest sets)
  const [engineIssues, setEngineIssues] = useState<Map<string, string>>(new Map())
  const [playableMeta, setPlayableMeta] = useState<Set<string> | null>(null)
  const [metaWhy, setMetaWhy] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    if (!cards) return
    let off = false
    void (async () => {
      const out = new Map<string, string>(), ok = new Set<string>()
      for (const d of built) { const p = await engineProblems(engineDeck(toDeckList(d.name, d.entries))); if (p.length) out.set(d.id, friendlyProblem(p, cards)) }
      const why = new Map<string, string>()
      for (const d of meta) { const p = await engineProblems(engineDeck(toDeckList('AI', d.entries))); if (!p.length) ok.add(d.id); else why.set(d.id, friendlyProblem(p, cards)) }
      if (!off) { setEngineIssues(out); setPlayableMeta(ok); setMetaWhy(why) }
    })().catch(() => { /* engine failed to load: the game screen will say so */ })
    return () => { off = true }
  }, [built, meta, cards])
  const types = useMemo(() => (cards ? deckTypes(meta, metaWhy, cards) : []), [meta, metaWhy, cards])
  const playableTypes = types.filter(t => !t.why)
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
  if (game) return <LocalGame key={game.round} db={cards} {...game} level={level} onExit={() => setGame(null)} onRematch={() => setGame({ ...game, theirs: aiDeck(types, aiPick, game.deck), round: game.round + 1 })} />
  if (online && picked) return <OnlineSetup db={cards} deck={picked.d} joinCode={joinCode} onExit={() => { setOnline(false); if (joinCode) setParams({}) }} />

  const startAi = () => {
    if (!picked) return
    const theirs = aiDeck(types, aiPick, picked.d)
    setGame({ mine: toDeckList('You', picked.d.entries), theirs, deck: picked.d, round: 1 })
  }

  return (
    <>
      <PageTitle>Battle</PageTitle>
      <div className="flex flex-col gap-3">
        <section className="flex flex-col gap-3 rounded-2xl border-2 border-fin bg-panel p-4">
          <div>
            <b className="font-display text-lg">Vs AI</b>
            <p className="text-xs text-muted">Play any time. Pick what kind of deck the AI plays. Each one is the best-placing tournament list of that kind.</p>
          </div>
          <div role="radiogroup" aria-label="AI difficulty" className="grid grid-cols-3 gap-1 rounded-lg bg-base p-1">
            {LEVELS.map(([l, label]) => (
              <button key={l} role="radio" aria-checked={level === l} onClick={() => setLevel(l)}
                className={`h-9 rounded-md text-sm ${level === l ? 'bg-raised font-semibold text-ink' : 'text-muted'}`}>{label}</button>
            ))}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-muted">AI's deck</span>
            <div role="radiogroup" aria-label="AI's deck" className="grid grid-cols-2 gap-1.5">
              {types.map(t => {
                const on = (playableTypes.some(t => t.key === aiPick) || aiPick === 'mirror' ? aiPick : playableTypes[0]?.key ?? 'mirror') === t.key
                return (
                  <button key={t.key} role="radio" aria-checked={on} disabled={!!t.why} onClick={() => setAiPick(t.key)}
                    className={`flex min-h-[64px] flex-col items-start justify-center gap-0.5 rounded-xl border px-2.5 py-2 text-left transition-colors disabled:opacity-40 ${on ? 'border-fin bg-fin/10' : 'border-white/10 bg-base'}`}>
                    <span className="flex gap-1">{t.colours.map(c => <span key={c} className="h-2.5 w-2.5 rounded-full" style={{ background: DOT[c] ?? '#888' }} />)}</span>
                    <b className="line-clamp-2 text-[13px] leading-tight">{t.name}</b>
                    <span className="text-[10px] text-muted">{t.why ? 'Not in battles yet' : `${t.deck.label.split(' · ')[0]} · ${t.lists} list${t.lists === 1 ? '' : 's'}`}</span>
                  </button>
                )
              })}
              <button role="radio" aria-checked={(playableTypes.some(t => t.key === aiPick) || aiPick === 'mirror' ? aiPick : playableTypes[0]?.key ?? 'mirror') === 'mirror'} onClick={() => setAiPick('mirror')}
                className={`flex min-h-[64px] flex-col items-start justify-center gap-0.5 rounded-xl border px-2.5 py-2 text-left ${(playableTypes.some(t => t.key === aiPick) || aiPick === 'mirror' ? aiPick : playableTypes[0]?.key ?? 'mirror') === 'mirror' ? 'border-fin bg-fin/10' : 'border-white/10 bg-base'}`}>
                <b className="text-[13px] leading-tight">Copy of my deck</b>
                <span className="text-[10px] text-muted">Mirror match</span>
              </button>
            </div>
          </div>
          {playableMeta && playableTypes.length === 0 && (
            <p className="rounded-lg bg-fin/10 px-3 py-2 text-xs text-[#e8d9a8]">
              {meta.length
                ? `None of the top-8 decks work in battles yet: they use cards the battle engine doesn't have yet (like GD07). The AI plays a copy of your deck until the engine adds them.`
                : 'No top-8 decks are loaded, so the AI plays a copy of your deck.'}
            </p>
          )}
          <button className="btn-primary h-12" disabled={!picked} onClick={startAi}>Play vs AI</button>
        </section>

        <section className="flex flex-col gap-2 rounded-2xl border border-line bg-panel p-4">
          <b className="font-display text-lg">Vs a friend online</b>
          <p className="text-xs text-muted">Each of you plays on your own phone and sees only your own hand. Make a room and share the code.</p>
          <button className="btn-ghost h-12" disabled={!picked || store.mode === 'local'} onClick={() => setOnline(true)}>
            {store.mode === 'local' ? 'Sign in to play online' : 'Make or join a room'}
          </button>
        </section>

        <section>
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

function LocalGame({ db, mine, theirs, deck, level, onExit, onRematch }: { db: CardDb; mine: DeckList; theirs: DeckList; deck: Deck; level: Difficulty; onExit: () => void; onRematch: () => void }) {
  const decks = useMemo<[EngineDeck, EngineDeck]>(() => [engineDeck(mine), engineDeck(theirs)], [mine, theirs])
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31))
  const names = useCallback((n: string) => db.get(n)?.name ?? n, [db])
  const g = useEngineMatch(decks, level, seed, names)
  const label = `AI · ${level[0].toUpperCase()}${level.slice(1)}`
  const send = g.send
  const concede = () => { const c = g.actions.find(a => a.act === 'Concede'); if (c) send(c) }
  const leave = () => { if (g.view?.outcome || confirm('Leave this game? It counts as a loss if you leave.')) { if (!g.view?.outcome) concede(); onExit() } }
  if (g.failed) return <EngineFailed message={g.failed} onExit={onExit} />
  if (!g.view) return <Loading />
  const v = g.view
  if (v.ask?.why === 'GoFirst' && g.actions.some(a => a.act !== 'Concede')) return <GoFirst actions={g.actions} send={send} />
  if (v.ask?.why === 'Redraw' && g.actions.some(a => a.act !== 'Concede')) return <OpeningHandE db={db} view={v} me={0} oppName={`AI (${level})`} actions={g.actions} send={send} />
  return (
    <>
      <BoardE db={db} view={v} actions={g.actions} me={0} send={send} log={g.log} error={g.error} clearError={g.clearError} oppLabel={label} oppStatus={theirs.name} thinking={g.thinking} spots={g.spots}
        undo={{ label: 'Undo', enabled: g.canUndo, run: () => { void g.undo() } }} onLeave={leave} />
      {v.outcome && <GameOverE db={db} view={v} me={0} log={g.log} deck={deck} eventType="Gunbrew vs AI" oppName="AI" onDone={onExit} next={onRematch} nextLabel="Play again" />}
    </>
  )
}

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 46 }, (_, i) => ({
    left: (i * 37) % 100, drift: ((i * 53) % 60) - 30, spin: 360 + ((i * 97) % 720), dur: 2.6 + ((i * 13) % 20) / 10, delay: ((i * 7) % 15) / 10,
    col: ['#f2c230', '#ffffff', '#4fd1ff', '#ff6b5a', '#9a6be0'][i % 5], w: 6 + (i % 3) * 3,
  })), [])
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
      {bits.map((b, i) => <span key={i} className="gb-confetti absolute top-0 block rounded-[2px]" style={{ left: `${b.left}%`, width: b.w, height: b.w * 1.6, background: b.col, ['--drift' as string]: `${b.drift}vw`, ['--spin' as string]: `${b.spin}deg`, ['--dur' as string]: `${b.dur}s`, ['--delay' as string]: `${b.delay}s` }} />)}
    </div>
  )
}

// the coin toss winner picks (6-2-5): Yes = go first
export function GoFirst({ actions, send }: { actions: import('../battle/eng/types').Action[]; send: (a: import('../battle/eng/types').Action) => void }) {
  const pick = (o: 'Yes' | 'No') => actions.find(a => typeof a.act === 'object' && 'Pick' in a.act && a.act.Pick === o)
  return (
    <div className="gb-table fixed inset-0 z-30 flex flex-col items-center justify-center gap-5 px-6 text-center text-ink" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px))' }}>
      <span className="gb-pop grid h-24 w-24 place-items-center rounded-full border-4 border-fin bg-[#2a2006] font-display text-3xl font-bold text-fin shadow-[0_0_40px_#f2c23055]">GO</span>
      <div><b className="font-display text-2xl">You won the toss</b><p className="mt-1 text-sm text-muted">Going second gives you 1 EX Resource.</p></div>
      <div className="grid w-full max-w-xs gap-2">
        <button className="h-12 rounded-full bg-fin font-display text-base font-bold text-fin-ink" onClick={() => { const a = pick('Yes'); if (a) send(a) }}>Go first</button>
        <button className="h-12 rounded-full bg-white/5 font-semibold" onClick={() => { const a = pick('No'); if (a) send(a) }}>Go second</button>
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
    <div className="gb-table fixed inset-0 z-30 flex flex-col items-center px-5 text-ink" style={{ paddingTop: 'calc(1.5rem + env(safe-area-inset-top))', paddingBottom: 'calc(1.25rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
      <span className={`rounded-full border px-3 py-1 font-display text-xs font-bold tracking-[.2em] ${second ? 'border-white/15 text-[#c9d0e4]' : 'border-fin/60 text-fin'}`}>{second ? 'YOU GO SECOND' : 'YOU GO FIRST'}</span>
      <p className="mt-2 text-center text-[13px] text-muted">{second ? `${oppName} starts. You get 1 EX Resource.` : `${oppName} gets 1 EX Resource.`}</p>
      <div className="relative my-auto flex h-56 w-full justify-center">
        {hand.map(([obj, id], i) => (
          <span key={obj} className="absolute bottom-0 block w-[118px] origin-bottom" style={{ transform: `translateX(${(i - mid) * 52}px) rotate(${(i - mid) * 6}deg) translateY(${Math.abs(i - mid) * 8}px)`, zIndex: i }}>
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
          <button className="h-12 rounded-full bg-white/5 font-semibold text-[#c9d0e4]" onClick={() => { const a = pick('Yes'); if (a) send(a) }}>Redraw</button>
          <button className="h-12 rounded-full bg-fin font-display text-base font-bold text-fin-ink shadow-[0_6px_20px_#f2c23055]" onClick={() => { const a = pick('No'); if (a) send(a) }}>Keep hand</button>
        </div>
      </div>
    </div>
  )
}

export function GameOverE({ db, view, me, log, deck, eventType, oppName, onDone, next, nextLabel = 'Next game' }: { db: CardDb; view: View; me: number; log: string[]; deck: Deck; eventType: string; oppName: string; onDone: () => void; next?: () => void; nextLabel?: string }) {
  const won = !!view.outcome?.winners.includes(me)
  const [saved, setSaved] = useState<'no' | 'yes' | 'error'>('no')
  const opp = view.players[1 - me]
  useEffect(() => {
    const colours = [...new Set([...opp.trash, ...opp.battle].map(c => db.get(c.number)?.colour).filter((c): c is NonNullable<Card['colour']> => !!c))]
    store.addBattle({ deckId: deck.id, deckName: deck.name, eventType, opponentColours: colours.slice(0, 2), opponentNote: oppName, result: won ? 'W' : 'L', playedOn: new Date().toISOString().slice(0, 10) })
      .then(() => setSaved('yes')).catch(() => setSaved('error'))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const rev = [...log].reverse()
  const reason = rev.find(l => /took \d+ battle damage|conceded|deck/.test(l)) ?? rev.find(l => / lost$/.test(l)) ?? ''
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#070a14]/95 px-6 text-center text-ink" style={{ paddingBottom: 'calc(1rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
      {won && <Confetti />}
      <div className="relative w-full overflow-hidden py-6">
        <span className={`gb-sweep absolute inset-0 ${won ? 'bg-gradient-to-r from-transparent via-[#f2c230]/35 to-transparent' : 'bg-gradient-to-r from-transparent via-[#ef6a5a]/25 to-transparent'}`} aria-hidden />
        <h1 className={`relative font-display text-6xl font-bold tracking-[.12em] ${won ? 'text-fin drop-shadow-[0_0_24px_#f2c23088]' : 'text-[#e8ecf7]'}`}>{won ? 'VICTORY' : 'DEFEAT'}</h1>
      </div>
      <p className="max-w-xs text-sm text-[#c9d0e4]">{reason}</p>
      <p className="text-xs text-muted">{view.turn} turns{saved === 'yes' ? ' · Saved to your Log' : saved === 'error' ? " · Couldn't save to your Log" : ''}</p>
      <div className="mt-6 grid w-full max-w-xs gap-2">
        {next && <button className="h-12 rounded-full bg-fin font-display text-base font-bold text-fin-ink" onClick={next}>{nextLabel}</button>}
        <button className={next ? 'h-12 rounded-full bg-white/5 font-semibold' : 'h-12 rounded-full bg-fin font-display text-base font-bold text-fin-ink'} onClick={onDone}>Back to Battle</button>
      </div>
    </div>
  )
}

