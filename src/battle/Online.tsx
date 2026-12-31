import { useCallback, useEffect, useRef, useState } from 'react'
import { store, type Room } from '../data'
import type { Deck } from '../lib/types'
import { apply, newGame, other, viewFor, type CardDb } from './engine'
import type { Action, GameState, PlayerId } from './types'
import { IllegalMove } from './types'
import { Board } from './Board'
import { GameOver, OpeningHand, toDeckList } from '../pages/Battle'

const MAX_TAKEBACKS = 3
const DECISION_SECONDS = 120

// ---------- lobby ----------
export function OnlineSetup({ db, deck, onExit, joinCode = '' }: { db: CardDb; deck: Deck; onExit: () => void; joinCode?: string }) {
  const [room, setRoom] = useState<Room | null>(null)
  const [code, setCode] = useState(joinCode)
  const [takebacks, setTakebacks] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [resume, setResume] = useState<Room[]>([])
  const [meId, setMeId] = useState('')

  useEffect(() => { store.myRooms().then(setResume).catch(() => {}); store.me().then(m => setMeId(m?.id ?? '')).catch(() => {}) }, [])

  const run = async (f: () => Promise<Room>) => {
    setBusy(true); setErr('')
    try { setRoom(await f()) } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const list = toDeckList(deck.name, deck.entries)

  if (room) return <OnlineRoom db={db} initial={room} meId={meId} deck={deck} onExit={onExit} />

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button onClick={onExit} aria-label="Back" className="grid h-11 w-11 place-items-center rounded-full text-ink">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m15 6-6 6 6 6" /></svg>
        </button>
        <h1 className="font-display text-xl font-bold">Vs a friend</h1>
      </div>
      <p className="text-sm text-muted">Playing with <b className="text-ink">{deck.name}</b>.</p>

      {resume.filter(r => r.status === 'playing').map(r => (
        <button key={r.id} className="btn-primary h-12" onClick={() => setRoom(r)}>Resume game vs {r.host === meId ? r.guestName : r.hostName}</button>
      ))}

      <section className="flex flex-col gap-3 rounded-2xl bg-panel p-4">
        <b className="font-display text-lg">Make a room</b>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Allow takebacks<span className="block text-xs text-muted">Undo your last move if the other player allows it. Up to {MAX_TAKEBACKS} per game.</span></span>
          <input type="checkbox" checked={takebacks} onChange={e => setTakebacks(e.target.checked)} className="h-6 w-6 accent-[var(--color-fin)]" />
        </label>
        <button className="btn-primary h-12" disabled={busy} onClick={() => run(() => store.createRoom(list, { takebacks }))}>Make a room</button>
      </section>

      <form className="flex items-end gap-2 rounded-2xl bg-panel p-4" onSubmit={e => { e.preventDefault(); if (code.trim()) void run(() => store.joinRoom(code, list)) }}>
        <label className="flex flex-1 flex-col gap-1.5 text-sm font-semibold">Got a room code?
          <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="e.g. GX4821" autoCapitalize="characters"
            className="h-11 rounded-lg border border-line bg-base px-3 font-display text-base tracking-widest" />
        </label>
        <button className="btn-ghost h-11" disabled={busy || code.trim().length !== 6}>Join</button>
      </form>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
    </div>
  )
}

