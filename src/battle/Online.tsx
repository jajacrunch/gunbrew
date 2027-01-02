import { useCallback, useEffect, useRef, useState } from 'react'
import { store, type Room } from '../data'
import type { Deck } from '../lib/types'
import type { CardDb } from './BoardE'
import { recordGame } from './recordGame'
import { BoardE } from './BoardE'
import { Match, prettyLog, REVEALS, sameMove, spotlightEvents } from './eng/client'
import type { Action, MatchRecord } from './eng/types'
import { useTurnAlert } from '../hooks/useTurnAlert'
import { recordLeagueWin } from '../lib/league'
import { roomNeedsMe, roomPath } from '../lib/turnAlert'
import { engineDeck, GameOverE, GoFirst, OpeningHandE, toDeckList } from '../pages/Battle'

// what an online room stores: the match record (seed, decks, every action) plus takebacks used
// waiting = whose answer the game needs, winner = who won (both 0 host, 1 guest)
type OnlineRecord = MatchRecord & { takebacks: [number, number]; waiting?: number | null; winner?: number | null }

const MAX_TAKEBACKS = 3
const DECISION_SECONDS = 120

// ---------- lobby ----------
export function OnlineSetup({ db, deck, onExit, joinCode = '', roomId = '' }: { db: CardDb; deck: Deck; onExit: () => void; joinCode?: string; roomId?: string }) {
  const [room, setRoom] = useState<Room | null>(null)
  const [code, setCode] = useState(joinCode)
  const [takebacks, setTakebacks] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [resume, setResume] = useState<Room[]>([])
  const [meId, setMeId] = useState('')

  useEffect(() => { store.me().then(m => setMeId(m?.id ?? '')).catch(() => {}) }, [])
  // keep the "Your turn" chips fresh while the list is open
  const inRoom = !!room
  useEffect(() => {
    if (inRoom) return
    const load = () => { if (document.visibilityState === 'visible') store.myRooms().then(setResume).catch(() => {}) }
    store.myRooms().then(setResume).catch(() => {})
    const t = setInterval(load, 10000)
    document.addEventListener('visibilitychange', load)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', load) }
  }, [inRoom])
  // opened from a notification: go straight back into that game
  useEffect(() => { if (roomId) store.getRoom(roomId).then(r => { if (r) setRoom(r) }).catch(() => {}) }, [roomId])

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

      {meId && resume.some(r => r.status === 'playing') && <YourGames rooms={resume} meId={meId} onOpen={setRoom} />}

      <section className="flex flex-col gap-3 rounded-2xl bg-panel p-4">
        <b className="font-display text-lg">Make a room</b>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Allow takebacks<span className="block text-xs text-muted">Undo your last move if the other player allows it. Up to {MAX_TAKEBACKS} per game.</span></span>
          <input type="checkbox" checked={takebacks} onChange={e => setTakebacks(e.target.checked)} className="h-6 w-6 accent-[var(--color-fin)]" />
        </label>
        <button className="btn-primary h-12" disabled={busy} onClick={() => run(() => store.createRoom(list, { takebacks }))}>Make a room</button>
      </section>

      <form className="flex items-end gap-2 rounded-2xl bg-panel p-4" onSubmit={e => { e.preventDefault(); if (code.trim()) void run(() => store.joinRoom(code, list)) }}>
        <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-semibold">Got a room code?
          <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="e.g. GX4821" autoCapitalize="characters"
            className="h-11 w-full rounded-lg border border-line bg-base px-3 font-display text-base tracking-widest" />
        </label>
        <button className="btn-ghost h-11" disabled={busy || code.trim().length !== 6}>Join</button>
      </form>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
    </div>
  )
}

