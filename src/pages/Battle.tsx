import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { store } from '../data'
import type { MetaEvent } from '../data/store'
import { ErrorNote, PageTitle } from '../components/Layout'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { validateDeck } from '../lib/rules'
import type { Card, Deck, DeckEntry } from '../lib/types'
import { Art, Board } from '../battle/Board'
import { useLocalGame } from '../battle/useLocalGame'
import type { CardDb, DeckList } from '../battle/engine'
import type { Difficulty } from '../battle/ai'
import type { GameState, PlayerId } from '../battle/types'
import { OnlineSetup } from '../battle/Online'

export function toDeckList(name: string, entries: DeckEntry[]): DeckList {
  const expand = (zone: DeckEntry['zone']) => entries.filter(e => e.zone === zone).flatMap(e => Array<string>(e.qty).fill(e.cardId))
  return { name, main: expand('main'), resources: expand('resource') }
}

// a legal top-8 deck from the meta for the AI, or a copy of yours if there are none
type MetaPick = { id: string; label: string; entries: Deck['entries'] }

// legal top-8 decks from Meta, newest event first
function legalMeta(events: MetaEvent[], cards: Map<string, Card>): MetaPick[] {
  const cap = (c: string) => c[0].toUpperCase() + c.slice(1)
  return events.flatMap(e => e.decks
    .filter(d => validateDeck(d.entries, cards).length === 0)
    .sort((x, y) => x.rank - y.rank)
    .map(d => ({ id: d.id, label: `${d.colours.map(cap).join(' ') || 'Deck'} · #${d.rank} ${d.player}${e.eventDate ? ` · ${e.eventDate}` : ''}`, entries: d.entries })))
}

// 'random' = any legal meta deck, 'mirror' = your own deck, otherwise a meta deck id
function aiDeck(meta: MetaPick[], pick: string, mine: Deck): DeckList {
  if (pick !== 'mirror') {
    const chosen = meta.find(d => d.id === pick) ?? (meta.length ? meta[Math.floor(Math.random() * meta.length)] : null)
    if (chosen) return toDeckList('AI', chosen.entries)
  }
  return toDeckList('AI', mine.entries)
}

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
  const checked = useMemo(() => cards ? built.map(d => ({ d, issues: validateDeck(d.entries, cards) })) : [], [built, cards])
  const picked = checked.find(x => x.d.id === deckId && x.issues.length === 0) ?? checked.find(x => x.issues.length === 0)

  useEffect(() => { try { localStorage.setItem('gcg:ai', level) } catch { /* ignore */ } }, [level])
  const pick = (id: string) => { setDeckId(id); try { localStorage.setItem('gcg:battleDeck', id) } catch { /* ignore */ } }

  if (error) return <ErrorNote error={error} />
  if (!cards || !decks) return <p className="text-muted">Loading…</p>
  if (game) return <LocalGame key={game.round} db={cards} {...game} level={level} onExit={() => setGame(null)} onRematch={() => setGame({ ...game, theirs: aiDeck(meta, aiPick, game.deck), round: game.round + 1 })} />
  if (online && picked) return <OnlineSetup db={cards} deck={picked.d} joinCode={joinCode} onExit={() => { setOnline(false); if (joinCode) setParams({}) }} />

  const startAi = () => {
    if (!picked) return
    const theirs = aiDeck(meta, aiPick, picked.d)
    setGame({ mine: toDeckList('You', picked.d.entries), theirs, deck: picked.d, round: 1 })
  }

  return (
    <>
      <PageTitle>Battle</PageTitle>
      <div className="flex flex-col gap-3">
        <section className="flex flex-col gap-3 rounded-2xl border-2 border-fin bg-panel p-4">
          <div>
            <b className="font-display text-lg">Vs AI</b>
            <p className="text-xs text-muted">Play any time. Pick the AI's deck from tournament top-8 lists, or let it surprise you.</p>
          </div>
          <div role="radiogroup" aria-label="AI difficulty" className="grid grid-cols-3 gap-1 rounded-lg bg-base p-1">
            {LEVELS.map(([l, label]) => (
              <button key={l} role="radio" aria-checked={level === l} onClick={() => setLevel(l)}
                className={`h-9 rounded-md text-sm ${level === l ? 'bg-raised font-semibold text-ink' : 'text-muted'}`}>{label}</button>
            ))}
          </div>
          <label className="flex flex-col gap-1 text-xs text-muted">
            AI's deck
            <select value={meta.some(d => d.id === aiPick) || aiPick === 'mirror' ? aiPick : 'random'} onChange={e => setAiPick(e.target.value)}
              className="h-11 rounded-lg border border-white/10 bg-base px-3 text-sm text-ink">
              <option value="random">Random top-8 deck</option>
              <option value="mirror">Same as my deck</option>
              {meta.length > 0 && <optgroup label="Top-8 decks">{meta.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}</optgroup>}
            </select>
          </label>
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
      </div>
    </>
  )
}

function LocalGame({ db, mine, theirs, deck, level, onExit, onRematch }: { db: CardDb; mine: DeckList; theirs: DeckList; deck: Deck; level: Difficulty; onExit: () => void; onRematch: () => void }) {
  const g = useLocalGame(db, mine, theirs, level)
  const s = g.state
  const leave = () => { if (s.phase === 'over' || confirm('Leave this game? It counts as a loss if you leave.')) { if (s.phase !== 'over') g.act({ type: 'concede', player: 0 }); onExit() } }
  if (s.phase === 'setup') return <OpeningHand db={db} s={s} me={0} oppName={`AI (${level})`} onRedraw={r => g.act({ type: 'redraw', player: 0, redraw: r })} />
  return (
    <>
      <Board db={db} s={s} me={0} act={g.act} error={g.error} clearError={g.clearError} oppLabel={`AI · ${level[0].toUpperCase()}${level.slice(1)}`}
        undo={{ label: 'Undo', enabled: g.canUndo, run: g.undo }} onLeave={leave} />
      {s.phase === 'over' && <GameOver db={db} s={s} me={0} deck={deck} eventType="Gunbrew vs AI" oppName="AI" onDone={onExit} next={onRematch} nextLabel="Play again" />}
    </>
  )
}