// ---------- room: waiting, then the game ----------
function OnlineRoom({ db, initial, meId, deck, onExit }: { db: CardDb; initial: Room; meId: string; deck: Deck; onExit: () => void }) {
  const [room, setRoom] = useState(initial)
  const [online, setOnline] = useState(0)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const roomRef = useRef(room)
  roomRef.current = room
  const me: PlayerId = room.host === meId ? 0 : 1
  const oppName = (me === 0 ? room.guestName : room.hostName) ?? 'Friend'
  // your state before your last move, for takebacks
  const lastMine = useRef<{ prev: GameState; after: number } | null>(null)

  const take = useCallback((r: Room) => { if (r.version >= roomRef.current.version) setRoom(r) }, [])
  useEffect(() => store.watchRoom(room.id, take, setOnline), [room.id, take])
  // reload when the app comes back to the front (phones pause live updates)
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible') void store.getRoom(room.id).then(r => r && take(r)) }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [room.id, take])
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])

  // host starts the game once the guest has joined
  useEffect(() => {
    if (me !== 0 || room.state || !room.guestDeck) return
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) | 0
    const s = newGame(db, { ...room.hostDeck, name: room.hostName }, { ...room.guestDeck, name: room.guestName ?? 'Friend' }, seed, Math.random() < 0.5 ? 0 : 1)
    s.takebacks = [0, 0]
    void store.roomMove(room.id, room.version, s, 'playing').then(() => store.getRoom(room.id)).then(r => r && take(r))
  }, [me, room, db, take])

  const state = room.state as GameState | null

  const send = useCallback(async (a: Action, retry = true): Promise<void> => {
    const r = roomRef.current
    const s = r.state as GameState
    let next: GameState
    try { next = apply(db, s, a) } catch (e) { if (e instanceof IllegalMove) { setError(e.message); return } throw e }
    const ok = await store.roomMove(r.id, r.version, next, next.phase === 'over' ? 'over' : 'playing').catch(() => false)
    if (ok) {
      lastMine.current = a.player === me && a.type !== 'concede' ? { prev: s, after: r.version + 1 } : null
      take({ ...r, state: next, version: r.version + 1, takeback: null, status: next.phase === 'over' ? 'over' : 'playing', updatedAt: new Date().toISOString() })
      return
    }
    // someone moved first: load the latest and try once more
    const fresh = await store.getRoom(r.id)
    if (fresh) { setRoom(fresh); roomRef.current = fresh }
    if (retry && fresh) return send(a, false)
    setError('That move clashed with another one. Try again.')
  }, [db, me, take])

  // ---------- waiting room ----------
  if (!state) {
    const share = async () => {
      const url = `${location.origin}/battle?join=${room.code}`
      try { if (navigator.share) await navigator.share({ title: 'Gunbrew battle', text: `Join my Gunbrew battle: ${room.code}`, url }); else await navigator.clipboard.writeText(url) } catch { /* cancelled */ }
    }
    const cancel = async () => { if (me === 0) await store.deleteRoom(room.id).catch(() => {}); onExit() }
    return (
      <div className="flex flex-col gap-4">
        <section className="flex flex-col items-center gap-2 rounded-2xl bg-panel p-5 text-center">
          <span className="text-sm text-muted">Room code</span>
          <b className="font-display text-4xl tracking-[0.3em] text-fin">{room.code}</b>
          <span className="text-xs text-muted">Your friend opens Battle, taps Make or join a room, and enters this code.</span>
          <div className="mt-1 grid w-full grid-cols-2 gap-2">
            <button className="btn-ghost h-11" onClick={() => navigator.clipboard?.writeText(room.code)}>Copy code</button>
            <button className="btn-ghost h-11" onClick={share}>Share link</button>
          </div>
        </section>
        <section className="flex flex-col gap-2 rounded-2xl bg-panel p-4 text-sm">
          <p><b>You</b> · {deck.name} <span className="text-ok">· Ready</span></p>
          <p>{room.guestName ? <><b>{room.guestName}</b> <span className="text-ok">· joined, deck checked</span></> : <span className="text-muted">Waiting for your friend to join…</span>}</p>
          <p className="text-xs text-muted">Takebacks {room.settings.takebacks ? `on (up to ${MAX_TAKEBACKS} each)` : 'off'}</p>
        </section>
        <button className="btn-ghost h-12" onClick={cancel}>{me === 0 ? 'Cancel room' : 'Leave'}</button>
      </div>
    )
  }

  // ---------- the game ----------
  const view = viewFor(state, me)
  const opp = other(me)
  const waitingOn: PlayerId | null = state.phase === 'over' ? null
    : state.phase === 'setup' ? (state.players[me].redrawDone ? opp : me)
      : state.pending && 'player' in state.pending ? state.pending.player : state.active
  const left = Math.max(0, DECISION_SECONDS - Math.floor((now - Date.parse(room.updatedAt)) / 1000))
  const timer = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
  const oppSlow = waitingOn === opp && left === 0

  // takebacks
  const used = state.takebacks ?? [0, 0]
  const tb = room.takeback
  const mine = lastMine.current
  const canAsk = room.settings.takebacks && !!mine && mine.after === room.version && mine.prev.reveals === state.reveals && used[me] < MAX_TAKEBACKS && state.phase !== 'over' && !tb
  const asked = tb && tb.by === me && tb.version === room.version
  const incoming = tb && tb.by !== me && tb.version === room.version ? tb : null
  const ask = () => mine && store.roomTakeback(room.id, { by: me, version: room.version, prev: mine.prev, text: state.log.at(-1)?.text ?? 'their last move' })
  const allow = async () => {
    if (!incoming) return
    const prev = incoming.prev as GameState
    const t: [number, number] = [...(state.takebacks ?? [0, 0])] as [number, number]
    t[incoming.by]++
    const back: GameState = { ...prev, version: state.version + 1, takebacks: t, log: [...prev.log, { turn: prev.turn, player: incoming.by, text: `${state.players[incoming.by].name} took back a move` }] }
    const ok = await store.roomMove(room.id, room.version, back, 'playing')
    if (!ok) void store.getRoom(room.id).then(r => r && setRoom(r))
  }
  const decline = () => store.roomTakeback(room.id, null)

  const leave = () => {
    if (state.phase === 'over') return onExit()
    if (confirm('Leave this game? You can come back from Battle. To give up, use Concede in the log menu.')) onExit()
  }

  if (state.phase === 'setup') {
    return <OpeningHand db={db} s={view} me={me} oppName={oppName} onRedraw={r => void send({ type: 'redraw', player: me, redraw: r })} />
  }

  return (
    <>
      <Board db={db} s={view} me={me} act={a => void send(a)} error={error} clearError={() => setError('')}
        oppLabel={oppName} oppStatus={<><span className={online ? 'text-ok' : 'text-bad'}>{online ? 'Connected' : 'Away'}</span> · Hand {view.players[opp].hand.length}</>}
        timer={waitingOn !== null ? timer : undefined}
        undo={room.settings.takebacks ? { label: asked ? 'Asked…' : 'Take back', enabled: !!canAsk, run: () => void ask() } : undefined}
        extra={
          <>
            {oppSlow && (
              <div className="flex items-center gap-2 rounded-xl bg-bad/15 px-3 py-2 text-xs">
                <span className="flex-1">{oppName} hasn't moved for 2 minutes.</span>
                <button className="btn-ghost h-9 text-xs" onClick={() => void send({ type: 'concede', player: opp })}>Claim the win</button>
              </div>
            )}
            {!online && state.phase !== 'over' && <p className="rounded-xl bg-fin/10 px-3 py-2 text-xs">{oppName} doesn't have the game open. Their moves will show up when they're back.</p>}
            <button className="text-left text-xs text-muted underline" onClick={() => { if (confirm('Concede this game?')) void send({ type: 'concede', player: me }) }}>Concede</button>
          </>
        }
        onLeave={leave} />
      {incoming && (
        <TakebackPrompt name={oppName} text={incoming.text} left={MAX_TAKEBACKS - used[incoming.by] - 1} onAllow={allow} onDecline={decline} />
      )}
      {state.phase === 'over' && <GameOver db={db} s={view} me={me} deck={deck} eventType="Gunbrew online" oppName={oppName} onDone={onExit} />}
    </>
  )
}