export function YourGames({ rooms, meId, onOpen }: { rooms: Room[]; meId: string; onOpen: (r: Room) => void }) {
  return (
    <section aria-label="Your games" className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-muted">Your games</h2>
      {rooms.filter(r => r.status === 'playing').map(r => (
        <button key={r.id} className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-line bg-panel px-3 py-2 text-left" onClick={() => onOpen(r)}>
          <span className="min-w-0"><b className="block truncate">vs {r.host === meId ? r.guestName : r.hostName}</b><span className="text-xs text-muted">Room {r.code}</span></span>
          {roomNeedsMe(r, meId)
            ? <span className="shrink-0 rounded-full bg-fin px-3 py-1 text-xs font-bold text-fin-ink">Your turn</span>
            : <span className="shrink-0 text-xs text-muted">Resume</span>}
        </button>
      ))}
    </section>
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
  const me = room.host === meId ? 0 : 1
  const opp = 1 - me
  const oppName = (me === 0 ? room.guestName : room.hostName) ?? 'Friend'
  const match = useRef<Match | null>(null)
  const [tick, setTick] = useState(0) // re-render after the match changes
  const [failed, setFailed] = useState('')
  // after your move: how many actions the room had, and whether the move showed anything new
  const lastMine = useRef<{ count: number; shown: boolean } | null>(null)

  const take = useCallback((r: Room) => {
    const cur = roomRef.current
    if (r.version < cur.version) return
    // polls repeat the same room: only update when something changed
    if (r.version === cur.version && r.updatedAt === cur.updatedAt && JSON.stringify(r.takeback) === JSON.stringify(cur.takeback) && r.guestName === cur.guestName) return
    setRoom(r)
  }, [])
  const [theirEmote, setTheirEmote] = useState<{ text: string; at: number } | null>(null)
  const [myEmote, setMyEmote] = useState<{ text: string; at: number } | null>(null)
  useEffect(() => store.watchRoom(room.id, take, setOnline, e => setTheirEmote({ text: e.text, at: Date.now() })), [room.id, take])
  useEffect(() => { if (!theirEmote) return; const t = setTimeout(() => setTheirEmote(null), 2600); return () => clearTimeout(t) }, [theirEmote])
  useEffect(() => { if (!myEmote) return; const t = setTimeout(() => setMyEmote(null), 2000); return () => clearTimeout(t) }, [myEmote])
  const emote = (text: string) => { store.roomEmote?.(room.id, text); setMyEmote({ text, at: Date.now() }) }
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])

  // host starts the game once the guest has joined
  useEffect(() => {
    if (me !== 0 || room.state || !room.guestDeck) return
    const seed = Math.floor(Math.random() * 2 ** 31)
    const rec: OnlineRecord = { engine: 1, seed, decks: [engineDeck(room.hostDeck), engineDeck(room.guestDeck)], names: [room.hostName, room.guestName ?? 'Friend'], actions: [], takebacks: [0, 0] }
    void Match.create(rec)
      .then(m => { rec.waiting = m.view(0).ask?.player ?? null; m.free() }, () => {})
      .then(() => store.roomMove(room.id, room.version, rec, 'playing')).then(() => store.getRoom(room.id)).then(r => r && take(r))
  }, [me, room, take])

  const rec = room.state && (room.state as OnlineRecord).engine === 1 ? (room.state as OnlineRecord) : null

  // keep the local engine in step with the room: apply new actions, or rebuild after a takeback
  useEffect(() => {
    if (!rec) return
    let off = false
    const m = match.current
    const have = m?.record.actions ?? []
    const extends_ = m && m.record.seed === rec.seed && have.length <= rec.actions.length && have.every((a, i) => sameMove(a, rec.actions[i]))
    if (m && extends_) {
      try { for (const a of rec.actions.slice(have.length)) m.apply(a); setTick(t => t + 1) } catch (e) { setFailed(String(e)) }
      return
    }
    Match.create(rec).then(n => { if (off) { n.free(); return } match.current?.free(); match.current = n; setTick(t => t + 1) }).catch(e => setFailed(String(e)))
    return () => { off = true }
  }, [rec])
  useEffect(() => () => { match.current?.free(); match.current = null }, [])

  const sending = useRef(false)
  const send = useCallback(async (a: Action): Promise<void> => {
    const r = roomRef.current, cur = r.state as OnlineRecord, m = match.current
    if (!m || !cur || sending.current) return
    sending.current = true
    try { await sendNow(a, r, cur, m) } finally { sending.current = false }
  }, [me, take]) // eslint-disable-line react-hooks/exhaustive-deps
  const sendNow = async (a: Action, r: Room, cur: OnlineRecord, m: Match): Promise<void> => {
    // check it on a copy first, so an illegal move never reaches the room
    const f = m.fork()
    let over = false, shown = true, waiting: number | null = null, winner: number | null = null
    const n0 = m.log(me).length
    try { f.apply(a); const v = f.view(me); over = !!v.outcome; waiting = over ? null : v.ask?.player ?? null; winner = v.outcome?.winners[0] ?? null; shown = f.log(me, n0).some(l => REVEALS.test(l)) } catch { setError("That move isn't allowed right now"); f.free(); return }
    f.free()
    const next: OnlineRecord = { ...cur, actions: [...cur.actions, a], waiting, winner }
    const ok = await store.roomMove(r.id, r.version, next, over ? 'over' : 'playing').catch(() => null)
    const mark = () => { lastMine.current = a.player === me && a.act !== 'Concede' ? { count: next.actions.length, shown } : null }
    if (ok) { mark(); take({ ...r, state: next, version: r.version + 1, takeback: null, status: over ? 'over' : 'playing', updatedAt: new Date().toISOString() }); return }
    // the reply may have been lost on a bad connection: check whether the move landed anyway
    const fresh = await store.getRoom(r.id).catch(() => null)
    if (!fresh) { setError("Couldn't reach the game. Check your connection and try again."); return }
    const fr = fresh.state as OnlineRecord | null
    if (fr && fr.actions.length > cur.actions.length && sameMove(fr.actions[cur.actions.length], a)) { mark(); take(fresh); return }
    take(fresh)
    setError(fresh.version !== r.version ? 'The board changed. Check it and try again.' : "That move didn't go through. Try again.")
  }
  // back online: clear the error so any automatic answer runs again
  useEffect(() => { const on = () => setError(''); window.addEventListener('online', on); return () => window.removeEventListener('online', on) }, [])

  // keep the room in the address, so a notification or reload lands back here
  useEffect(() => {
    const path = roomPath(room.id)
    window.history.replaceState(window.history.state, '', path)
    return () => { if (location.pathname + location.search === path) window.history.replaceState(window.history.state, '', '/battle') }
  }, [room.id])

  // turn pings
  const live = rec && match.current ? match.current.view(me) : null
  const takebackForMe = !!room.takeback && room.takeback.by !== me && room.takeback.version === room.version
  const myMove = live ? !live.outcome && (live.ask?.player === me || takebackForMe) : null
  const ping = useTurnAlert(room.id, myMove, oppName, !!live && !live.outcome)
  const pingPrompt = ping.ask && <PingPrompt onYes={ping.yes} onNo={ping.no} />

  // league: the winner's phone records the result
  const iWon = room.status === 'over' && !!live?.outcome?.winners.includes(me)
  const oppId = me === 0 ? room.guest : room.host
  useEffect(() => { if (iWon && oppId) void recordLeagueWin(store, room.id, meId, oppId).catch(() => {}) }, [iWon, oppId, meId, room.id])

  // keep a replay of the finished game
  useEffect(() => {
    const m = match.current
    if (!m) return
    const v = m.view(me)
    if (v.outcome) recordGame({ id: `online-${room.id}`, mode: 'online', side: me, record: m.record, view: v, deckNames: [room.hostDeck.name, room.guestDeck?.name ?? 'Deck'] })
  }, [tick]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- waiting room ----------
  if (!rec) {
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
  if (failed) return <p className="rounded-xl bg-bad/15 p-4 text-sm">This game couldn't load: {failed}</p>
  const m = match.current
  if (!m) return <p className="p-4 text-center text-sm text-muted">Loading the game…</p>
  void tick

  // ---------- the game ----------
  const view = m.view(me)
  const actions = m.actions(me)
  const names: [string, string] = me === 0 ? ['You', oppName] : [oppName, 'You']
  const raw = m.log(me)
  const log = prettyLog(raw, n => db.get(n)?.name ?? n, names)
  const spots = spotlightEvents(raw, 0)
  const waitingOn = view.outcome ? null : view.ask?.player ?? null
  const left = Math.max(0, DECISION_SECONDS - Math.floor((now - Date.parse(room.updatedAt)) / 1000))
  const timer = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
  const oppSlow = waitingOn === opp && left === 0
  const mineToAnswer = actions.some(a => a.act !== 'Concede')

  // takebacks: only your own last move, only if it showed nothing new
  const used = rec.takebacks
  const tb = room.takeback
  const mine = lastMine.current
  const onlyPasses = !!mine && rec.actions.length >= mine.count && rec.actions.slice(mine.count).every(a => a.act === 'Pass' && a.player !== me)
  const canAsk = room.settings.takebacks && onlyPasses && !mine!.shown && used[me] < MAX_TAKEBACKS && !view.outcome && !tb
  const asked = tb && tb.by === me && tb.version === room.version
  const incoming = tb && tb.by !== me && tb.version === room.version ? tb : null
  const ask = () => store.roomTakeback(room.id, { by: me, version: room.version, prev: mine ? mine.count - 1 : rec.actions.length - 1, text: log.at(-1) ?? 'their last move' })
  const allow = async () => {
    if (!incoming) return
    const t: [number, number] = [...used] as [number, number]
    t[incoming.by]++
    const back: OnlineRecord = { ...rec, actions: rec.actions.slice(0, incoming.prev as number), takebacks: t, waiting: incoming.by, winner: null }
    const ok = await store.roomMove(room.id, room.version, back, 'playing')
    if (!ok) void store.getRoom(room.id).then(r => r && setRoom(r))
  }
  const decline = () => store.roomTakeback(room.id, null)
  const concede = (who: number) => { const c = (who === me ? actions : m.actions(who)).find(a => a.act === 'Concede'); if (c) void send(c) }
  // before claiming, make sure we really have the latest board and they really haven't moved
  const claim = async () => {
    const fresh = await store.getRoom(room.id).catch(() => null)
    if (!fresh) { setError("Couldn't reach the game. Check your connection and try again."); return }
    if (fresh.version !== room.version) { take(fresh); setError('They just moved. The board is up to date now.'); return }
    concede(opp)
  }
  const leave = () => {
    if (view.outcome) return onExit()
    if (confirm('Leave this game? You can come back from Battle. To give up, use Concede in the menu.')) onExit()
  }

  if (view.ask?.why === 'GoFirst') return (
    <>{pingPrompt}<GoFirst actions={actions} send={a => void send(a)} oppName={oppName}
      extra={<div className="flex w-full flex-col gap-2">
        {oppSlow && <button className="gb-plate h-11 bg-bad/20 text-sm font-semibold" onClick={() => void claim()}>{oppName} hasn't picked for 2 minutes. Claim the win</button>}
        <button className="h-11 text-sm text-muted" onClick={leave}>Leave for now</button>
      </div>} /></>
  )
  if (mineToAnswer && view.ask?.why === 'Redraw') return <>{pingPrompt}<OpeningHandE db={db} view={view} me={me} oppName={oppName} actions={actions} send={a => void send(a)} /></>

  return (
    <>
      {pingPrompt}
      <BoardE db={db} view={view} actions={actions} me={me} send={a => void send(a)} log={log} error={error} clearError={() => setError('')}
        oppLabel={oppName} spots={spots} oppStatus={<><span className={online ? 'text-ok' : 'text-bad'}>{online ? 'Connected' : 'Away'}</span> · Hand {view.players[opp].hand.count}</>}
        timer={waitingOn !== null ? timer : undefined}
        undo={room.settings.takebacks ? { label: asked ? 'Asked…' : 'Take back', enabled: !!canAsk, run: () => void ask() } : undefined}
        extra={
          <>
            {oppSlow && (
              <div className="flex items-center gap-2 rounded-xl bg-bad/15 px-3 py-2 text-xs">
                <span className="flex-1">{oppName} hasn't moved for 2 minutes.</span>
                <button className="btn-ghost h-9 text-xs" onClick={() => void claim()}>Claim the win</button>
              </div>
            )}
            {!online && !view.outcome && <p className="rounded-xl bg-fin/10 px-3 py-2 text-xs">{oppName} doesn't have the game open. Their moves will show up when they're back.</p>}
          </>
        }
        onLeave={leave} />
      {incoming && <TakebackPrompt name={oppName} text={incoming.text} left={MAX_TAKEBACKS - used[incoming.by] - 1} onAllow={allow} onDecline={decline} />}
      {!view.outcome && <Emotes onSend={emote} theirs={theirEmote} mine={myEmote} oppName={oppName} />}
      {view.outcome && <GameOverE db={db} view={view} me={me} log={log} deck={deck} eventType="Gunbrew online" oppName={oppName} onDone={onExit} />}
    </>
  )
}

export function PingPrompt({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <section role="dialog" aria-label="Turn notifications" className="fixed inset-x-3 z-[60] mx-auto flex max-w-md flex-col gap-2 rounded-2xl border border-fin bg-panel p-3 text-ink shadow-2xl" style={{ top: 'calc(0.75rem + env(safe-area-inset-top))' }}>
      <b className="font-display">Get a ping when it's your turn?</b>
      <p className="text-xs text-muted">Works while Gunbrew is still open in the background.</p>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-ghost h-11" onClick={onNo}>Not now</button>
        <button className="btn-primary h-11" onClick={onYes}>Ping me</button>
      </div>
    </section>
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
    <section role="alertdialog" aria-label="Takeback request" className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-lg flex-col gap-3 rounded-t-2xl border-t-2 border-fin bg-panel px-4 pt-4 shadow-2xl" style={{ paddingBottom: 'calc(1.25rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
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

// quick reactions: a button that opens a few choices, and bubbles for what each side sent
const EMOTES = ['GG', 'Nice!', 'Oops', 'Hmm…', 'Hurry up', 'Well played']
function Emotes({ onSend, theirs, mine, oppName }: { onSend: (t: string) => void; theirs: { text: string; at: number } | null; mine: { text: string; at: number } | null; oppName: string }) {
  const [open, setOpen] = useState(false)
  const [cool, setCool] = useState(false)
  const send = (t: string) => { if (cool) return; onSend(t); setOpen(false); setCool(true); setTimeout(() => setCool(false), 2500) }
  return (
    <>
      {theirs && <span key={theirs.at} className="gb-emote pointer-events-none fixed inset-x-6 top-[74px] z-[48] mx-auto w-fit max-w-[calc(100%-3rem)] truncate rounded-2xl bg-[#d8392f] px-4 py-2 font-display text-sm font-bold text-white shadow-[0_6px_20px_#000b]" role="status">{oppName}: {theirs.text}</span>}
      {mine && <span key={mine.at} className="gb-emote pointer-events-none fixed inset-x-6 bottom-[210px] z-[48] mx-auto w-fit rounded-2xl bg-[#2f63e0] px-4 py-2 font-display text-sm font-bold text-white shadow-[0_6px_20px_#000b]">{mine.text}</span>}
      <div className="fixed right-3 top-[30%] z-[48] flex flex-row-reverse items-start gap-1.5">
        <button className="grid h-11 w-11 place-items-center rounded-full bg-[#262d37]/90 text-lg shadow-lg ring-1 ring-white/10 disabled:opacity-40" aria-label="Send a reaction" aria-expanded={open} disabled={cool} onClick={() => setOpen(o => !o)}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /></svg>
        </button>
        {open && <div className="flex max-w-[230px] flex-wrap justify-end gap-1.5">{EMOTES.map((t, i) => (
          <button key={t} className="gb-rise h-10 rounded-full bg-[#262d37] px-4 text-sm font-semibold shadow-lg ring-1 ring-white/10 active:bg-fin active:text-fin-ink" style={{ animationDelay: `${i * 30}ms` }} onClick={() => send(t)}>{t}</button>
        ))}</div>}
      </div>
    </>
  )
}
