// Saved games: the list, and a viewer that steps through one on the battle board.
import { useEffect, useMemo, useState } from 'react'
import { PageTitle } from '../components/Layout'
import { BoardE, type CardDb } from '../battle/BoardE'
import { replayFrames } from '../battle/replayFrames'
import { decodeReplay, encodeReplay, listReplays, type Replay } from '../lib/replays'

const RESULT = { W: ['Won', 'text-ok'], L: ['Lost', 'text-bad'], D: ['Draw', 'text-muted'] } as const

const title = (r: Replay) => `${r.deckNames[r.side]} vs ${r.deckNames[1 - r.side]}`

export function ReplayList({ onOpen, onExit }: { onOpen: (r: Replay) => void; onExit: () => void }) {
  const [list] = useState(listReplays)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const open = async () => {
    setErr('')
    try { onOpen(await decodeReplay(code)) } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }
  return (
    <>
      <div className="mb-4 flex items-center gap-1 [&>div]:mb-0">
        <button onClick={onExit} aria-label="Back" className="-ml-2 grid h-11 w-11 place-items-center rounded-full">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m15 6-6 6 6 6" /></svg>
        </button>
        <PageTitle>Replays</PageTitle>
      </div>
      <div className="flex flex-col gap-3 pb-[max(env(safe-area-inset-bottom),var(--overlay-bottom,0px))]">
        <form className="flex items-end gap-2 rounded-2xl bg-panel p-4" onSubmit={e => { e.preventDefault(); void open() }}>
          <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-semibold">Open replay code
            <input value={code} onChange={e => setCode(e.target.value)} placeholder="Paste a code" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="h-11 w-full bg-base" />
          </label>
          <button className="btn-ghost h-11" disabled={!code.trim()}>Open</button>
        </form>
        {err && <p role="alert" className="text-sm text-bad">{err}</p>}
        {list.length === 0 ? <p className="text-sm text-muted">No replays yet. Finished games are saved here on this phone (the last 30).</p> : (
          <ul className="flex flex-col gap-2">
            {list.map(r => (
              <li key={r.id}>
                <button onClick={() => onOpen(r)} className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-line bg-panel px-3 py-2 text-left">
                  <b className={`w-10 shrink-0 font-display text-sm ${RESULT[r.result][1]}`}>{RESULT[r.result][0]}</b>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{title(r)}</span>
                    <span className="block text-xs text-muted">{r.mode === 'ai' ? 'Vs AI' : `Vs ${r.record.names[1 - r.side]}`} · {r.turns} {r.turns === 1 ? 'turn' : 'turns'} · {new Date(r.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span></span>
                  <span className="text-xs font-semibold text-fin">Watch</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}

type Loaded = Awaited<ReturnType<typeof replayFrames>>

export function ReplayViewer({ db, replay, onExit }: { db: CardDb; replay: Replay; onExit: () => void }) {
  const me = replay.side
  const oppName = replay.mode === 'ai' ? 'AI' : replay.record.names[1 - me]
  const [data, setData] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  // jumping anywhere but one step on redraws the board, so effects don't play backwards
  const [at, setAt] = useState({ i: 0, jump: 0 })
  const [playing, setPlaying] = useState(false)
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState<'no' | 'yes' | 'show'>('no')

  useEffect(() => {
    let off = false
    const players: [string, string] = me === 0 ? ['You', oppName] : [oppName, 'You']
    replayFrames(replay.record, me, n => db.get(n)?.name ?? n, players).then(d => { if (!off) setData(d) }).catch(() => { if (!off) setFailed(true) })
    // made ahead of time: copying has to happen right on the tap
    encodeReplay(replay).then(c => { if (!off) setCode(c) }).catch(() => {})
    return () => { off = true }
  }, [replay, db, me, oppName])

  const last = (data?.frames.length ?? 1) - 1
  const go = (i: number) => setAt(a => { const n = Math.max(0, Math.min(last, i)); return { i: n, jump: n === a.i + 1 || n === a.i ? a.jump : a.jump + 1 } })
  const running = playing && at.i < last
  useEffect(() => {
    if (!running) return
    const t = setTimeout(() => setAt(a => ({ ...a, i: a.i + 1 })), 1100)
    return () => clearTimeout(t)
  }, [running, at.i])

  const log = useMemo(() => data?.frames.slice(0, at.i + 1).flatMap((f, k) => (k ? f.lines : [])) ?? [], [data, at.i])
  const frame = data?.frames[at.i]
  const spots = useMemo(() => (data && frame ? data.spots.filter(s => s.id < frame.raw) : []), [data, frame])

  if (failed || !data || !frame) return (
    <div className="gb-table fixed inset-0 z-30 flex flex-col items-center justify-center gap-3 px-6 text-center text-ink">
      {failed ? <><b className="font-display text-lg">This replay won't play</b><p className="max-w-sm text-sm text-[#c9d0e4]">It may be from an older version of the game.</p><button className="btn-primary h-11 px-6" onClick={onExit}>Back</button></> : <span className="text-sm text-[#c9d0e4]">Loading replay…</span>}
    </div>
  )

  const turns = data.frames[last].view.turn
  const toTurn = (t: number) => { const i = data.frames.findIndex(f => f.view.turn >= t); setPlaying(false); go(i < 0 ? last : i) }
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied('yes'); setTimeout(() => setCopied('no'), 2000) } catch { setCopied('show') }
  }
  const btn = 'grid h-11 min-w-11 place-items-center rounded-full bg-white/10 disabled:opacity-40'

  const controls = (
    <div className="flex flex-col gap-1.5 px-3 pt-1" style={{ paddingBottom: 'calc(0.5rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
      <p className="line-clamp-2 min-h-9 text-center text-xs leading-[18px] text-[#c9d0e4]" aria-live="polite">{frame.lines.filter(l => !l.startsWith('—') || frame.lines.length === 1).join(' · ')}</p>
      <label className="flex items-center gap-2 text-xs text-muted">
        <span className="w-16 shrink-0 tabular-nums">Turn {frame.view.turn}/{turns}</span>
        <input type="range" min={0} max={turns} value={frame.view.turn} onChange={e => toTurn(Number(e.target.value))} aria-label="Turn" className="h-11 flex-1 border-0 bg-transparent p-0 accent-[var(--color-fin)]" />
      </label>
      <div className="flex items-center gap-2">
        <button className={btn} aria-label="Step back" disabled={at.i === 0} onClick={() => { setPlaying(false); go(at.i - 1) }}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor"><path d="M7 5h2v14H7zM20 5v14L10 12z" /></svg></button>
        <button className="grid h-12 w-16 place-items-center rounded-full bg-fin text-fin-ink" aria-label={running ? 'Pause' : 'Play'} onClick={() => { if (running) { setPlaying(false); return } if (at.i >= last) go(0); setPlaying(true) }}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor"><path d={running ? 'M7 5h3v14H7zM14 5h3v14h-3z' : 'M8 5v14l11-7z'} /></svg></button>
        <button className={btn} aria-label="Step forward" disabled={at.i === last} onClick={() => { setPlaying(false); go(at.i + 1) }}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor"><path d="M15 5h2v14h-2zM4 5l10 7-10 7z" /></svg></button>
        <span className="ml-1 text-[11px] tabular-nums text-muted">{at.i}/{last}</span>
        <button className="ml-auto h-11 whitespace-nowrap rounded-full bg-white/10 px-3 text-xs disabled:opacity-40" disabled={!code} onClick={() => void copy()}>{copied === 'yes' ? 'Copied' : 'Copy replay code'}</button>
      </div>
      {copied === 'show' && <input readOnly value={code} aria-label="Replay code" onFocus={e => e.target.select()} className="h-11 w-full" />}
    </div>
  )

  return <BoardE key={at.jump} readOnly controls={controls} db={db} view={frame.view} actions={[]} me={me} send={() => {}} log={log} spots={spots} error="" clearError={() => {}}
    oppLabel={oppName} oppStatus={`Replay · ${replay.deckNames[1 - me]}`} onLeave={onExit} />
}
