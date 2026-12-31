// The battle table, driven by the rules engine: it shows the engine's view for one player and offers only the moves
// the engine lists. Every card's questions (targets, yes/no, pick cards, order, numbers, modes) come from engine asks.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useBottomSheet } from '../hooks/useBottomSheet'
import type { Card } from '../lib/types'
import { Art, Back } from './Faces'
import type { Action, CardV, Obj, Opt, PlayerV, View, Why } from './eng/types'
import './battle.css'

export type CardDb = Map<string, Card>
interface Props {
  db: CardDb
  view: View
  actions: Action[] // this player's legal moves
  me: number
  send: (a: Action) => void
  log: string[]
  error: string
  clearError: () => void
  undo?: { label: string; enabled: boolean; run: () => void }
  oppLabel: string
  oppStatus?: ReactNode
  timer?: string
  extra?: ReactNode
  thinking?: boolean
  onLeave: () => void
}

const FRAME: Record<string, string> = { blue: '#4c7df0', green: '#3fae6a', red: '#e0503f', white: '#d9d3c2', purple: '#9a6be0' }
const KW: Record<string, string> = { Blocker: 'Blocker', HighManeuver: 'High-Maneuver', FirstStrike: 'First Strike', Suppression: 'Suppression', Repair: 'Repair', Breach: 'Breach', Support: 'Support' }
const kwLabel = ([k, n]: [string, number]) => `${KW[k] ?? k}${['Repair', 'Breach', 'Support'].includes(k) ? ` ${n}` : ''}`

const isObj = (a: Action['act'], key: string): a is Record<string, unknown> & Action['act'] => typeof a === 'object' && key in (a as object)
const pickOf = (a: Action): Opt | null => (isObj(a.act, 'Pick') ? (a.act as { Pick: Opt }).Pick : null)
const cardOpt = (o: Opt | null): Obj | null => (o && typeof o === 'object' && 'Card' in o ? o.Card : null)

const TITLE: Partial<Record<Why, string>> = {
  Block: 'Block this attack?', Burst: 'Burst! Use its effect?', Target: 'Choose', May: 'Use this effect?', Look: 'Pick from these cards',
  OrderCards: 'Put these cards in order', OnTop: 'Which card goes on top?', ExForCost: 'Use EX Resources to pay?', Number: 'Choose a number',
  Mode: 'Choose an effect', Replace: 'Use this effect instead?', Discard: 'Discard', Development: 'Use Development?', MakeRoom: 'Your board is full: pick a unit to trash',
  OrderEffects: 'Which effect goes first?', GoFirst: 'Who goes first?', Redraw: 'Redraw your hand?', Direction: 'Choose a direction',
}

function optLabel(o: Opt, name: string | null, db: CardDb, me: number): string {
  if (o === 'Yes') return 'Yes'
  if (o === 'No') return 'No'
  if ('Num' in o) return String(o.Num)
  if ('Player' in o) return o.Player === me ? 'You' : 'Opponent'
  if ('Mode' in o) return `Option ${o.Mode + 1}`
  if ('Effect' in o) return name ? db.get(name)?.name ?? name : `Effect ${o.Effect + 1}`
  if ('Hidden' in o) return 'Face-down card'
  return name ? db.get(name)?.name ?? name : 'Card'
}

function Face({ db, c, className = '' }: { db: CardDb; c: { number: string }; className?: string }) {
  const card = db.get(c.number)
  return <span className={`relative block aspect-[63/88] rounded-[6px] ${className}`} style={{ boxShadow: `0 0 0 1.5px ${FRAME[card?.colour ?? 'white']}, 0 4px 10px #0008` }}><Art card={card} cardId={c.number} /></span>
}

