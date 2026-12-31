import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useBottomSheet } from '../hooks/useBottomSheet'
import type { Card } from '../lib/types'
import { canAttack, canPlay, isLinked, level, MAX_UNITS, other, readyResources, targetsFor, unitKeywords, unitStats, type CardDb } from './engine'
import { describeTarget, drawAllowance } from './effects'
import { canPairAsPilot, hasTrigger } from './cardText'
import { attackPreview, fight } from './preview'
import type { Action, GameState, ManualOp, PlayerId, Target, UnitInPlay } from './types'
import './battle.css'
import { FxLayer } from './Fx'

interface Props {
  db: CardDb
  s: GameState
  me: PlayerId
  act: (a: Action) => void
  error: string
  clearError: () => void
  undo?: { label: string; enabled: boolean; run: () => void }
  oppLabel: string
  oppStatus?: ReactNode
  timer?: string
  extra?: ReactNode
  onLeave: () => void
}

type Sheet =
  | { kind: 'unit'; uid: string }
  | { kind: 'hand'; index: number }
  | { kind: 'card'; cardId: string }
  | { kind: 'pair'; index: number }
  | { kind: 'replace'; index: number }
  | { kind: 'support'; uid: string }
  | { kind: 'log' }
  | { kind: 'menu' }
  | null
const SHEET_LABEL: Record<NonNullable<Sheet>['kind'], string> = {
  unit: 'Unit', hand: 'Card in hand', card: 'Card', pair: 'Pair with a unit', replace: 'Board full', support: 'Support', log: 'Game log', menu: 'Menu',
}
const Part = ({ when, children }: { when: boolean; children: ReactNode }) => (when ? <>{children}</> : null)

const FRAME: Record<string, string> = { blue: '#4c7df0', green: '#3fae6a', red: '#e0503f', white: '#d9d3c2', purple: '#9a6be0' }
const FACE: Record<string, string> = {
  blue: 'linear-gradient(160deg,#16306e,#2f5fd0)', green: 'linear-gradient(160deg,#0f4a2e,#2c8d55)', red: 'linear-gradient(160deg,#5a1a14,#b8402f)',
  white: 'linear-gradient(160deg,#4a463c,#9a9282)', purple: 'linear-gradient(160deg,#341c63,#7a4fc4)',
}

// ---------- card faces ----------
export function Art({ card, cardId }: { card?: Card; cardId: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className="absolute inset-0 overflow-hidden rounded-[inherit]" style={{ background: FACE[card?.colour ?? 'white'] ?? FACE.white }}>
      {card?.imageUrl && !failed
        ? <img src={card.imageUrl} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-cover" draggable={false} />
        : <span className="absolute inset-x-1 top-1/3 text-center text-[9px] font-semibold leading-tight text-white/85">{card?.name ?? cardId}</span>}
    </span>
  )
}

export function Back({ className = '' }: { className?: string }) {
  return <span className={`gb-back relative block aspect-[63/88] rounded-[5px] ${className}`} aria-hidden />
}