function TakebackPrompt({ name, text, left, onAllow, onDecline }: { name: string; text: string; left: number; onAllow: () => void; onDecline: () => void }) {
  const [secs, setSecs] = useState(15)
  useEffect(() => {
    if (secs <= 0) { onDecline(); return }
    const t = setTimeout(() => setSecs(v => v - 1), 1000)
    return () => clearTimeout(t)
  }, [secs, onDecline])
  return (
    <section role="alertdialog" aria-label="Takeback request" className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-lg flex-col gap-3 rounded-t-2xl border-t-2 border-fin bg-panel px-4 pt-4 shadow-2xl" style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}>
      <b className="font-display text-lg">{name} wants to take back a move</b>
      <p className="rounded-lg bg-base px-3 py-2 text-sm">{text}</p>
      <p className="text-xs text-muted">Only their last move. Moves that showed hidden cards can't be taken back.</p>
      <div className="flex items-center gap-2 text-xs text-muted">
        <span className="h-1 flex-1 overflow-hidden rounded bg-line"><span className="block h-full bg-fin" style={{ width: `${(secs / 15) * 100}%` }} /></span>Declines in {secs} s
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-ghost h-12" onClick={onDecline}>Decline</button>
        <button className="btn-primary h-12" onClick={onAllow}>Allow</button>
      </div>
      <p className="text-center text-[11px] text-muted">{left} left for {name} after this</p>
    </section>
  )
}