function UnitTile({ db, u, state, onTap, attacking }: { db: CardDb; u: CardV; state?: 'ready' | 'target' | 'selected' | 'dim'; onTap: () => void; attacking: boolean }) {
  const card = db.get(u.number)
  const left = u.hp - u.damage
  const ring = state === 'ready' ? 'gb-ready' : state === 'target' ? 'gb-target' : state === 'selected' ? 'ring-[3px] ring-fin' : ''
  const blocker = u.keywords.some(k => k[0] === 'Blocker')
  return (
    <button type="button" onClick={onTap} data-uid={u.obj}
      aria-label={`${card?.name ?? u.number}, AP ${u.ap}, HP ${left}${u.rested ? ', rested' : ''}${u.pilot ? `, pilot ${db.get(u.pilot.number)?.name}` : ''}`}
      className={`relative block aspect-[63/88] w-full transition-transform duration-200 ${u.rested ? 'rotate-[10deg] scale-[.88] brightness-75' : ''} ${state === 'selected' ? '-translate-y-2' : ''} ${state === 'dim' ? 'opacity-40' : ''}`}>
      <span className="gb-pop block h-full w-full">
        <span key={u.damage} className={`relative block h-full w-full rounded-[6px] ${u.damage ? 'gb-shake' : ''} ${attacking ? 'gb-lunge' : ''} ${ring}`}
          style={{ boxShadow: ring ? undefined : `0 0 0 1.5px ${FRAME[card?.colour ?? 'white']}, 0 4px 10px #0008` }}>
          <Art card={card} cardId={u.number} />
          {u.pilot && <span className="absolute -right-1 -top-1 h-4 w-4 overflow-hidden rounded-full border border-white/70 shadow" aria-hidden><Art card={db.get(u.pilot.number)} cardId={u.pilot.number} /></span>}
          {blocker && <span className="absolute -left-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-fin text-fin-ink shadow" aria-hidden>
            <svg viewBox="0 0 24 24" className="h-2.5 w-2.5" fill="currentColor"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" /></svg></span>}
          {u.linked && <span className="absolute left-0.5 top-[38%] rounded-[3px] bg-fin px-1 text-[7px] font-bold text-fin-ink" aria-hidden>LINK</span>}
          <span className="absolute inset-x-0 bottom-0 flex justify-between px-0.5 pb-0.5 font-display text-[13px] font-bold leading-none">
            <span className={`rounded-[3px] bg-[#0b0f1d]/90 px-1 py-0.5 ${u.ap > (card?.ap ?? 0) + (u.pilot?.ap ?? 0) ? 'text-ok' : 'text-[#ffd9a0]'}`}>{u.ap}</span>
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
      {Array.from({ length: Math.max(0, 6 - count) }, (_, i) => <span key={i} className="aspect-[63/88] rounded-[6px] border border-white/[.07] bg-white/[.02]" aria-hidden />)}
    </div>
  )
}

function Defences({ db, shields, base, side, target, onTarget, onBase, baseState }: {
  db: CardDb; shields: number; base?: CardV; side: number; target: boolean; onTarget?: () => void; onBase?: () => void; baseState?: 'target' | 'ready'
}) {
  const bhp = base ? base.hp - base.damage : 0
  const ex = base?.number.startsWith('EXB')
  const inner = (
    <>
      <span key={shields} className="relative block h-12 w-[54px]" aria-label={`${shields} shields`}>
        {Array.from({ length: Math.min(shields, 6) }, (_, i) => <span key={i} className="absolute top-0" style={{ left: i * 4 }}><Back className="w-[30px]" /></span>)}
        {shields === 0 && <span className="absolute left-0 top-0 aspect-[63/88] w-[30px] rounded-[5px] border border-dashed border-bad/60" />}
        <span className={`absolute -bottom-1 right-0 rounded-full px-1.5 font-display text-xs font-bold leading-5 ${shields ? 'bg-[#0b0f1d] text-ink' : 'bg-bad text-white'}`}>{shields}</span>
      </span>
      <span role={onBase ? 'button' : undefined} onClick={onBase ? e => { e.stopPropagation(); onBase() } : undefined} data-uid={base?.obj}
        className={`relative block h-12 w-[50px] ${baseState === 'target' ? 'gb-target rounded-md' : baseState === 'ready' ? 'gb-ready rounded-md' : ''}`} aria-label={base ? `Base, ${bhp} HP` : 'No base'}>
        {base ? (
          <span className={`absolute left-0 top-1 block h-[30px] w-[44px] overflow-hidden rounded-[5px] border border-white/20 ${base.rested ? 'brightness-75' : ''}`} style={{ background: 'linear-gradient(135deg,#2b3566,#495a9e)' }}>
            {!ex ? <Art card={db.get(base.number)} cardId={base.number} />
              : <span className="absolute inset-0 grid place-items-center font-display text-[9px] font-bold tracking-wider text-white/80">EX BASE</span>}
          </span>
        ) : <span className="absolute left-0 top-1 h-[30px] w-[44px] rounded-[5px] border border-dashed border-white/15" />}
        {base && <span className="absolute bottom-0 right-0 rounded-full bg-[#0b0f1d] px-1.5 font-display text-xs font-bold leading-5 text-[#bfe6ff]">{bhp}</span>}
      </span>
    </>
  )
  const cls = `relative flex items-center gap-1 rounded-xl px-1.5 py-1 ${target ? 'gb-target bg-bad/10' : ''}`
  return target && onTarget
    ? <button type="button" onClick={onTarget} className={cls} aria-label="Attack the player" data-fx={`def-${side}`}>{inner}</button>
    : <div className={cls} data-fx={`def-${side}`}>{inner}</div>
}

function Gems({ p }: { p: PlayerV }) {
  const ready = p.resources.filter(r => !r.rested).length
  return (
    <div className="flex items-center gap-1.5" aria-label={`Level ${p.level}, ${ready} resources ready`}>
      <span className="font-display text-lg font-bold leading-none text-fin">{p.level}</span>
      <span className="flex flex-wrap gap-[4px]" style={{ maxWidth: 90 }}>
        {p.resources.map(r => <span key={r.obj} className={`h-2.5 w-2.5 rotate-45 rounded-[2px] ${!r.rested ? 'bg-fin shadow-[0_0_6px_#f2c230]' : 'bg-fin/20'} ${r.number.startsWith('EXR') ? 'outline outline-1 outline-white/80' : ''}`} />)}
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

export function BigCard({ db, number, children }: { db: CardDb; number: string; children?: ReactNode }) {
  const c = db.get(number)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-3">
        <span className="relative block aspect-[63/88] w-36 shrink-0 rounded-[10px]" style={{ boxShadow: `0 0 0 2px ${FRAME[c?.colour ?? 'white']}, 0 12px 30px #000a` }}>
          <Art card={c} cardId={number} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <b className="font-display text-lg leading-tight">{c?.name ?? number}</b>
          <span className="text-[11px] text-muted">{c ? c.type[0].toUpperCase() + c.type.slice(1) : ''} · {number}</span>
          <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
            {c?.level != null && <span className="rounded-md bg-white/5 px-2 py-1">Lv <b className="font-display">{c.level}</b></span>}
            {c?.cost != null && <span className="rounded-md bg-white/5 px-2 py-1">Cost <b className="font-display">{c.cost}</b></span>}
            {c?.ap != null && <span className="rounded-md bg-white/5 px-2 py-1 text-[#ffd9a0]">AP <b className="font-display">{c.ap}</b></span>}
            {c?.hp != null && <span className="rounded-md bg-white/5 px-2 py-1 text-[#bfe6ff]">HP <b className="font-display">{c.hp}</b></span>}
          </div>
          {c?.link && <span className="text-xs text-fin">Link {c.link}</span>}
        </div>
      </div>
      {c?.effect && <p className="whitespace-pre-line text-sm leading-relaxed text-[#d7dcec]">{c.effect}</p>}
      {children}
    </div>
  )
}

// the lines of a card that start an ability you use yourself, in printed order (for the "Use" buttons)
function abilityLines(db: CardDb, u: CardV): string[] {
  const lines = [u, u.pilot].flatMap(x => (x ? (db.get(x.number)?.effect ?? '').split('\n') : []))
    .filter(l => /^(?:【[^】]+】)*【Activate･(Main|Action)】/.test(l))
  const support = u.keywords.find(k => k[0] === 'Support')
  if (support && !lines.some(l => l.includes('<Support'))) lines.push(`<Support ${support[1]}> Rest this Unit: 1 other friendly Unit gets AP+${support[1]} this turn.`)
  return lines
}

// ---------- effects layer: beams, damage numbers, explosions, shield shards ----------
type R = { x: number; y: number; w: number; h: number }
type Fx = { id: number; kind: 'beam'; from: R; to: R; mine: boolean } | { id: number; kind: 'num'; at: R; text: string; good: boolean } | { id: number; kind: 'boom'; at: R } | { id: number; kind: 'shatter'; at: R }
let fxId = 1
const mid = (r: R) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
function FxLayer({ view, root, me }: { view: View; root: RefObject<HTMLElement | null>; me: number }) {
  const [fx, setFx] = useState<Fx[]>([])
  const rects = useRef(new Map<number, R>())
  const prev = useRef<View | null>(null)
  useLayoutEffect(() => {
    const rect = (sel: string): R | null => { const el = root.current?.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } }
    const p = prev.current, add: Fx[] = []
    if (p) {
      for (let i = 0; i < 2; i++) {
        const before = p.players[i].battle, now = view.players[i].battle
        for (const u of before) {
          const cur = now.find(x => x.obj === u.obj), at = rects.current.get(u.obj)
          if (!cur) { if (at) add.push({ id: fxId++, kind: 'boom', at }); continue }
          const r = rect(`[data-uid="${u.obj}"]`) ?? at
          if (r && cur.damage > u.damage) add.push({ id: fxId++, kind: 'num', at: r, text: `−${cur.damage - u.damage}`, good: false })
          if (r && cur.damage < u.damage) add.push({ id: fxId++, kind: 'num', at: r, text: `+${u.damage - cur.damage}`, good: true })
        }
        const side = view.players[i].side, a0 = p.areas[side], a1 = view.areas[side]
        const def = rect(`[data-fx="def-${side}"]`)
        if (def && a0 && a1 && (a1.shields < a0.shields || (a0.base.length && !a1.base.length))) add.push({ id: fxId++, kind: 'shatter', at: def })
        const b0 = a0?.base[0], b1 = a1?.base[0]
        if (def && b0 && b1 && b0.obj === b1.obj && b1.damage > b0.damage) add.push({ id: fxId++, kind: 'num', at: def, text: `−${b1.damage - b0.damage}`, good: false })
      }
      for (const [atk, t] of view.battles) {
        if (p.battles.some(b => b[0] === atk)) continue
        const from = rect(`[data-uid="${atk}"]`)
        const to = 'Unit' in t ? rect(`[data-uid="${t.Unit}"]`) : rect(`[data-fx="def-${t.Side}"]`)
        const mine = view.players[me].battle.some(u => u.obj === atk)
        if (from && to) add.push({ id: fxId++, kind: 'beam', from, to, mine })
      }
    }
    prev.current = view
    const m = new Map<number, R>()
    root.current?.querySelectorAll<HTMLElement>('[data-uid]').forEach(el => { const b = el.getBoundingClientRect(); m.set(Number(el.dataset.uid), { x: b.left, y: b.top, w: b.width, h: b.height }) })
    rects.current = m
    if (add.length) {
      setFx(f => [...f, ...add].slice(-40))
      const ids = new Set(add.map(x => x.id))
      setTimeout(() => setFx(f => f.filter(x => !ids.has(x.id))), 1300)
    }
  }, [view, me, root])
  return <div className="pointer-events-none fixed inset-0 z-[45] overflow-hidden" aria-hidden>{fx.map(f => <OneFx key={f.id} f={f} />)}</div>
}
function OneFx({ f }: { f: Fx }) {
  if (f.kind === 'beam') {
    const a = mid(f.from), b = mid(f.to), len = Math.hypot(b.x - a.x, b.y - a.y), col = f.mine ? '#f2c230' : '#c9a6ff'
    return (<>
      <svg className="absolute inset-0 h-full w-full">
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={col} strokeWidth="10" strokeLinecap="round" opacity=".25" className="gb-beam-line" style={{ strokeDasharray: len, ['--len' as string]: len }} />
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#fff" strokeWidth="3" strokeLinecap="round" className="gb-beam-line" style={{ strokeDasharray: len, ['--len' as string]: len }} />
      </svg>
      <span className="gb-impact absolute block h-16 w-16 rounded-full border-4" style={{ left: b.x, top: b.y, borderColor: col, boxShadow: `0 0 24px ${col}` }} />
    </>)
  }
  const c = mid(f.at)
  if (f.kind === 'num') return <span className={`gb-float absolute font-display text-2xl font-bold ${f.good ? 'text-ok' : 'text-[#ff6b5a]'}`} style={{ left: c.x, top: f.at.y + 4, textShadow: '0 2px 0 #000, 0 0 12px #000' }}>{f.text}</span>
  if (f.kind === 'boom') return (<>
    <span className="gb-flash absolute block rounded-full" style={{ left: c.x, top: c.y, width: f.at.w * 1.6, height: f.at.w * 1.6, background: 'radial-gradient(circle,#fff 0,#ffd27a 30%,#ff6b3a 55%,transparent 70%)' }} />
    {Array.from({ length: 14 }, (_, i) => { const g = (i / 14) * Math.PI * 2, d = 34 + (i % 4) * 14
      return <span key={i} className="gb-spark absolute block h-1.5 w-1.5 rounded-full" style={{ left: c.x, top: c.y, background: i % 2 ? '#ffd27a' : '#ff7a4a', ['--dx' as string]: `${Math.cos(g) * d}px`, ['--dy' as string]: `${Math.sin(g) * d}px` }} /> })}
  </>)
  return <>{Array.from({ length: 10 }, (_, i) => { const g = (i / 10) * Math.PI * 2, d = 30 + (i % 3) * 18
    return <span key={i} className="gb-shard absolute block h-3 w-2" style={{ left: c.x, top: c.y, background: 'linear-gradient(135deg,#9fb2ff,#3b4780)', clipPath: 'polygon(50% 0,100% 100%,0 70%)', ['--dx' as string]: `${Math.cos(g) * d}px`, ['--dy' as string]: `${Math.sin(g) * d}px`, ['--rot' as string]: `${(i % 2 ? 1 : -1) * (120 + i * 20)}deg` }} /> })}</>
}

type SheetState = { kind: 'hand'; obj: Obj; number: string } | { kind: 'unit'; u: CardV; mine: boolean } | { kind: 'card'; number: string } | { kind: 'log' } | { kind: 'menu' } | { kind: 'trash'; who: number } | null

// ---------- the board ----------
export function BoardE({ db, view, actions, me, send, log, error, clearError, undo, oppLabel, oppStatus, timer, extra, thinking, onLeave }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [sheet, setSheet] = useState<SheetState>(null)
  const [selected, setSelected] = useState<Obj | null>(null) // my unit picked to attack/use
  const [aiming, setAiming] = useState(false)
  const [pairing, setPairing] = useState<Obj | null>(null) // a hand card waiting for a unit
  const close = () => setSheet(null)
  const my = view.players[me], opp = view.players[1 - me]
  const myArea = view.areas.find(a => a.side === my.side), oppArea = view.areas.find(a => a.side === opp.side)
  const ask = view.ask
  const live = actions.filter(a => a.act !== 'Concede')
  const myAsk = ask && live.length > 0 ? ask : null
  const free = myAsk?.why === 'Main'
  const actionStep = myAsk?.why === 'Action'
  const picking = myAsk && !free && !actionStep ? myAsk : null
  const myTurn = view.active === my.side

  useEffect(() => { setSelected(null); setAiming(false); setPairing(null) }, [view.turn, ask?.why])
  useEffect(() => { if (!error) return; const t = setTimeout(clearError, 3500); return () => clearTimeout(t) }, [error, clearError])

  // index my moves
  const idx = useMemo(() => {
    const play = new Map<Obj, Action>(), pair = new Map<Obj, Map<Obj, Action>>(), playFor = new Map<Obj, Map<Obj, Action>>()
    const attack = new Map<Obj, { action: Action; target: 'player' | Obj }[]>(), activate = new Map<Obj, Action[]>()
    const picks = new Map<Obj, Action>(), otherPicks: { a: Action; o: Opt }[] = []
    let end: Action | undefined, pass: Action | undefined, done: Action | undefined
    for (const a of live) {
      const t = a.act
      if (t === 'EndMain') end = a
      else if (t === 'Pass') pass = a
      else if (t === 'Done') done = a
      else if (isObj(t, 'Play')) play.set((t as { Play: Obj }).Play, a)
      else if (isObj(t, 'Pair')) { const [c, u] = (t as { Pair: [Obj, Obj] }).Pair; if (!pair.has(c)) pair.set(c, new Map()); pair.get(c)!.set(u, a) }
      else if (isObj(t, 'PlayFor')) { const [c, u] = (t as { PlayFor: [Obj, Obj] }).PlayFor; if (!playFor.has(c)) playFor.set(c, new Map()); playFor.get(c)!.set(u, a) }
      else if (isObj(t, 'Activate')) { const [o] = (t as { Activate: [Obj, number] }).Activate; activate.set(o, [...(activate.get(o) ?? []), a]) }
      else if (isObj(t, 'Attack')) { const [o, tg] = (t as { Attack: [Obj, { Side: number } | { Unit: Obj }] }).Attack; attack.set(o, [...(attack.get(o) ?? []), { action: a, target: 'Side' in tg ? 'player' : tg.Unit }]) }
      else { const o = pickOf(a); if (o == null) continue; const c = cardOpt(o); if (c != null) picks.set(c, a); otherPicks.push({ a, o }) }
    }
    return { play, pair, playFor, attack, activate, picks, otherPicks, end, pass, done }
  }, [live])

  const onBoard = new Set([...my.battle, ...opp.battle, ...(myArea?.base ?? []), ...(oppArea?.base ?? [])].map(c => c.obj))
  const boardPickable = picking ? new Set([...idx.picks.keys()].filter(o => onBoard.has(o))) : new Set<Obj>()
  const attackTargets = selected != null && aiming ? idx.attack.get(selected) ?? [] : []
  const pairTargets = pairing != null ? new Set([...(idx.pair.get(pairing)?.keys() ?? []), ...(idx.playFor.get(pairing)?.keys() ?? [])]) : new Set<Obj>()
  const battling = new Set(view.battles.flatMap(([a, t]) => ['Unit' in t ? t.Unit : -1, a]))
  const attackerObjs = new Set(view.battles.map(b => b[0]))

  const unitState = (u: CardV, mine: boolean): 'ready' | 'target' | 'selected' | 'dim' | undefined => {
    if (picking) return boardPickable.has(u.obj) ? 'target' : picking.picked.some(o => cardOpt(o) === u.obj) ? 'selected' : undefined
    if (pairing != null) return pairTargets.has(u.obj) ? 'target' : 'dim'
    if (aiming) return mine ? (u.obj === selected ? 'selected' : 'dim') : attackTargets.some(t => t.target === u.obj) ? 'target' : 'dim'
    if (mine && selected === u.obj) return 'selected'
    if (battling.has(u.obj)) return 'target'
    if (mine && (free || actionStep) && (idx.attack.has(u.obj) || idx.activate.has(u.obj))) return 'ready'
    return undefined
  }
  const tapUnit = (u: CardV, mine: boolean) => {
    if (picking && boardPickable.has(u.obj)) return send(idx.picks.get(u.obj)!)
    if (pairing != null) {
      const a = idx.pair.get(pairing)?.get(u.obj) ?? idx.playFor.get(pairing)?.get(u.obj)
      if (a) { send(a); setPairing(null) }
      return
    }
    if (aiming) { const t = attackTargets.find(x => x.target === u.obj); if (t) { send(t.action); setAiming(false); setSelected(null) } return }
    if (mine && (idx.attack.has(u.obj) || idx.activate.has(u.obj))) { setSelected(selected === u.obj ? null : u.obj); return }
    setSheet({ kind: 'unit', u, mine })
  }
  const tapBase = (b: CardV | undefined, mine: boolean) => {
    if (!b) return
    if (picking && boardPickable.has(b.obj)) return send(idx.picks.get(b.obj)!)
    if (mine && idx.activate.has(b.obj)) return setSheet({ kind: 'unit', u: b, mine })
    if (!b.number.startsWith('EXB')) setSheet({ kind: 'card', number: b.number })
  }
  const attackPlayer = attackTargets.find(t => t.target === 'player')
  const name = (n: string) => db.get(n)?.name ?? n
  const sel = selected != null ? my.battle.find(u => u.obj === selected) : undefined

  const status = view.outcome ? 'Game over' : myAsk ? (free ? 'Your turn' : actionStep ? 'Respond?' : 'Your choice') : thinking ? `${oppLabel} is thinking…` : myTurn ? 'Waiting…' : `${oppLabel}'s turn`
  const lastLine = log.at(-1)

  // choice tray for any engine question
  const pickTray = picking && (() => {
    const eff = picking.effect?.card
    const offBoard = idx.otherPicks.filter(p => { const c = cardOpt(p.o); return c == null || !onBoard.has(c) })
    const names = new Map((picking.options ?? []).map(([o, n]) => [JSON.stringify(o), n]))
    const doneLabel = picking.why === 'Block' ? 'No block' : picking.why === 'Burst' || picking.why === 'May' ? 'Skip' : picking.picked.length ? 'Done' : picking.min === 0 ? 'Skip' : 'Done'
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-start gap-3">
          {eff && <button className="relative aspect-[63/88] w-10 shrink-0 rounded-[4px]" onClick={() => setSheet({ kind: 'card', number: eff })} aria-label="See card"><Art card={db.get(eff)} cardId={eff} /></button>}
          <p className="min-w-0 flex-1 text-sm leading-snug">
            <b>{TITLE[picking.why] ?? 'Choose'}{picking.max > 1 ? ` (${picking.picked.length}/${picking.max})` : ''}</b>
            {eff && <span className="line-clamp-2 block text-xs text-[#c9d0e4]">{name(eff)}</span>}
            {boardPickable.size > 0 && <span className="block text-xs text-fin">Tap a glowing card</span>}
          </p>
        </div>
        {offBoard.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {offBoard.map(({ a, o }) => {
              const n = names.get(JSON.stringify(o)) ?? null
              const c = cardOpt(o)
              return c != null && n
                ? <button key={JSON.stringify(o)} onClick={() => send(a)} className="flex w-16 shrink-0 flex-col items-center gap-1 text-[10px] leading-tight" aria-label={name(n)}><Face db={db} c={{ number: n }} className="w-16" /><span className="line-clamp-2 text-center">{name(n)}</span></button>
                : <button key={JSON.stringify(o)} onClick={() => send(a)} className={`h-10 shrink-0 rounded-lg px-4 text-sm font-semibold ${o === 'Yes' ? 'bg-fin text-fin-ink' : 'bg-white/10'}`}>{optLabel(o, n, db, me)}</button>
            })}
          </div>
        )}
        {idx.done && <button className="btn-ghost h-10" onClick={() => send(idx.done!)}>{doneLabel}</button>}
      </div>
    )
  })()

  const tray: ReactNode = (() => {
    if (pickTray) return pickTray
    if (pairing != null) return (
      <div className="flex items-center gap-2">
        <p className="flex-1 text-sm"><b>Pick a unit</b><span className="block text-xs text-muted">Tap a glowing unit</span></p>
        <button className="btn-ghost h-10 px-4" onClick={() => setPairing(null)}>Cancel</button>
      </div>
    )
    if (actionStep && !sel) return (
      <div className="flex items-center gap-3">
        <p className="flex-1 text-sm"><b>Before damage</b><span className="block text-xs text-muted">Play an 【Action】 card or ability, or continue</span></p>
        <button className="btn-primary h-10 px-5" onClick={() => idx.pass && send(idx.pass)}>Continue</button>
      </div>
    )
    if (!sel) return null
    if (aiming) return (
      <div className="flex items-center gap-2">
        <p className="flex-1 text-sm"><b>Pick a target</b><span className="block text-xs text-muted">{attackPlayer ? 'The player, or a glowing unit' : 'A glowing unit'}</span></p>
        <button className="btn-ghost h-10 px-4" onClick={() => setAiming(false)}>Back</button>
      </div>
    )
    const uses = idx.activate.get(sel.obj) ?? []
    const lines = abilityLines(db, sel)
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 leading-tight"><b className="block truncate text-sm">{name(sel.number)}</b>
            <span className="text-xs text-muted">AP {sel.ap} · HP {sel.hp - sel.damage}{sel.keywords.length ? ` · ${sel.keywords.map(kwLabel).join(', ')}` : ''}</span></div>
          <button className="btn-ghost h-10 px-3" onClick={() => setSheet({ kind: 'unit', u: sel, mine: true })}>Details</button>
          {idx.attack.has(sel.obj) && <button className="btn-primary h-10 px-5" onClick={() => setAiming(true)}>Attack</button>}
        </div>
        {uses.map((a, i) => (
          <button key={i} className="rounded-xl border border-fin/40 bg-fin/10 px-3 py-2 text-left text-xs leading-snug" onClick={() => { send(a); setSelected(null) }}>
            <b className="text-fin">Use</b> {(lines[(a.act as { Activate: [Obj, number] }).Activate[1]] ?? lines[i] ?? 'ability').replace(/^(?:【[^】]+】)+/, '')}
          </button>
        ))}
      </div>
    )
  })()

  const hand = my.hand.own
  return (
    <div ref={root} className="gb-table fixed inset-0 z-30 flex flex-col overflow-hidden text-ink landscape:flex-row">
      <FxLayer view={view} root={root} me={me} />
      <div className="gb-mat flex min-h-0 flex-1 flex-col landscape:min-w-0">
        <header className="flex items-center gap-2 px-2" style={{ paddingTop: 'calc(0.4rem + env(safe-area-inset-top))' }}>
          <button onClick={() => setSheet({ kind: 'menu' })} aria-label="Menu" className="grid h-9 w-9 place-items-center rounded-full bg-white/5 text-[#c9d0e4]">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
          </button>
          <div className="min-w-0 leading-tight"><b className="block truncate text-sm">{oppLabel}</b><span className="text-[11px] text-muted">{oppStatus ?? `Deck ${opp.deck}`}</span></div>
          <button className="ml-auto flex items-center" onClick={() => setSheet({ kind: 'trash', who: 1 - me })} aria-label={`${oppLabel} has ${opp.hand.count} cards; see their trash`}>
            {Array.from({ length: Math.min(opp.hand.count, 8) }, (_, i) => <Back key={i} className={`w-[18px] ${i ? '-ml-3' : ''}`} />)}
            <span className="ml-1.5 font-display text-xs font-bold text-[#c9d0e4]">{opp.hand.count}</span>
          </button>
        </header>

        <section aria-label="Opponent" className="gb-zone gb-zone-opp flex flex-col gap-1.5 pb-2.5 pt-1.5">
          <div className="flex items-center justify-between px-2">
            <Defences db={db} shields={oppArea?.shields ?? 0} base={oppArea?.base[0]} side={opp.side} target={!!attackPlayer}
              onTarget={() => { if (attackPlayer) { send(attackPlayer.action); setAiming(false); setSelected(null) } }}
              onBase={() => tapBase(oppArea?.base[0], false)} baseState={oppArea?.base[0] && boardPickable.has(oppArea.base[0].obj) ? 'target' : undefined} />
            <Gems p={opp} />
          </div>
          <Row count={opp.battle.length}>{opp.battle.map(u => <UnitTile key={u.obj} db={db} u={u} state={unitState(u, false)} onTap={() => tapUnit(u, false)} attacking={attackerObjs.has(u.obj)} />)}</Row>
        </section>

        <div className="max-h-12 min-h-1 flex-1" />
        <div className="relative flex h-9 shrink-0 items-center justify-center">
          <span className="gb-front" />
          <span className={`relative flex items-center gap-2 rounded-full border px-3.5 py-1 font-display text-[13px] font-bold tracking-wide ${myAsk && !view.outcome ? 'border-fin/60 bg-[#2a2006] text-fin' : 'border-white/15 bg-[#151a30] text-[#c9d0e4]'}`}>
            {status}{timer && <span className="font-normal tabular-nums text-white/70">{timer}</span>}
          </span>
        </div>
        {lastLine && !lastLine.startsWith('—') && <p key={log.length} className="gb-tick -mt-1 truncate px-6 text-center text-[11px] text-[#c9d0e4]">{lastLine}</p>}
        {view.limbo.length > 0 && <div className="mx-auto mt-1 flex gap-1">{view.limbo.map(c => <button key={c.obj} onClick={() => setSheet({ kind: 'card', number: c.number })} className="w-9"><Face db={db} c={c} className="gb-flip w-9" /></button>)}</div>}
        <div className="max-h-12 min-h-1 flex-1" />

        <section aria-label="You" className="gb-zone gb-zone-me flex flex-col gap-1.5 pb-1.5 pt-2.5">
          <Row count={my.battle.length}>{my.battle.map(u => <UnitTile key={u.obj} db={db} u={u} state={unitState(u, true)} onTap={() => tapUnit(u, true)} attacking={attackerObjs.has(u.obj)} />)}</Row>
          <div className="flex items-center justify-between px-2">
            <Defences db={db} shields={myArea?.shields ?? 0} base={myArea?.base[0]} side={my.side} target={false}
              onBase={() => tapBase(myArea?.base[0], true)}
              baseState={myArea?.base[0] && (boardPickable.has(myArea.base[0].obj) ? 'target' : idx.activate.has(myArea.base[0].obj) && free ? 'ready' : undefined)} />
            <div className="flex items-center gap-3 text-[11px] text-muted">
              <span>Deck <b className="font-display text-ink">{my.deck}</b></span>
              <button onClick={() => setSheet({ kind: 'trash', who: me })}>Trash <b className="font-display text-ink">{my.trash.length}</b></button>
              <Gems p={my} />
            </div>
          </div>
        </section>
        {extra && <div className="flex flex-col gap-1.5 px-3 pt-2">{extra}</div>}
        <div className="min-h-4 flex-1 landscape:min-h-1" />
      </div>

      <div className="relative flex flex-col landscape:w-[300px] landscape:justify-end">
        {tray && <div className="gb-rise absolute inset-x-2 bottom-full z-20 mb-1 rounded-2xl border border-white/10 bg-[#121830] p-3 shadow-[0_-8px_30px_#000a]">{tray}</div>}
        <section aria-label={`Your hand, ${hand.length} cards`} className="relative h-[126px] overflow-x-auto px-3 pt-3 landscape:h-[112px]">
          <div className="mx-auto flex w-max items-end pb-1">
            {hand.map(([obj, number], i) => {
              const c = db.get(number)
              const ok = idx.play.has(obj) || idx.pair.has(obj) || idx.playFor.has(obj)
              const pickable = picking && idx.picks.has(obj)
              const n = hand.length, mid = (n - 1) / 2, rot = (i - mid) * Math.min(6, 30 / n), lift = Math.abs(i - mid) * 3
              return (
                <button key={obj} type="button" onClick={() => (pickable ? send(idx.picks.get(obj)!) : setSheet({ kind: 'hand', obj, number }))}
                  aria-label={`${c?.name ?? number}${ok ? ', can play' : ''}`}
                  className={`relative w-[66px] shrink-0 transition-transform duration-200 ${i ? '-ml-4' : ''} active:-translate-y-3 landscape:w-[58px]`}
                  style={{ transform: `rotate(${rot}deg) translateY(${lift}px)`, zIndex: i }}>
                  <span className={`relative block aspect-[63/88] rounded-[7px] ${ok || pickable ? 'gb-ready' : ''}`} style={{ boxShadow: ok || pickable ? undefined : '0 4px 12px #000a' }}>
                    <Art card={c} cardId={number} />
                    {c?.cost != null && <span className="absolute -left-1 -top-1 grid h-5 w-5 place-items-center rounded-full border border-white/40 bg-[#0b0f1d] font-display text-[11px] font-bold">{c.cost}</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
        <div className="flex items-center gap-2 px-3 pt-1" style={{ paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom))' }}>
          <button className="grid h-11 w-11 place-items-center rounded-full bg-white/5" onClick={() => setSheet({ kind: 'log' })} aria-label="Game log">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h10" /></svg></button>
          {undo && <button className="flex h-11 items-center gap-1.5 rounded-full bg-white/5 px-4 text-sm disabled:opacity-40" disabled={!undo.enabled} onClick={undo.run}>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>{undo.label}</button>}
          <button className="btn-primary ml-auto h-12 px-7 text-base disabled:opacity-40" disabled={!idx.end} onClick={() => idx.end && send(idx.end)}>End turn</button>
        </div>
      </div>

      {error && <div role="alert" className="gb-rise fixed inset-x-4 top-[calc(3.5rem+env(safe-area-inset-top))] z-50 rounded-xl bg-bad px-4 py-3 text-sm font-semibold text-white shadow-xl" onClick={clearError}>{error}</div>}

      <Sheet open={!!sheet} onClose={close} label="Details">
        {sheet?.kind === 'hand' && (() => {
          const play = idx.play.get(sheet.obj), pairs = idx.pair.get(sheet.obj), fors = idx.playFor.get(sheet.obj)
          const c = db.get(sheet.number)
          const verb = c?.type === 'command' ? 'Play' : c?.type === 'base' ? 'Deploy Base' : c?.type === 'pilot' ? 'Play' : 'Deploy'
          return (<>
            <BigCard db={db} number={sheet.number} />
            {play && <button className="btn-primary h-12" onClick={() => { send(play); close() }}>{verb}</button>}
            {pairs && <button className="btn-primary h-12" onClick={() => { setPairing(sheet.obj); close() }}>{c?.type === 'pilot' ? 'Pair with a unit' : 'Play as Pilot'}</button>}
            {fors && <button className="btn-ghost h-11" onClick={() => { setPairing(sheet.obj); close() }}>Deploy by destroying a unit</button>}
            {!play && !pairs && !fors && <p className="text-center text-xs text-muted">{free || actionStep ? "You can't play this right now (Lv, cost or timing)." : 'Wait for your turn.'}</p>}
          </>)
        })()}
        {sheet?.kind === 'unit' && (
          <BigCard db={db} number={sheet.u.number}>
            <p className="text-sm"><b className="font-display text-[#ffd9a0]">AP {sheet.u.ap}</b> · <b className={`font-display ${sheet.u.damage ? 'text-bad' : 'text-[#bfe6ff]'}`}>HP {sheet.u.hp - sheet.u.damage}</b>
              <span className="text-muted"> · {sheet.u.rested ? 'Rested' : 'Active'}{sheet.u.linked ? ' · Link' : ''}</span></p>
            {sheet.u.keywords.length > 0 && <p className="text-xs text-fin">{sheet.u.keywords.map(kwLabel).join(' · ')}</p>}
            {sheet.u.given.length > 0 && <p className="text-xs text-ok">Boosted this turn</p>}
            {sheet.u.pilot && (
              <div className="flex gap-3 border-t border-white/10 pt-3">
                <button className="relative aspect-[63/88] w-14 shrink-0 rounded-[5px]" onClick={() => setSheet({ kind: 'card', number: sheet.u.pilot!.number })}><Art card={db.get(sheet.u.pilot.number)} cardId={sheet.u.pilot.number} /></button>
                <div className="min-w-0"><b className="text-sm">{name(sheet.u.pilot.number)}</b><p className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-[#d7dcec]">{db.get(sheet.u.pilot.number)?.effect}</p></div>
              </div>
            )}
            {sheet.mine && (idx.activate.get(sheet.u.obj) ?? []).map((a, i) => (
              <button key={i} className="btn-primary h-11" onClick={() => { send(a); close() }}>Use ability {i + 1}</button>
            ))}
          </BigCard>
        )}
        {sheet?.kind === 'card' && <BigCard db={db} number={sheet.number} />}
        {sheet?.kind === 'trash' && (() => {
          const p = view.players[sheet.who]
          return (<>
            <b className="font-display">{sheet.who === me ? 'Your trash' : `${oppLabel}'s trash`} ({p.trash.length})</b>
            {p.trash.length === 0 ? <p className="text-sm text-muted">Empty</p> : (
              <div className="grid grid-cols-5 gap-2">{p.trash.map(c => <button key={c.obj} onClick={() => setSheet({ kind: 'card', number: c.number })}><Face db={db} c={c} /></button>)}</div>
            )}
          </>)
        })()}
        {sheet?.kind === 'log' && (
          <ol className="flex flex-col gap-1 text-sm">{log.map((l, i) => <li key={i} className="text-[#c9d0e4]">{l}</li>)}</ol>
        )}
        {sheet?.kind === 'menu' && (<>
          <b className="font-display">Menu</b>
          <button className="btn-ghost h-11" onClick={() => setSheet({ kind: 'log' })}>Game log</button>
          <button className="h-11 rounded-xl bg-bad/15 text-bad" onClick={() => { const c = actions.find(a => a.act === 'Concede'); if (c) send(c); close() }}>Concede</button>
          <button className="btn-ghost h-11" onClick={onLeave}>Leave game</button>
        </>)}
      </Sheet>
    </div>
  )
}