function Unit({ db, s, u, state, onTap, mine }: { db: CardDb; s: GameState; u: UnitInPlay; state?: 'ready' | 'target' | 'selected' | 'dim'; onTap: () => void; mine: boolean }) {
  const c = db.get(u.cardId)
  const { ap, hp } = unitStats(db, u)
  const left = hp - u.damage
  const kw = unitKeywords(db, u)
  const fresh = mine && u.deployedTurn === s.turn && !isLinked(db, u) && !u.rested
  const attacking = s.battle?.attacker === u.uid
  const ring = state === 'ready' ? 'gb-ready' : state === 'target' ? 'gb-target' : state === 'selected' ? 'ring-[3px] ring-fin shadow-[0_8px_24px_#f2c23055]' : ''
  return (
    <button type="button" onClick={onTap} data-uid={u.uid}
      aria-label={`${c?.name ?? u.cardId}, AP ${ap}, HP ${left}${u.rested ? ', rested' : ''}${u.pilotId ? `, pilot ${db.get(u.pilotId)?.name}` : ''}`}
      className={`relative block aspect-[63/88] w-full transition-transform duration-200 ${u.rested ? 'rotate-[10deg] scale-[.88] brightness-75' : ''} ${state === 'selected' ? '-translate-y-2' : ''} ${state === 'dim' ? 'opacity-40' : ''}`}>
      <span className="gb-pop block h-full w-full">
      <span key={`${u.damage}`} className={`relative block h-full w-full rounded-[6px] ${u.damage ? 'gb-shake' : ''} ${attacking ? 'gb-lunge' : ''} ${ring}`}
        style={{ ['--lunge' as string]: mine ? '-16px' : '16px', boxShadow: ring ? undefined : `0 0 0 1.5px ${FRAME[c?.colour ?? 'white']}, 0 4px 10px #0008` }}>
        <Art card={c} cardId={u.cardId} />
        {u.pilotId && <span className="absolute -right-1 -top-1 h-4 w-4 overflow-hidden rounded-full border border-white/70 shadow" aria-hidden><Art card={db.get(u.pilotId)} cardId={u.pilotId} /></span>}
        {kw.blocker && <span className="absolute -left-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-fin text-fin-ink shadow" aria-hidden>
          <svg viewBox="0 0 24 24" className="h-2.5 w-2.5" fill="currentColor"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" /></svg></span>}
        {fresh && <span className="absolute inset-x-0 top-1/3 bg-black/55 py-0.5 text-center text-[8px] font-bold uppercase tracking-wider text-white/90" aria-hidden>Next turn</span>}
        <span className="absolute inset-x-0 bottom-0 flex justify-between px-0.5 pb-0.5 font-display text-[13px] font-bold leading-none">
          <span className="rounded-[3px] bg-[#0b0f1d]/90 px-1 py-0.5 text-[#ffd9a0]">{ap}</span>
          <span className={`rounded-[3px] bg-[#0b0f1d]/90 px-1 py-0.5 ${u.damage ? 'text-bad' : 'text-[#bfe6ff]'}`}>{left}</span>
        </span>
      </span>
      </span>
    </button>
  )
}

function Row({ children, count }: { children: ReactNode[]; count: number }) {
  return (
    <div className="mx-auto grid w-full max-w-[420px] grid-cols-6 gap-1.5 px-1.5 landscape:max-w-[360px]">
      {children}
      {Array.from({ length: Math.max(0, MAX_UNITS - count) }, (_, i) => <span key={i} className="aspect-[63/88] rounded-[6px] border border-white/[.07] bg-white/[.02]" aria-hidden />)}
    </div>
  )
}

// shields as a stack of card backs, base as a small card next to it
function Defences({ db, p, target, onTarget, shake, side }: { db: CardDb; p: GameState['players'][0]; target: boolean; onTarget?: () => void; shake: number; side: number }) {
  const bhp = p.base ? (p.base.cardId === 'EX' ? 3 : db.get(p.base.cardId)?.hp ?? 0) - p.base.damage : 0
  const inner = (
    <>
      <span key={shake} className={`relative block h-12 w-[54px] ${shake ? 'gb-shake' : ''}`} aria-label={`${p.shields.length} shields`}>
        {Array.from({ length: Math.min(p.shields.length, 6) }, (_, i) => <span key={i} className="absolute top-0" style={{ left: i * 4 }}><Back className="w-[30px]" /></span>)}
        {p.shields.length === 0 && <span className="absolute left-0 top-0 aspect-[63/88] w-[30px] rounded-[5px] border border-dashed border-bad/60" />}
        <span className={`absolute -bottom-1 right-0 rounded-full px-1.5 font-display text-xs font-bold leading-5 ${p.shields.length ? 'bg-[#0b0f1d] text-ink' : 'bg-bad text-white'}`}>{p.shields.length}</span>
      </span>
      <span className="relative block h-12 w-[50px]" aria-label={p.base ? `Base, ${bhp} HP` : 'No base'}>
        {p.base ? (
          <span className="absolute left-0 top-1 block h-[30px] w-[44px] overflow-hidden rounded-[5px] border border-white/20" style={{ background: 'linear-gradient(135deg,#2b3566,#495a9e)' }}>
            {p.base.cardId !== 'EX' ? <Art card={db.get(p.base.cardId)} cardId={p.base.cardId} />
              : <span className="absolute inset-0 grid place-items-center font-display text-[9px] font-bold tracking-wider text-white/80">EX BASE</span>}
          </span>
        ) : <span className="absolute left-0 top-1 h-[30px] w-[44px] rounded-[5px] border border-dashed border-white/15" />}
        {p.base && <span className="absolute bottom-0 right-0 rounded-full bg-[#0b0f1d] px-1.5 font-display text-xs font-bold leading-5 text-[#bfe6ff]">{bhp}</span>}
      </span>
    </>
  )
  const cls = `relative flex items-center gap-1 rounded-xl px-1.5 py-1 ${target ? 'gb-target bg-bad/10' : ''}`
  return onTarget && target
    ? <button type="button" onClick={onTarget} className={cls} aria-label="Attack the player" data-fx={`def-${side}`}>{inner}</button>
    : <div className={cls} data-fx={`def-${side}`}>{inner}</div>
}

function Gems({ p }: { p: GameState['players'][0] }) {
  const lv = level(p), ready = readyResources(p)
  return (
    <div className="flex items-center gap-1.5" aria-label={`Level ${lv}, ${ready} resources ready`}>
      <span className="font-display text-lg font-bold leading-none text-fin">{lv}</span>
      <span className="flex flex-wrap gap-[4px]" style={{ maxWidth: 90 }}>
        {Array.from({ length: lv }, (_, i) => (
          <span key={i} className={`h-2.5 w-2.5 rotate-45 rounded-[2px] ${i < ready ? 'bg-fin shadow-[0_0_6px_#f2c230]' : 'bg-fin/20'} ${i >= p.resources ? 'outline outline-1 outline-white/80' : ''}`} />
        ))}
      </span>
    </div>
  )
}

function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  const panel = useBottomSheet<HTMLDivElement>(open, onClose)
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/75" onClick={onClose}>
      <div ref={panel} role="dialog" aria-label={label} onClick={e => e.stopPropagation()}
        className="gb-rise flex max-h-[92vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-t-[22px] border-t border-white/10 bg-[#121830] px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-2 shadow-2xl">
        <span aria-hidden className="mx-auto h-1 w-9 shrink-0 rounded-full bg-white/20" />
        {children}
      </div>
    </div>
  )
}

function BigCard({ db, cardId, children }: { db: CardDb; cardId: string; children?: ReactNode }) {
  const c = db.get(cardId)
  if (!c) return null
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-3">
        <span className="relative block aspect-[63/88] w-36 shrink-0 rounded-[10px]" style={{ boxShadow: `0 0 0 2px ${FRAME[c.colour ?? 'white']}, 0 12px 30px #000a` }}>
          <Art card={c} cardId={cardId} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <b className="font-display text-lg leading-tight">{c.name}</b>
          <span className="text-[11px] text-muted">{c.type[0].toUpperCase() + c.type.slice(1)} · {c.id}</span>
          <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
            {c.level != null && <span className="rounded-md bg-white/5 px-2 py-1">Lv <b className="font-display">{c.level}</b></span>}
            {c.cost != null && <span className="rounded-md bg-white/5 px-2 py-1">Cost <b className="font-display">{c.cost}</b></span>}
            {c.ap != null && <span className="rounded-md bg-white/5 px-2 py-1 text-[#ffd9a0]">AP <b className="font-display">{c.ap}</b></span>}
            {c.hp != null && <span className="rounded-md bg-white/5 px-2 py-1 text-[#bfe6ff]">HP <b className="font-display">{c.hp}</b></span>}
          </div>
          {c.link && <span className="text-xs text-fin">Link {c.link}</span>}
        </div>
      </div>
      {c.effect && <p className="whitespace-pre-line text-sm leading-relaxed text-[#d7dcec]">{c.effect}</p>}
      {children}
    </div>
  )
}