export function OpeningHand({ db, s, me, oppName, onRedraw }: { db: CardDb; s: GameState; me: PlayerId; oppName: string; onRedraw: (redraw: boolean) => void }) {
  const p = s.players[me]
  const second = s.first !== me
  const n = p.hand.length, mid = (n - 1) / 2
  return (
    <div className="gb-table fixed inset-0 z-30 flex flex-col items-center px-5 text-ink" style={{ paddingTop: 'calc(1.5rem + env(safe-area-inset-top))', paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}>
      <span className={`rounded-full border px-3 py-1 font-display text-xs font-bold tracking-[.2em] ${second ? 'border-white/15 text-[#c9d0e4]' : 'border-fin/60 text-fin'}`}>{second ? 'YOU GO SECOND' : 'YOU GO FIRST'}</span>
      <p className="mt-2 text-center text-[13px] text-muted">{second ? `${oppName} starts. You get 1 EX Resource.` : `${oppName} gets 1 EX Resource.`}</p>
      <div className="relative my-auto flex h-56 w-full justify-center">
        {p.hand.map((id, i) => (
          <span key={`${id}-${i}`} className="absolute bottom-0 block w-[118px] origin-bottom"
            style={{ transform: `translateX(${(i - mid) * 52}px) rotate(${(i - mid) * 6}deg) translateY(${Math.abs(i - mid) * 8}px)`, zIndex: i }}>
            <span className="gb-pop relative block aspect-[63/88] rounded-[9px] shadow-[0_14px_30px_#000c]" style={{ animationDelay: `${i * 70}ms` }}>
              <Art card={db.get(id)} cardId={id} />
              <span className="absolute -left-1.5 -top-1.5 grid h-7 w-7 place-items-center rounded-full border-2 border-white/40 bg-[#0b0f1d] font-display text-sm font-bold">{db.get(id)?.cost ?? 0}</span>
            </span>
          </span>
        ))}
      </div>
      <div className="flex w-full max-w-sm flex-col gap-2">
        {p.redrawDone ? (
          <p className="text-center text-sm text-muted">Waiting for {oppName}…</p>
        ) : (
          <>
            <p className="mb-1 text-center text-xs text-muted">Redraw once: your 5 go to the bottom, you draw 5 new ones.</p>
            <div className="grid grid-cols-[1fr_2fr] gap-2">
              <button className="h-12 rounded-full bg-white/5 font-semibold text-[#c9d0e4]" onClick={() => onRedraw(true)}>Redraw</button>
              <button className="h-12 rounded-full bg-fin font-display text-base font-bold text-fin-ink shadow-[0_6px_20px_#f2c23055]" onClick={() => onRedraw(false)}>Keep hand</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export function GameOver({ db, s, me, deck, eventType, oppName, onDone, next, nextLabel = 'Next game' }: { db: CardDb; s: GameState; me: PlayerId; deck: Deck; eventType: string; oppName: string; onDone: () => void; next?: () => void; nextLabel?: string }) {
  const won = s.winner === me
  const [saved, setSaved] = useState<'no' | 'yes' | 'error'>('no')
  const opp = s.players[me === 0 ? 1 : 0]
  useEffect(() => {
    // save the result to the Log once
    const colours = [...new Set([...opp.trash, ...opp.units.map(u => u.cardId)].map(id => db.get(id)?.colour).filter((c): c is NonNullable<Card['colour']> => !!c))]
    store.addBattle({ deckId: deck.id, deckName: deck.name, eventType, opponentColours: colours.slice(0, 2), opponentNote: oppName, result: won ? 'W' : 'L', playedOn: new Date().toISOString().slice(0, 10) })
      .then(() => setSaved('yes')).catch(() => setSaved('error'))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#070a14]/95 px-6 text-center text-ink">
      <div className="relative w-full overflow-hidden py-6">
        <span className={`gb-sweep absolute inset-0 ${won ? 'bg-gradient-to-r from-transparent via-[#f2c230]/35 to-transparent' : 'bg-gradient-to-r from-transparent via-[#ef6a5a]/25 to-transparent'}`} aria-hidden />
        <h1 className={`relative font-display text-6xl font-bold tracking-[.12em] ${won ? 'text-fin drop-shadow-[0_0_24px_#f2c23088]' : 'text-[#e8ecf7]'}`}>{won ? 'VICTORY' : 'DEFEAT'}</h1>
      </div>
      <p className="max-w-xs text-sm text-[#c9d0e4]">{s.endReason}</p>
      <p className="text-xs text-muted">{s.turn} turns{saved === 'yes' ? ' · Saved to your Log' : saved === 'error' ? " · Couldn't save to your Log" : ''}</p>
      <div className="mt-6 grid w-full max-w-xs gap-2">
        {next && <button className="h-12 rounded-full bg-fin font-display text-base font-bold text-fin-ink" onClick={next}>{nextLabel}</button>}
        <button className={next ? 'h-12 rounded-full bg-white/5 font-semibold' : 'h-12 rounded-full bg-fin font-display text-base font-bold text-fin-ink'} onClick={onDone}>Back to Battle</button>
      </div>
    </div>
  )
}