// ---------- the board ----------
export function Board({ db, s, me, act, error, clearError, undo, oppLabel, oppStatus, timer, extra, onLeave }: Props) {
  const [sheet, setSheet] = useState<Sheet>(null)
  const root = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [aiming, setAiming] = useState<Target | null>(null)
  const [targeting, setTargeting] = useState(false)
  const close = () => setSheet(null)
  const my = s.players[me], opp = s.players[other(me)]
  const myTurn = s.active === me
  const pend = s.pending
  const myPrompt = pend && 'player' in pend && pend.player === me ? pend : null
  const free = myTurn && !pend && !s.battle && s.phase === 'main'
  const resolving = myPrompt?.kind === 'effect'
  const discarding = myPrompt?.kind === 'discard'
  const inAction = myPrompt?.kind === 'action'
  const choosing = myPrompt?.kind === 'choose' ? myPrompt : null
  const [picked, setPicked] = useState<string[]>([])
  const [pickedHand, setPickedHand] = useState<number[]>([])
  useEffect(() => { setPicked([]); setPickedHand([]) }, [s.version])
  const pickable = new Set(choosing?.step.kind === 'target' ? targetsFor(db, s, me, choosing.step).map(u => u.uid) : [])
  const name = (id: string) => db.get(id)?.name ?? id
  const sel = selected ? my.units.find(u => u.uid === selected) ?? null : null

  useEffect(() => { if (!error) return; const t = setTimeout(clearError, 3500); return () => clearTimeout(t) }, [error, clearError])
  // drop the selection when it stops making sense
  useEffect(() => { if (!free || (selected && !sel)) { setSelected(null); setTargeting(false); setAiming(null) } }, [free, selected, sel])

  // turn banner: one sweep when your turn starts
  const [banner, setBanner] = useState(0)
  const lastTurn = useRef(s.turn)
  useEffect(() => {
    if (s.turn !== lastTurn.current && s.active === me && s.phase === 'main') setBanner(b => b + 1)
    lastTurn.current = s.turn
  }, [s.turn, s.active, me, s.phase])

  // shields shake when one breaks
  const hits = useRef({ me: 0, opp: 0, counts: [my.shields.length, opp.shields.length] })
  if (hits.current.counts[0] > my.shields.length) hits.current.me++
  if (hits.current.counts[1] > opp.shields.length) hits.current.opp++
  hits.current.counts = [my.shields.length, opp.shields.length]

  const reset = () => { setSelected(null); setTargeting(false); setAiming(null) }
  const send = (a: Action) => { act(a); close(); reset() }
  const findAny = (uid: string) => my.units.find(u => u.uid === uid) ?? opp.units.find(u => u.uid === uid)
  const tick = [...s.log].reverse().find(l => !l.text.startsWith('Turn '))

  const status = s.phase === 'over' ? 'Game over'
    : discarding ? 'Discard down to 10'
      : pend && !myPrompt ? `${opp.name} is choosing…`
        : myTurn ? 'Your turn' : `${opp.name}'s turn`

  const togglePick = (uid: string) => {
    if (!choosing || choosing.step.kind !== 'target') return
    const max = choosing.step.max
    setPicked(p => p.includes(uid) ? p.filter(x => x !== uid) : max === 1 ? [uid] : p.length < max ? [...p, uid] : p)
  }
  const tapMine = (u: UnitInPlay) => {
    if (pickable.has(u.uid)) return togglePick(u.uid)
    if (!free) return setSheet({ kind: 'unit', uid: u.uid })
    if (selected === u.uid) return reset()
    setSelected(u.uid); setTargeting(false); setAiming(null)
  }
  const tapTheirs = (u: UnitInPlay) => {
    if (pickable.has(u.uid)) return togglePick(u.uid)
    if (targeting && sel && u.rested) return setAiming({ kind: 'unit', uid: u.uid })
    setSheet({ kind: 'unit', uid: u.uid })
  }
  const handTap = (i: number) => {
    if (discarding) return send({ type: 'discard', player: me, handIndex: i })
    if (choosing?.step.kind === 'discard' || choosing?.step.kind === 'mayDiscard') {
      const n = choosing.step.n
      return setPickedHand(p => p.includes(i) ? p.filter(x => x !== i) : n === 1 ? [i] : p.length < n ? [...p, i] : p)
    }
    reset()
    setSheet({ kind: 'hand', index: i })
  }

  const unitState = (u: UnitInPlay, mine: boolean): 'ready' | 'target' | 'selected' | 'dim' | undefined => {
    if (choosing?.step.kind === 'target') return picked.includes(u.uid) ? 'selected' : pickable.has(u.uid) ? 'target' : 'dim'
    if (mine) {
      if (selected === u.uid) return 'selected'
      if (targeting) return 'dim'
      return free && canAttack(db, s, u) ? 'ready' : undefined
    }
    if (s.battle?.target.kind === 'unit' && s.battle.target.uid === u.uid) return 'target'
    if (targeting) return u.rested ? 'target' : 'dim'
    return undefined
  }

  const tray: ReactNode = (() => {
    if (resolving && myPrompt?.kind === 'effect') return (
      <div className="flex items-center gap-3">
        <button className="gb-cast relative aspect-[63/88] w-12 shrink-0 rounded-[5px]" onClick={() => setSheet({ kind: 'card', cardId: myPrompt.cardId })} aria-label="See card"><Art card={db.get(myPrompt.cardId)} cardId={myPrompt.cardId} /></button>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-3 text-[13px] leading-snug">{myPrompt.text}</p>
          <p className="mt-0.5 text-[11px] text-muted">Tap units to apply it</p>
        </div>
        <div className="flex flex-col gap-1">
          {drawAllowance(myPrompt.text) > (myPrompt.drawn ?? 0) && <button className="btn-ghost h-9 px-3 text-xs" onClick={() => act({ type: 'manual', player: me, op: 'draw', amount: 1 })}>Draw 1 ({drawAllowance(myPrompt.text) - (myPrompt.drawn ?? 0)} left)</button>}
          <button className="btn-primary h-9 px-4" onClick={() => send({ type: 'effectDone', player: me })}>Done</button>
        </div>
      </div>
    )
    if (choosing) {
      const st = choosing.step
      if (st.kind === 'discard') return (
        <div className="flex items-center gap-3">
          <p className="flex-1 text-sm"><b>Discard {st.n}</b><span className="block text-xs text-muted">Tap {st.n === 1 ? 'a card' : `${st.n} cards`} in your hand</span></p>
          <button className="btn-primary h-10 px-5" disabled={pickedHand.length !== st.n} onClick={() => send({ type: 'choose', player: me, handIndexes: pickedHand })}>Discard</button>
        </div>
      )
      if (st.kind === 'mayDiscard') return (
        <div className="flex items-center gap-3">
          <button className="gb-cast relative aspect-[63/88] w-10 shrink-0 rounded-[4px]" onClick={() => setSheet({ kind: 'card', cardId: choosing.cardId })} aria-label="See card"><Art card={db.get(choosing.cardId)} cardId={choosing.cardId} /></button>
          <p className="min-w-0 flex-1 text-sm leading-snug"><b>Discard {st.n} to use this?</b><span className="line-clamp-2 block text-xs text-[#c9d0e4]">{choosing.text.replace(/^(?:【[^】]+】|\/)+/, '')}</span></p>
          <div className="flex flex-col gap-1">
            <button className="btn-ghost h-9 px-3 text-xs" onClick={() => send({ type: 'choose', player: me, handIndexes: [] })}>Skip</button>
            <button className="btn-primary h-9 px-4" disabled={pickedHand.length !== st.n} onClick={() => send({ type: 'choose', player: me, handIndexes: pickedHand })}>Discard</button>
          </div>
        </div>
      )
      if (st.kind !== 'target') return null
      const need = Math.min(st.min, pickable.size)
      return (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <button className="gb-cast relative aspect-[63/88] w-10 shrink-0 rounded-[4px]" onClick={() => setSheet({ kind: 'card', cardId: choosing.cardId })} aria-label="See card"><Art card={db.get(choosing.cardId)} cardId={choosing.cardId} /></button>
            <p className="min-w-0 flex-1 text-sm leading-snug"><b>{describeTarget(st)}</b><span className="line-clamp-2 block text-xs text-[#c9d0e4]">{choosing.text.replace(/^(?:【[^】]+】|\/)+/, '')}</span></p>
          </div>
          <div className={need === 0 ? 'grid grid-cols-[1fr_2fr] gap-2' : 'grid gap-2'}>
            {need === 0 && <button className="btn-ghost h-11" onClick={() => send({ type: 'choose', player: me, uids: [] })}>Skip</button>}
            <button className="btn-primary h-11 text-base" disabled={picked.length < Math.max(need, 1) || picked.length > st.max} onClick={() => send({ type: 'choose', player: me, uids: picked })}>
              {picked.length ? `Confirm ${picked.length}` : 'Tap a glowing unit'}
            </button>
          </div>
        </div>
      )
    }
    if (inAction) return (
      <div className="flex items-center gap-3">
        <p className="flex-1 text-sm"><b>Before damage</b><span className="block text-xs text-muted">Play an 【Action】 card or ability, or continue</span></p>
        <button className="btn-primary h-10 px-5" onClick={() => send({ type: 'pass', player: me })}>Continue</button>
      </div>
    )
    if (discarding && myPrompt?.kind === 'discard') return <p className="text-center text-sm"><b>Hand limit 10.</b> Tap {myPrompt.count > 1 ? `${myPrompt.count} cards` : 'a card'} to discard.</p>
    if (!sel) return null
    if (!targeting) return (
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 leading-tight">
          <b className="block truncate text-sm">{name(sel.cardId)}</b>
          <span className="text-xs text-muted">{canAttack(db, s, sel) ? 'Ready' : sel.rested ? 'Rested' : 'Can attack next turn'}</span>
        </div>
        <button className="btn-ghost h-10 px-3" onClick={() => setSheet({ kind: 'unit', uid: sel.uid })}>Details</button>
        {unitKeywords(db, sel).support > 0 && !sel.rested && <button className="btn-ghost h-10 px-3" onClick={() => setSheet({ kind: 'support', uid: sel.uid })}>Support</button>}
        {canAttack(db, s, sel) && <button className="btn-primary h-10 px-5" onClick={() => setTargeting(true)}>Attack</button>}
      </div>
    )
    if (!aiming) return (
      <div className="flex items-center gap-2">
        <p className="flex-1 text-sm"><b>Pick a target</b><span className="block text-xs text-muted">Their shields, or a rested unit</span></p>
        <button className="btn-ghost h-10 px-4" onClick={() => setTargeting(false)}>Cancel</button>
      </div>
    )
    const st = unitStats(db, sel)
    const blk = unitKeywords(db, sel).highManeuver ? [] : opp.units.filter(x => !x.rested && unitKeywords(db, x).blocker)
    const label = aiming.kind === 'player' ? opp.name : name(opp.units.find(x => x.uid === aiming.uid)?.cardId ?? '')
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm leading-snug"><b>{name(sel.cardId)} → {label}</b><span className="block text-[13px] text-[#c9d0e4]">{attackPreview(db, s, sel, me, aiming)}</span></p>
        {blk.length > 0 && <p className="text-xs leading-snug text-fin">{blk.map(b => `${name(b.cardId)} can block: ${fight(db, st.ap, st.hp - sel.damage, unitKeywords(db, sel).firstStrike, b)}`).join(' ')}</p>}
        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <button className="btn-ghost h-11" onClick={() => setAiming(null)}>Back</button>
          <button className="btn-primary h-11 text-base" onClick={() => send({ type: 'attack', player: me, uid: sel.uid, target: aiming })}>Attack</button>
        </div>
      </div>
    )
  })()

  return (
    <div ref={root} className="gb-table fixed inset-0 z-30 flex flex-col overflow-hidden text-ink landscape:flex-row">
      <FxLayer s={s} root={root} me={me} />
      <div className="gb-mat flex min-h-0 flex-1 flex-col landscape:min-w-0">
        {/* top bar */}
        <header className="flex items-center gap-2 px-2" style={{ paddingTop: 'calc(0.4rem + env(safe-area-inset-top))' }}>
          <button onClick={() => setSheet({ kind: 'menu' })} aria-label="Menu" className="grid h-9 w-9 place-items-center rounded-full bg-white/5 text-[#c9d0e4]">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
          </button>
          <div className="min-w-0 leading-tight">
            <b className="block truncate text-sm">{oppLabel}</b>
            <span className="text-[11px] text-muted">{oppStatus ?? `Deck ${opp.deck.length}`}</span>
          </div>
          <div className="ml-auto flex items-center" aria-label={`${oppLabel} has ${opp.hand.length} cards`}>
            {Array.from({ length: Math.min(opp.hand.length, 8) }, (_, i) => <Back key={i} className={`w-[18px] ${i ? '-ml-3' : ''}`} />)}
            <span className="ml-1.5 font-display text-xs font-bold text-[#c9d0e4]">{opp.hand.length}</span>
          </div>
        </header>

        {/* opponent side */}
        <section aria-label="Opponent" className="gb-zone gb-zone-opp mx-0 flex flex-col gap-1.5 pb-2.5 pt-1.5">
          <div className="flex items-center justify-between px-2">
            <Defences db={db} p={opp} side={other(me)} shake={hits.current.opp} target={targeting} onTarget={() => setAiming({ kind: 'player' })} />
            <Gems p={opp} />
          </div>
          <Row count={opp.units.length}>{opp.units.map(u => <Unit key={u.uid} db={db} s={s} u={u} mine={false} state={unitState(u, false)} onTap={() => tapTheirs(u)} />)}</Row>
        </section>

        <div className="max-h-12 min-h-1 flex-1" />
        {/* center line */}
        <div className="relative flex h-9 shrink-0 items-center justify-center">
          <span className="gb-front" />
          <span className={`relative flex items-center gap-2 rounded-full border px-3.5 py-1 font-display text-[13px] font-bold tracking-wide ${myTurn && s.phase !== 'over' ? 'border-fin/60 bg-[#2a2006] text-fin' : 'border-white/15 bg-[#151a30] text-[#c9d0e4]'}`}>
            {status}
            {timer && <span className="font-normal tabular-nums text-white/70">{timer}</span>}
          </span>
        </div>
        {tick && <p key={s.log.length} className="gb-tick -mt-1 truncate px-6 text-center text-[11px] text-[#c9d0e4]">{tick.text}</p>}

        <div className="max-h-12 min-h-1 flex-1" />
        {/* your side */}
        <section aria-label="You" className="gb-zone gb-zone-me flex flex-col gap-1.5 pb-1.5 pt-2.5">
          <Row count={my.units.length}>{my.units.map(u => <Unit key={u.uid} db={db} s={s} u={u} mine state={unitState(u, true)} onTap={() => tapMine(u)} />)}</Row>
          <div className="flex items-center justify-between px-2">
            <Defences db={db} p={my} side={me} shake={hits.current.me} target={false} />
            <div className="flex items-center gap-3 text-[11px] text-muted">
              <span>Deck <b className="font-display text-ink">{my.deck.length}</b></span>
              <span>Trash <b className="font-display text-ink">{my.trash.length}</b></span>
              <Gems p={my} />
            </div>
          </div>
        </section>

        {extra && <div className="flex flex-col gap-1.5 px-3 pt-2">{extra}</div>}
        <div className="min-h-4 flex-1 landscape:min-h-1" />
      </div>

      {/* tray + hand + controls */}
      <div className="relative flex flex-col landscape:w-[300px] landscape:justify-end">
        {tray && <div className="gb-rise absolute inset-x-2 bottom-full z-20 mb-1 rounded-2xl border border-white/10 bg-[#121830] p-3 shadow-[0_-8px_30px_#000a]">{tray}</div>}

        <section aria-label={`Your hand, ${my.hand.length} cards`} className="relative h-[126px] overflow-x-auto px-3 pt-3 landscape:h-[112px]">
          <div className="mx-auto flex w-max items-end pb-1">
            {my.hand.map((id, i) => {
              const c = db.get(id)
              const ok = (free || (inAction && c?.type === 'command' && hasTrigger(c, 'Action'))) && canPlay(db, my, id) && c?.type !== 'resource'
              const n = my.hand.length, mid = (n - 1) / 2
              const rot = n > 1 ? (i - mid) * Math.min(5, 26 / n) : 0
              return (
                <button key={`${id}-${i}`} onClick={() => handTap(i)} aria-label={`${name(id)}, cost ${c?.cost ?? 0}${ok ? ', playable' : ''}`}
                  className={`relative block w-[76px] shrink-0 origin-bottom landscape:w-[58px] ${i ? '-ml-6' : ''}`}
                  style={{ transform: `rotate(${rot}deg) translateY(${Math.abs(i - mid) * 2}px)` }}>
                  <span className="gb-pop block">
                    <span className={`relative block aspect-[63/88] rounded-[7px] ${ok ? 'gb-ready' : ''} ${discarding || choosing?.step.kind === 'discard' || choosing?.step.kind === 'mayDiscard' ? 'ring-2 ring-bad' : ''} ${pickedHand.includes(i) ? '-translate-y-3 ring-[3px] ring-fin' : ''}`}
                      style={{ boxShadow: ok || discarding || pickedHand.includes(i) ? undefined : `0 0 0 1.5px ${FRAME[c?.colour ?? 'white']}88, -4px 4px 10px #000a` }}>
                      <Art card={c} cardId={id} />
                      <span className={`absolute -left-1 -top-1 grid h-6 w-6 place-items-center rounded-full border-2 font-display text-[13px] font-bold ${ok ? 'border-fin bg-[#2a2006] text-fin' : 'border-white/30 bg-[#0b0f1d] text-white/80'}`}>{c?.cost ?? 0}</span>
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <nav aria-label="Turn actions" className="flex items-center gap-2 px-3 pt-1" style={{ paddingBottom: 'calc(0.6rem + env(safe-area-inset-bottom))' }}>
          <button onClick={() => setSheet({ kind: 'log' })} aria-label="Game log" className="grid h-11 w-11 place-items-center rounded-full bg-white/5 text-[#c9d0e4]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 6h14M5 12h14M5 18h9" /></svg>
          </button>
          {undo && (
            <button onClick={undo.run} disabled={!undo.enabled} className="flex h-11 items-center gap-1.5 rounded-full bg-white/5 px-4 text-sm font-semibold text-[#c9d0e4] disabled:opacity-30">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>{undo.label}
            </button>
          )}
          <button onClick={() => send({ type: 'endTurn', player: me })} disabled={!free}
            className={`ml-auto h-12 rounded-full px-7 font-display text-base font-bold tracking-wide transition ${free ? 'bg-fin text-fin-ink shadow-[0_6px_20px_#f2c23055]' : 'bg-white/5 text-white/30'}`}>
            End turn
          </button>
        </nav>
      </div>

      {banner > 0 && (
        <div key={banner} className="pointer-events-none fixed inset-x-0 top-[38%] z-50 flex justify-center" aria-hidden>
          <span className="gb-sweep block w-full bg-gradient-to-r from-transparent via-[#f2c230] to-transparent py-3 text-center font-display text-3xl font-bold tracking-[.25em] text-fin-ink">YOUR TURN</span>
        </div>
      )}
      {error && <div role="alert" className="gb-rise fixed inset-x-6 top-[calc(env(safe-area-inset-top)+3.5rem)] z-50 rounded-2xl bg-bad px-4 py-3 text-center text-sm font-semibold text-white shadow-lg">{error}</div>}

      <Prompt db={db} s={s} me={me} act={send} onCard={cardId => setSheet({ kind: 'card', cardId })} hidden={sheet !== null} />

      {/* one sheet that swaps content, so moving between panels doesn't close it */}
      <Sheet open={sheet !== null} onClose={close} label={sheet ? SHEET_LABEL[sheet.kind] : ''}>
        <Part when={sheet?.kind === 'unit'}>
          {sheet?.kind === 'unit' && (() => {
            const u = findAny(sheet.uid)
            if (!u) return null
            const mine = my.units.includes(u)
            const st = unitStats(db, u)
            return (
              <>
                <BigCard db={db} cardId={u.cardId}>
                  <p className="text-sm">
                    <b className="font-display text-[#ffd9a0]">AP {st.ap}</b> · <b className={`font-display ${u.damage ? 'text-bad' : 'text-[#bfe6ff]'}`}>HP {st.hp - u.damage}</b>
                    <span className="text-muted"> {u.damage > 0 && `(${u.damage} damage) `}· {u.rested ? 'Rested' : 'Active'}{isLinked(db, u) ? ' · Link' : ''}</span>
                  </p>
                  {u.pilotId && (
                    <div className="flex gap-3 border-t border-white/10 pt-3">
                      <button className="relative aspect-[63/88] w-14 shrink-0 rounded-[5px]" onClick={() => setSheet({ kind: 'card', cardId: u.pilotId! })} aria-label="See pilot"><Art card={db.get(u.pilotId)} cardId={u.pilotId} /></button>
                      <div className="min-w-0"><b className="text-sm">{name(u.pilotId)}</b> <span className="text-xs text-muted">AP+{db.get(u.pilotId)?.ap ?? 0} HP+{db.get(u.pilotId)?.hp ?? 0}</span>
                        <p className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-[#d7dcec]">{db.get(u.pilotId)?.effect}</p></div>
                    </div>
                  )}
                </BigCard>
                {mine && free && [u.cardId, u.pilotId].some(id => id && hasTrigger(db.get(id), 'Activate･Main')) && <button className="btn-ghost h-11" onClick={() => send({ type: 'activate', player: me, uid: u.uid })}>Activate ability</button>}
                {inAction && mine && [u.cardId, u.pilotId].some(id => id && hasTrigger(db.get(id), 'Activate･Action')) && (
                  <button className="btn-primary h-11" onClick={() => send({ type: 'activate', player: me, uid: u.uid })}>Activate ability</button>
                )}
                {resolving && <ManualTools open={resolving} onOp={(op, n) => send({ type: 'manual', player: me, op, uid: u.uid, amount: n })} />}
              </>
            )
          })()}
        </Part>

        <Part when={sheet?.kind === 'hand'}>
          {sheet?.kind === 'hand' && (() => {
            const id = my.hand[sheet.index]
            if (!id) return null
            const c = db.get(id)
            const ok = canPlay(db, my, id)
            const why = inAction ? '' : !free ? 'Play cards during your turn.' : level(my) < (c?.level ?? 0) ? `Needs Lv ${c?.level}. You're Lv ${level(my)}.` : !ok ? `Needs ${c?.cost} ready resources. You have ${readyResources(my)}.` : ''
            const buttons: ReactNode[] = []
            if (free && ok && c?.type === 'unit') buttons.push(<button key="d" className="btn-primary h-12 text-base" onClick={() => my.units.length >= MAX_UNITS ? setSheet({ kind: 'replace', index: sheet.index }) : send({ type: 'deploy', player: me, handIndex: sheet.index })}>Deploy</button>)
            if (free && ok && canPairAsPilot(c) && my.units.some(u => !u.pilotId)) buttons.push(<button key="p" className={c?.type === 'pilot' ? 'btn-primary h-12 text-base' : 'btn-ghost h-12'} onClick={() => setSheet({ kind: 'pair', index: sheet.index })}>Pair with a unit</button>)
            if (free && ok && c?.type === 'command' && hasTrigger(c, 'Main')) buttons.push(<button key="c" className="btn-primary h-12 text-base" onClick={() => send({ type: 'command', player: me, handIndex: sheet.index })}>Play</button>)
            if (inAction && ok && c?.type === 'command' && hasTrigger(c, 'Action')) buttons.push(<button key="a" className="btn-primary h-12 text-base" onClick={() => send({ type: 'command', player: me, handIndex: sheet.index })}>Play now</button>)
            if (free && ok && c?.type === 'base') buttons.push(<button key="b" className="btn-primary h-12 text-base" onClick={() => send({ type: 'base', player: me, handIndex: sheet.index })}>Play Base</button>)
            return (
              <>
                <BigCard db={db} cardId={id} />
                {why && <p className="text-center text-sm text-muted">{why}</p>}
                {buttons.length > 0 && <div className="grid gap-2">{buttons}</div>}
              </>
            )
          })()}
        </Part>

        <Part when={sheet?.kind === 'card'}>{sheet?.kind === 'card' && <BigCard db={db} cardId={sheet.cardId} />}</Part>

        <Part when={sheet?.kind === 'pair'}>
          {sheet?.kind === 'pair' && (
            <>
              <b className="font-display text-lg">Pair {name(my.hand[sheet.index])} with</b>
              <div className="grid grid-cols-4 gap-2.5">
                {my.units.filter(u => !u.pilotId).map(u => {
                  const link = db.get(u.cardId)?.link
                  return (
                    <button key={u.uid} onClick={() => send({ type: 'pair', player: me, handIndex: sheet.index, unitUid: u.uid })} className="flex flex-col gap-1 text-left text-[11px]">
                      <span className="relative block aspect-[63/88] w-full rounded-[6px]"><Art card={db.get(u.cardId)} cardId={u.cardId} /></span>
                      <span className="line-clamp-2">{name(u.cardId)}</span>
                      {link && <span className="text-[10px] text-fin">Link {link}</span>}
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </Part>

        <Part when={sheet?.kind === 'replace'}>
          {sheet?.kind === 'replace' && (
            <>
              <b className="text-[16px]">Board full. Which unit makes room for {name(my.hand[sheet.index])}?</b>
              <p className="text-xs leading-relaxed text-muted">It goes to the trash with its pilot. That isn't "destroyed", so 【Destroyed】 effects don't trigger.</p>
              <div className="grid grid-cols-3 gap-2.5">
                {my.units.map(u => (
                  <button key={u.uid} onClick={() => send({ type: 'deploy', player: me, handIndex: sheet.index, replaceUid: u.uid })} className="flex flex-col gap-1 text-left text-xs">
                    <span className="relative block aspect-[63/88] w-full rounded-[6px]"><Art card={db.get(u.cardId)} cardId={u.cardId} /></span>
                    {name(u.cardId)}
                  </button>
                ))}
              </div>
            </>
          )}
        </Part>

        <Part when={sheet?.kind === 'support'}>
          {sheet?.kind === 'support' && (
            <>
              <b className="font-display text-lg">Give AP+{unitKeywords(db, my.units.find(u => u.uid === sheet.uid) ?? my.units[0]).support} to</b>
              <div className="grid grid-cols-4 gap-2.5">
                {my.units.filter(u => u.uid !== sheet.uid).map(u => (
                  <button key={u.uid} onClick={() => send({ type: 'support', player: me, uid: sheet.uid, targetUid: u.uid })} className="flex flex-col gap-1 text-left text-[11px]">
                    <span className="relative block aspect-[63/88] w-full rounded-[6px]"><Art card={db.get(u.cardId)} cardId={u.cardId} /></span>{name(u.cardId)}
                  </button>
                ))}
              </div>
            </>
          )}
        </Part>

        <Part when={sheet?.kind === 'log'}>
          <b className="font-display text-lg">Game log</b>
          <LogList s={s} />
        </Part>

        <Part when={sheet?.kind === 'menu'}>
          <b className="font-display text-lg">Menu</b>
          <button className="btn-ghost h-12" onClick={() => { close(); onLeave() }}>Leave game</button>
          {s.phase !== 'over' && <button className="btn-danger h-12" onClick={() => { if (confirm('Concede this game?')) send({ type: 'concede', player: me }) }}>Concede</button>}
        </Part>
      </Sheet>
    </div>
  )
}

function LogList({ s }: { s: GameState }) {
  const end = useRef<HTMLLIElement>(null)
  useEffect(() => { end.current?.scrollIntoView() }, [])
  return (
    <ol className="flex flex-col gap-1 text-sm">
      {s.log.map((l, i) => <li key={i} ref={i === s.log.length - 1 ? end : undefined} className={l.text.startsWith('Turn ') ? 'mt-2 font-semibold' : 'text-[#c9d0e4]'}>{l.text}</li>)}
    </ol>
  )
}

function ManualTools({ onOp, open }: { onOp: (op: ManualOp, n: number) => void; open: boolean }) {
  const [n, setN] = useState(1)
  const ops: [ManualOp, string][] = [['damage', `Deal ${n}`], ['recover', `Heal ${n}`], ['apUp', `AP +${n}`], ['apDown', `AP −${n}`], ['rest', 'Rest'], ['setActive', 'Set active'], ['toHand', 'To hand'], ['destroy', 'Destroy']]
  return (
    <details open={open} className="rounded-2xl border border-white/10 p-3">
      <summary className="cursor-pointer text-sm font-semibold">Apply a card effect</summary>
      <div className="mt-3 flex items-center gap-2 text-sm text-muted">Amount
        <button className="btn-ghost h-9 w-9" onClick={() => setN(v => Math.max(1, v - 1))} aria-label="Less">−</button>
        <b className="w-6 text-center font-display text-ink">{n}</b>
        <button className="btn-ghost h-9 w-9" onClick={() => setN(v => v + 1)} aria-label="More">+</button>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1.5">{ops.map(([op, l]) => <button key={op} className="btn-ghost h-10 px-1 text-xs" onClick={() => onOp(op, n)}>{l}</button>)}</div>
      <p className="mt-2 text-[11px] text-muted">Shows in the log for both players.</p>
    </details>
  )
}

// decisions on the other player's turn: block, Burst
function Prompt({ db, s, me, act, onCard, hidden }: { db: CardDb; s: GameState; me: PlayerId; act: (a: Action) => void; onCard: (id: string) => void; hidden: boolean }) {
  const p = s.pending
  if (!p || !('player' in p) || p.player !== me || hidden) return null
  const name = (id: string) => db.get(id)?.name ?? id
  const wrap = (children: ReactNode, tone: string, label: string) => (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-5">
      <section role="alertdialog" aria-label={label} className={`gb-rise flex w-full max-w-sm flex-col gap-4 rounded-3xl border bg-[#121830] p-5 shadow-2xl ${tone}`}>{children}</section>
    </div>
  )

  if (p.kind === 'block') {
    const att = s.players[other(me)].units.find(u => u.uid === p.battle.attacker)
    if (!att) return null
    const st = unitStats(db, att)
    const mine = s.players[me]
    const blockers = mine.units.filter(u => !u.rested && unitKeywords(db, u).blocker && !(p.battle.target.kind === 'unit' && p.battle.target.uid === u.uid))
    const tgt = p.battle.target
    const what = tgt.kind === 'player'
      ? attackPreview(db, s, att, other(me), tgt).replace(/^Their/, 'Your').replace(/their/g, 'your').replace('They may', 'You may').replace('They have no shields left: this wins the game.', 'You have no shields left: you lose if it hits.')
      : `It's attacking ${name(mine.units.find(u => u.uid === tgt.uid)?.cardId ?? '')}.`
    return wrap(
      <>
        <div className="flex items-center gap-3">
          <button className="relative aspect-[63/88] w-16 shrink-0 rounded-[6px] shadow-[0_0_0_2px_#ef6a5a]" onClick={() => onCard(att.cardId)} aria-label="See attacker"><Art card={db.get(att.cardId)} cardId={att.cardId} /></button>
          <div><b className="font-display text-lg leading-tight">{name(att.cardId)} attacks</b><p className="mt-1 text-[13px] leading-snug text-[#c9d0e4]">AP {st.ap}. {what}</p></div>
        </div>
        {blockers.map(b => {
          const bs = unitStats(db, b)
          const dies = st.ap >= bs.hp - b.damage
          return (
            <button key={b.uid} onClick={() => act({ type: 'block', player: me, uid: b.uid })} className="flex items-center gap-3 rounded-2xl bg-white/5 p-2.5 text-left">
              <span className="relative aspect-[63/88] w-10 shrink-0 rounded-[4px]"><Art card={db.get(b.cardId)} cardId={b.cardId} /></span>
              <span className="text-sm"><b>Block with {name(b.cardId)}</b>
                <span className="block text-xs text-[#c9d0e4]">{dies ? `${name(b.cardId)} is destroyed.` : `${name(b.cardId)} survives.`} Attacker takes {bs.ap}.</span></span>
            </button>
          )
        })}
        <button className="btn-ghost h-12" onClick={() => act({ type: 'block', player: me, uid: null })}>Don't block</button>
      </>, 'border-bad/50', 'Block?')
  }
  if (p.kind === 'burst') {
    const id = p.cards[0]
    return wrap(
      <>
        <span className="text-center text-xs font-semibold tracking-[.2em] text-fin">SHIELD DESTROYED</span>
        <button className="gb-flip relative mx-auto block aspect-[63/88] w-40 rounded-[10px] shadow-[0_0_0_2px_#f2c230,0_0_40px_#f2c23055]" onClick={() => onCard(id)} aria-label="See card"><Art card={db.get(id)} cardId={id} /></button>
        <p className="text-center text-sm leading-relaxed">{(db.get(id)?.effect ?? '').split('\n').find(l => l.includes('【Burst】'))}</p>
        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <button className="btn-ghost h-12" onClick={() => act({ type: 'burst', player: me, use: false })}>Skip</button>
          <button className="btn-primary h-12 text-base" onClick={() => act({ type: 'burst', player: me, use: true })}>Use Burst</button>
        </div>
        {p.cards.length > 1 && <p className="-mt-2 text-center text-xs text-muted">{p.cards.length - 1} more after this</p>}
      </>, 'border-fin/40', 'Burst')
  }
  return null
}
