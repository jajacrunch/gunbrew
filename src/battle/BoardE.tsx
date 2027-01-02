// The battle table, driven by the rules engine: it shows the engine's view for one player and offers only the moves
// the engine lists. Every card's questions (targets, yes/no, pick cards, order, numbers, modes) come from engine asks.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode, type RefObject } from 'react'
import { useBottomSheet } from '../hooks/useBottomSheet'
import type { Card } from '../lib/types'
import { Art, Back, Portrait } from './Faces'
import { sfx, useFeel } from './sfx'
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
  undo?: { label: string; enabled: boolean; run: () => void; steps?: string[]; runTo?: (i: number) => void }
  oppLabel: string
  oppStatus?: ReactNode
  timer?: string
  extra?: ReactNode
  thinking?: boolean
  spots?: Spot[] // played cards and Bursts, for the spotlight
  onLeave: () => void
  readOnly?: boolean // replays: look, don't touch
  controls?: ReactNode // shown instead of the action bar when read-only
}
export type Spot = { id: number; player: number; number: string; burst: boolean }

const FRAME: Record<string, string> = { blue: '#4c7df0', green: '#3fae6a', red: '#e0503f', white: '#d9d3c2', purple: '#9a6be0' }
const KW: Record<string, string> = { Blocker: 'Blocker', HighManeuver: 'High-Maneuver', FirstStrike: 'First Strike', Suppression: 'Suppression', Repair: 'Repair', Breach: 'Breach', Support: 'Support' }
const kwLabel = ([k, n]: [string, number]) => `${KW[k] ?? k}${['Repair', 'Breach', 'Support'].includes(k) ? ` ${n}` : ''}`

const isObj = (a: Action['act'], key: string): a is Record<string, unknown> & Action['act'] => typeof a === 'object' && key in (a as object)
const pickOf = (a: Action): Opt | null => (isObj(a.act, 'Pick') ? (a.act as { Pick: Opt }).Pick : null)
const cardOpt = (o: Opt | null): Obj | null => (o && typeof o === 'object' && 'Card' in o ? o.Card : null)

const TITLE: Partial<Record<Why, string>> = {
  Block: 'Block this attack?', Burst: 'Burst! Use its effect?', Target: 'Choose', May: 'Use this effect?', Look: 'Pick from these cards',
  OrderCards: 'Put these cards in order', OnTop: 'Which card goes on top?', ExForCost: 'Spend your EX Resource on this?', Number: 'Choose a number',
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

// hold a card to read it: fires after a short hold if the finger stays put, and cancels the tap that follows
const HOLD_MS = 420
// after a hold opens details, eat the click the release would fire so it can't hit the new sheet
function swallowRelease() {
  const stop = (e: Event) => { e.stopPropagation(); e.preventDefault() }
  window.addEventListener('click', stop, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 700)
}
function useHold(onHold: (() => void) | undefined) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)
  const [holding, setHolding] = useState(false)
  const clear = () => { if (t.current) clearTimeout(t.current); t.current = null; start.current = null; setHolding(false) }
  useEffect(() => () => { if (t.current) clearTimeout(t.current) }, [])
  return {
    holding,
    // true if the click should be ignored because a hold just fired
    consumed: () => { const f = fired.current; fired.current = false; return f },
    handlers: onHold ? {
      onPointerDown: (e: RPointerEvent) => {
        fired.current = false; start.current = { x: e.clientX, y: e.clientY }
        t.current = setTimeout(() => { fired.current = true; setHolding(false); swallowRelease(); onHold(); try { navigator.vibrate?.(12) } catch { /* no vibration */ } }, HOLD_MS)
        setTimeout(() => { if (t.current) setHolding(true) }, 140)
      },
      onPointerMove: (e: RPointerEvent) => { const s0 = start.current; if (s0 && Math.hypot(e.clientX - s0.x, e.clientY - s0.y) > 10) clear() },
      onPointerUp: clear, onPointerCancel: clear, onPointerLeave: clear, onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    } : {},
  }
}

function UnitTile({ db, u, state, onTap, attacking, mine, onDragStart, onInspect }: { db: CardDb; u: CardV; state?: 'ready' | 'target' | 'selected' | 'dim'; onTap: () => void; attacking: boolean; mine: boolean; onDragStart?: (e: RPointerEvent) => void; onInspect?: () => void }) {
  const card = db.get(u.number)
  const hold = useHold(onInspect)
  const left = u.hp - u.damage
  const ring = state === 'ready' ? 'gb-ready' : state === 'target' ? 'gb-target' : state === 'selected' ? 'ring-[3px] ring-fin' : ''
  const blocker = u.keywords.some(k => k[0] === 'Blocker')
  return (
    <button type="button" onClick={() => { if (!hold.consumed()) onTap() }} data-uid={u.obj} {...hold.handlers}
      onPointerDown={e => { hold.handlers.onPointerDown?.(e); onDragStart?.(e) }}
      aria-label={`${card?.name ?? u.number}, AP ${u.ap}, HP ${left}${u.rested ? ', rested' : ''}${u.pilot ? `, pilot ${db.get(u.pilot.number)?.name}` : ''}`}
      className={`relative block aspect-[63/88] w-full transition-transform duration-200 ${onDragStart ? 'gb-draggable' : ''} ${u.rested ? 'rotate-[10deg] scale-[.88] brightness-75' : ''} ${state === 'selected' ? '-translate-y-2' : ''} ${state === 'dim' ? 'opacity-40' : ''} ${hold.holding ? 'gb-holding' : ''}`}>
      <span className={`${mine ? 'gb-arrive-me' : 'gb-arrive-opp'} relative block h-full w-full`}>
        <span className="gb-land pointer-events-none absolute left-1/2 top-1/2 block aspect-square w-[130%] rounded-full border-2 border-fin/70 shadow-[0_0_16px_#f2c23088]" aria-hidden />
        <span key={u.damage} className={`relative block h-full w-full rounded-[6px] ${u.damage ? 'gb-shake' : ''} ${attacking ? 'gb-lunge' : ''} ${ring}`}
          style={{ boxShadow: ring ? undefined : `0 0 0 1.5px ${FRAME[card?.colour ?? 'white']}, 0 4px 10px #0008` }}>
          <Art card={card} cardId={u.number} />
          {u.pilot && (
            <span className="gb-pilot absolute -right-1.5 -top-1.5 aspect-square w-[48%] rounded-[5px] shadow-[0_2px_8px_#000c]" aria-hidden
              style={{ boxShadow: `0 0 0 1.5px ${FRAME[db.get(u.pilot.number)?.colour ?? 'white']}, 0 2px 8px #000c` }}>
              <Portrait card={db.get(u.pilot.number)} cardId={u.pilot.number} />
            </span>
          )}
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

// the deck as a real pile: thicker when fuller, and the place drawn cards fly out of
function DeckPile({ count, side, label = 'Deck', onTap }: { count: number; side: number; label?: string; onTap?: () => void }) {
  const layers = Math.max(1, Math.min(5, Math.ceil(count / 10)))
  return (
    <button type="button" onClick={onTap} aria-label={`${label}, ${count} cards`} className="flex shrink-0 flex-col items-center leading-tight">
      <span data-deck={side} className="relative block h-[40px] w-[36px]">
        {Array.from({ length: layers }, (_, i) => <span key={i} className="absolute" style={{ left: i * 1.5, top: -i * 1.5 }}><Back className="w-[27px] !rounded-[4px]" /></span>)}
        <span className="absolute -bottom-1 right-0 rounded-full bg-[#0b0f1d] px-1.5 font-display text-[11px] font-bold leading-[18px] text-ink ring-1 ring-white/15">{count}</span>
      </span>
      <span className="mt-0.5 text-[10px] text-muted">Deck</span>
    </button>
  )
}

function Gems({ p, charge = -1 }: { p: PlayerV; charge?: number }) {
  const ready = p.resources.filter(r => !r.rested).length
  let n = 0
  return (
    <div className="flex items-center gap-1.5" aria-label={`Level ${p.level}, ${ready} resources ready${p.resources.some(r => r.number.startsWith('EXR')) ? ', including EX Resources' : ''}`}>
      <span className="font-display text-lg font-bold leading-none text-fin">{p.level}</span>
      <span className="flex flex-wrap items-center gap-[4px]" style={{ maxWidth: 96 }}>
        {p.resources.map(r => r.number.startsWith('EXR')
          ? <span key={r.obj} title="EX Resource (used once)" className={`gb-exr grid h-3.5 w-3.5 rotate-45 place-items-center rounded-[2px] ${r.rested ? 'opacity-30' : ''}`}><span className="-rotate-45 text-[6px] font-black leading-none text-[#04222c]">EX</span></span>
          : <span key={`${r.obj}-${r.rested ? 'r' : charge}`} className={`h-2.5 w-2.5 rotate-45 rounded-[2px] ${!r.rested ? 'bg-fin shadow-[0_0_6px_#f2c230]' : 'bg-fin/20'} ${!r.rested && charge >= 0 ? 'gb-charge' : ''}`} style={!r.rested && charge >= 0 ? { animationDelay: `${n++ * 70}ms` } : undefined} />)}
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
        className="gb-rise flex max-h-[92vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-t-[22px] border-t border-white/10 bg-[#121830] px-4 pb-[calc(1.25rem+max(env(safe-area-inset-bottom),var(--overlay-bottom,0px)))] pt-2 shadow-2xl">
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
type Fx = { id: number; kind: 'beam'; from: R; to: R; mine: boolean } | { id: number; kind: 'num'; at: R; text: string; good: boolean } | { id: number; kind: 'boom'; at: R } | { id: number; kind: 'shatter'; at: R } | { id: number; kind: 'link'; at: R } | { id: number; kind: 'hero'; number: string; mine: boolean }
let fxId = 1
const mid = (r: R) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
// quiet: the next change came from Undo, so show it without explosions or damage numbers
const fxQuiet = { current: false }
// the unit you just dragged onto its target already made the move: no second lunge
const draggedAttack: { current: number | null } = { current: null }

function FxLayer({ view, root, me, onHurt, db }: { view: View; root: RefObject<HTMLElement | null>; me: number; onHurt: () => void; db: CardDb }) {
  const [fx, setFx] = useState<Fx[]>([])
  const later = (f: () => void, ms: number) => { setTimeout(f, ms) }
  // restart a CSS animation on a board element
  const replay = (el: Element | null | undefined, cls: string, ms: number) => {
    if (!(el instanceof HTMLElement)) return
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls)
    setTimeout(() => el.classList.remove(cls), ms)
  }
  const shake = (sel: string) => later(() => replay(root.current?.querySelector(sel), 'gb-hit', 450), 200)
  // the attacker surges a third of the way at its target, then snaps back
  const lunge = (obj: number, from: R, to: R) => {
    const el = root.current?.querySelector<HTMLElement>(`[data-uid="${obj}"]`)
    if (!el) return
    el.style.setProperty('--lx', `${(to.x + to.w / 2 - from.x - from.w / 2) * 0.62}px`)
    el.style.setProperty('--ly', `${(to.y + to.h / 2 - from.y - from.h / 2) * 0.62}px`)
    replay(el, 'gb-surge', 520)
  }
  const rects = useRef(new Map<number, R>())
  const prev = useRef<View | null>(null)
  useLayoutEffect(() => {
    const rect = (sel: string): R | null => { const el = root.current?.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } }
    const p = fxQuiet.current ? null : prev.current, add: Fx[] = []
    fxQuiet.current = false
    if (p) {
      for (let i = 0; i < 2; i++) {
        const before = p.players[i].battle, now = view.players[i].battle
        for (const u of before) {
          const cur = now.find(x => x.obj === u.obj), at = rects.current.get(u.obj)
          if (!cur) { if (at) { add.push({ id: fxId++, kind: 'boom', at }); later(sfx.destroy, 180) } continue }
          const r = rect(`[data-uid="${u.obj}"]`) ?? at
          if (r && cur.linked && !u.linked) { add.push({ id: fxId++, kind: 'link', at: r }); sfx.link() }
          if (r && cur.damage > u.damage) { add.push({ id: fxId++, kind: 'num', at: r, text: `−${cur.damage - u.damage}`, good: false }); later(sfx.hit, 200); shake(`[data-uid="${u.obj}"]`) }
          if (r && cur.damage < u.damage) add.push({ id: fxId++, kind: 'num', at: r, text: `+${u.damage - cur.damage}`, good: true })
        }
        const side = view.players[i].side, a0 = p.areas[side], a1 = view.areas[side]
        const def = rect(`[data-fx="def-${side}"]`)
        const arrived = now.filter(x => !before.some(b => b.obj === x.obj))
        if (arrived.length) sfx.deploy()
        // a big unit (Lv.7+) gets a short full-art entrance
        const big = arrived.find(x => (db.get(x.number)?.level ?? 0) >= 7)
        if (big) { add.push({ id: fxId++, kind: 'hero', number: big.number, mine: i === me }); later(sfx.burst, 60) }
        if (i === me && view.players[i].level > p.players[i].level) later(sfx.link, 300)
        if (def && a0 && a1 && (a1.shields < a0.shields || (a0.base.length && !a1.base.length))) { add.push({ id: fxId++, kind: 'shatter', at: def }); later(sfx.shield, 220); shake(`[data-fx="def-${side}"]`) }
        const b0 = a0?.base[0], b1 = a1?.base[0]
        if (i === me && a0 && a1 && (a1.shields < a0.shields || (a0.base.length && !a1.base.length) || (b0 && b1 && b0.obj === b1.obj && b1.damage > b0.damage))) onHurt()
        if (def && b0 && b1 && b0.obj === b1.obj && b1.damage > b0.damage) add.push({ id: fxId++, kind: 'num', at: def, text: `−${b1.damage - b0.damage}`, good: false })
      }
      for (const [atk, t] of view.battles) {
        if (p.battles.some(b => b[0] === atk)) continue
        const from = rect(`[data-uid="${atk}"]`)
        const to = 'Unit' in t ? rect(`[data-uid="${t.Unit}"]`) : rect(`[data-fx="def-${t.Side}"]`)
        const mine = view.players[me].battle.some(u => u.obj === atk)
        if (from && to) { add.push({ id: fxId++, kind: 'beam', from, to, mine }); if (draggedAttack.current !== atk) lunge(atk, from, to); sfx.attack() }
        if (draggedAttack.current === atk) draggedAttack.current = null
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
  }, [view, me, root, onHurt])
  return <div className="pointer-events-none fixed inset-0 z-[45] overflow-hidden" aria-hidden>{fx.map(f => <OneFx key={f.id} f={f} db={db} />)}</div>
}
function OneFx({ f, db }: { f: Fx; db: CardDb }) {
  if (f.kind === 'hero') {
    const col = f.mine ? '#5b8cff' : '#ff4a3d'
    return (
      <div className="gb-hero absolute inset-0 grid place-items-center">
        <span className="gb-hero-streak absolute inset-x-0 top-1/2 block h-24 -translate-y-1/2" style={{ background: `linear-gradient(90deg, transparent, ${col}cc 30%, #fff 50%, ${col}cc 70%, transparent)` }} />
        <span className="gb-hero-card relative block aspect-[63/88] w-[46vw] max-w-[220px] overflow-hidden rounded-[10px]" style={{ boxShadow: `0 0 0 3px ${col}, 0 0 60px 10px ${col}99` }}>
          <Art card={db.get(f.number)} cardId={f.number} />
        </span>
      </div>
    )
  }
  if (f.kind === 'beam') {
    const a = mid(f.from), b = mid(f.to), len = Math.hypot(b.x - a.x, b.y - a.y), col = f.mine ? '#5b8cff' : '#ff4a3d'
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
  if (f.kind === 'link') return (<>
    <span className="gb-link-ring absolute block rounded-[9px]" style={{ left: f.at.x - 4, top: f.at.y - 4, width: f.at.w + 8, height: f.at.h + 8 }} />
    <span className="gb-link-stamp absolute font-display text-lg font-black tracking-[.15em] text-[#ffd24a]" style={{ left: c.x, top: c.y }}>LINK</span>
  </>)
  if (f.kind === 'boom') return (<>
    {Array.from({ length: 9 }, (_, i) => { const col = i % 3, row = Math.floor(i / 3), w = f.at.w / 3, h = f.at.h / 3
      return <span key={`p${i}`} className="gb-frag absolute block rounded-[2px]" style={{ left: f.at.x + col * w, top: f.at.y + row * h, width: w, height: h, background: 'linear-gradient(135deg,#5d6b86,#262f42)', boxShadow: 'inset 0 0 0 1px #ffffff22', ['--dx' as string]: `${(col - 1) * 46 + (i % 2 ? 8 : -8)}px`, ['--dy' as string]: `${(row - 1) * 46 - 20}px`, ['--rot' as string]: `${(i % 2 ? 1 : -1) * (60 + i * 25)}deg` }} /> })}
    <span className="gb-flash absolute block rounded-full" style={{ left: c.x, top: c.y, width: f.at.w * 1.6, height: f.at.w * 1.6, background: 'radial-gradient(circle,#fff 0,#ffd27a 30%,#ff6b3a 55%,transparent 70%)' }} />
    {Array.from({ length: 14 }, (_, i) => { const g = (i / 14) * Math.PI * 2, d = 34 + (i % 4) * 14
      return <span key={i} className="gb-spark absolute block h-1.5 w-1.5 rounded-full" style={{ left: c.x, top: c.y, background: i % 2 ? '#ffd27a' : '#ff7a4a', ['--dx' as string]: `${Math.cos(g) * d}px`, ['--dy' as string]: `${Math.sin(g) * d}px` }} /> })}
  </>)
  return <>{Array.from({ length: 10 }, (_, i) => { const g = (i / 10) * Math.PI * 2, d = 30 + (i % 3) * 18
    return <span key={i} className="gb-shard absolute block h-3 w-2" style={{ left: c.x, top: c.y, background: 'linear-gradient(135deg,#9fb2ff,#3b4780)', clipPath: 'polygon(50% 0,100% 100%,0 70%)', ['--dx' as string]: `${Math.cos(g) * d}px`, ['--dy' as string]: `${Math.sin(g) * d}px`, ['--rot' as string]: `${(i % 2 ? 1 : -1) * (120 + i * 20)}deg` }} /> })}</>
}

// when a keyword like <Blocker> or <Breach> kicks in, a tag flashes on the card that used it
function KeywordPops({ log, root, view, db }: { log: string[]; root: RefObject<HTMLElement | null>; view: View; db: CardDb }) {
  const seen = useRef<number | null>(null)
  const [pops, setPops] = useState<{ id: number; x: number; y: number; text: string }[]>([])
  useEffect(() => {
    if (seen.current === null) { seen.current = log.length; return }
    const fresh = log.slice(seen.current); seen.current = log.length
    const add: typeof pops = []
    for (const l of fresh) {
      const m = l.match(/^(.+): <([^>]+)>$/)
      if (!m) continue
      const units = [...view.players[0].battle, ...view.players[1].battle]
      const u = units.find(x => (db.get(x.number)?.name ?? x.number) === m[1])
      const el = u && root.current?.querySelector(`[data-uid="${u.obj}"]`)
      const r = el?.getBoundingClientRect()
      if (r) add.push({ id: fxId++, x: r.left + r.width / 2, y: r.top + 6, text: m[2] })
    }
    if (!add.length) return
    setPops(p => [...p, ...add].slice(-6))
    const ids = new Set(add.map(a => a.id))
    setTimeout(() => setPops(p => p.filter(x => !ids.has(x.id))), 1500)
  }, [log, view, db, root])
  return <>{pops.map(p => <span key={p.id} className="gb-kwpop pointer-events-none fixed z-[46] whitespace-nowrap rounded-md bg-fin px-2 py-0.5 font-display text-[11px] font-bold text-fin-ink shadow-[0_4px_14px_#000c]" style={{ left: p.x, top: p.y }} aria-hidden>{p.text}</span>)}</>
}

// a played card or flipped Burst, shown big in the middle for a moment
function Spotlight({ db, spots, me, oppLabel }: { db: CardDb; spots: Spot[]; me: number; oppLabel: string }) {
  const seen = useRef<number | null>(null)
  const [queue, setQueue] = useState<Spot[]>([])
  useEffect(() => {
    const top = spots.at(-1)?.id ?? -1
    if (seen.current === null) { seen.current = top; return } // nothing old on first load
    const fresh = spots.filter(x => x.id > seen.current! && (x.player !== me || x.burst))
    seen.current = Math.max(seen.current, top)
    if (fresh.length) setQueue(q => [...q, ...fresh].slice(-4))
    if (fresh.some(x => x.burst)) sfx.burst()
  }, [spots, me])
  const cur = queue[0]
  useEffect(() => { if (!cur) return; const t = setTimeout(() => setQueue(q => q.slice(1)), 1500); return () => clearTimeout(t) }, [cur])
  if (!cur) return null
  const card = db.get(cur.number)
  const col = cur.burst ? '#e8ebef' : cur.player === me ? '#2f63e0' : '#d8392f'
  return (
    <div key={cur.id} className="gb-spot pointer-events-none fixed inset-0 z-[46] grid place-items-center" aria-live="polite">
      <span className="gb-dim absolute inset-0" style={{ background: 'radial-gradient(circle, #0b0f1df0 25%, #0b0f1dc0 75%)' }} />
      <div className="gb-spot-card flex flex-col items-center gap-2" style={{ ['--spot-exit' as string]: cur.player === me ? '160px' : '-200px' }}>
        <span className="gb-plate px-4 py-1 font-display text-xs font-bold tracking-[.2em]" style={{ background: col, color: cur.burst ? '#12161c' : '#fff' }}>
          {cur.burst ? 'BURST' : `${cur.player === me ? 'YOU' : oppLabel.split(' · ')[0].toUpperCase()} PLAY${cur.player === me ? '' : 'S'}`}
        </span>
        <span className="gb-ready relative block aspect-[63/88] w-44 overflow-hidden rounded-[8px]" style={{ boxShadow: `0 0 0 2px ${col}, 0 20px 40px #000c` }}>
          <Art card={card} cardId={cur.number} />
          <span className="gb-scan absolute inset-x-0 top-0 block h-10" style={{ background: `linear-gradient(transparent, ${col}66 70%, #fff 96%, transparent)`, ['--scan-h' as string]: '240px' }} />
        </span>
        <b className="max-w-[16rem] text-center font-display text-base leading-tight text-white drop-shadow-[0_2px_6px_#000]">{card?.name ?? cur.number}</b>
      </div>
    </div>
  )
}

function TurnBanner({ view, mySide }: { view: View; mySide: number }) {
  const [show, setShow] = useState<{ key: number; mine: boolean } | null>(null)
  const last = useRef<string | null>(null)
  useEffect(() => {
    if (view.outcome || view.turn === 0) return
    const k = `${view.turn}:${view.active}`
    if (last.current === null) { last.current = k; return }
    if (k === last.current) return
    last.current = k
    setShow({ key: view.turn, mine: view.active === mySide })
    sfx.turn()
    const t = setTimeout(() => setShow(null), 1300)
    return () => clearTimeout(t)
  }, [view.turn, view.active, view.outcome, mySide])
  if (!show) return null
  return (
    <div key={show.key} className="pointer-events-none fixed inset-x-0 top-[40%] z-[44] h-16 overflow-hidden" aria-hidden>
      <div className="gb-slam absolute left-1/2 top-0 flex h-16 items-stretch shadow-[0_10px_30px_#000c]" style={{ ['--hz' as string]: show.mine ? '#f2c230' : '#d8392f' }}>
        <span className="gb-hazard w-8" />
        <span className={`flex items-center px-6 font-display text-3xl font-bold tracking-[.14em] whitespace-nowrap ${show.mine ? 'bg-fin text-fin-ink' : 'bg-[#d8392f] text-white'}`}>{show.mine ? 'YOUR TURN' : 'ENEMY TURN'}</span>
        <span className="gb-hazard w-8" />
      </div>
    </div>
  )
}

// quality-of-life switches, remembered on this phone
export type Assist = { skipNoResponse: boolean; skipAllResponses: boolean; autoForced: boolean; autoEndTurn: boolean }
const ASSIST_DEFAULT: Assist = { skipNoResponse: true, skipAllResponses: false, autoForced: true, autoEndTurn: false }
function useAssist(): [Assist, (a: Assist) => void] {
  const [a, set] = useState<Assist>(() => { try { return { ...ASSIST_DEFAULT, ...JSON.parse(localStorage.getItem('gcg:assist') ?? '{}') } } catch { return ASSIST_DEFAULT } })
  return [a, (n: Assist) => { set(n); try { localStorage.setItem('gcg:assist', JSON.stringify(n)) } catch { /* private mode */ } }]
}

// the targeting line while you drag: a dashed arc, yellow while aiming; over a target it snaps on and turns red
function AimLine({ drag, snap }: { drag: { x0: number; y0: number; x: number; y: number }; snap: { x: number; y: number } | null }) {
  const locked = !!snap
  const col = locked ? '#ff4a3d' : '#f2c230'
  const ex = snap?.x ?? drag.x, ey = snap?.y ?? drag.y
  // arc bows sideways a little, like a launch trajectory
  const mx = (drag.x0 + ex) / 2, my = (drag.y0 + ey) / 2, dx = ex - drag.x0, dy = ey - drag.y0
  const len = Math.hypot(dx, dy) || 1, bow = Math.min(60, len * 0.18)
  const cx = mx - (dy / len) * bow, cy = my + (dx / len) * bow
  const d = `M${drag.x0} ${drag.y0} Q${cx} ${cy} ${ex} ${ey}`
  const ang = Math.atan2(ey - cy, ex - cx)
  const tip = (r: number, a: number) => `${ex - Math.cos(ang + a) * r},${ey - Math.sin(ang + a) * r}`
  return (
    <svg className="pointer-events-none fixed inset-0 z-[46] h-full w-full" aria-hidden>
      <path d={d} stroke="#000" strokeOpacity=".5" strokeWidth="9" strokeLinecap="round" fill="none" />
      <path className="gb-aim-line" d={d} stroke={col} strokeWidth="4" strokeLinecap="round" strokeDasharray="14 10" fill="none" />
      <circle cx={drag.x0} cy={drag.y0} r="7" fill={col} />
      {locked ? (
        <g key={`${ex},${ey}`} className="gb-lockon" stroke={col} strokeWidth="3" fill="none" style={{ transformOrigin: `${ex}px ${ey}px` }}>
          <circle cx={ex} cy={ey} r="24" />
          <circle cx={ex} cy={ey} r="4" fill={col} />
          <path d={`M${ex - 38} ${ey}h18M${ex + 20} ${ey}h18M${ex} ${ey - 38}v18M${ex} ${ey + 20}v18`} />
        </g>
      ) : <polygon points={`${ex},${ey} ${tip(22, 0.45)} ${tip(22, -0.45)}`} fill={col} />}
    </svg>
  )
}

// what an attack will most likely do, from the numbers on the board (card effects can still change it)
const hasKw = (u: CardV, k: string) => u.keywords.some(([n]) => n.toLowerCase() === k.toLowerCase())
function attackPreview(att: CardV, target: CardV | 'player', area: { shields: number; base: CardV[] } | undefined, blockers: number): { text: string; good: boolean } {
  const block = blockers && target === 'player' ? ' · they can block' : ''
  if (target === 'player') {
    const base = area?.base[0]
    if (base) return base.hp - base.damage <= att.ap ? { text: `Destroys their base${block}`, good: true } : { text: `${att.ap} damage to their base${block}`, good: true }
    if ((area?.shields ?? 0) > 0) return { text: `Breaks a shield${block}`, good: true }
    return { text: `Finishing blow${block}`, good: true }
  }
  // First Strike deals its damage first, so a unit it destroys never hits back
  const fs = (u: CardV) => hasKw(u, 'FirstStrike') || hasKw(u, 'First Strike')
  let kills = att.ap >= target.hp - target.damage, dies = target.ap >= att.hp - att.damage
  if (kills && fs(att) && !fs(target)) dies = false
  if (dies && fs(target) && !fs(att)) kills = false
  if (kills && dies) return { text: 'Trade: both destroyed', good: true }
  if (kills) return { text: 'Destroys it', good: true }
  if (dies) return { text: 'Your unit is destroyed', good: false }
  return { text: `Deals ${att.ap} · takes ${target.ap}`, good: att.ap > 0 }
}

type SheetState = { kind: 'hand'; obj: Obj; number: string } | { kind: 'unit'; u: CardV; mine: boolean } | { kind: 'card'; number: string } | { kind: 'log' } | { kind: 'menu' } | { kind: 'assist' } | { kind: 'trash'; who: number } | { kind: 'undo' } | null

// ---------- the board ----------
export function BoardE({ db, view, actions, me, send, log, error, clearError, undo, oppLabel, oppStatus, timer, extra, thinking, spots = [], onLeave, readOnly, controls }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [hurt, setHurt] = useState(0)
  const onHurt = useCallback(() => {
    setHurt(h => h + 1)
    sfx.hurt()
    // restart the shake without remounting the table
    const el = root.current
    if (el) { el.classList.remove('gb-quake'); void el.offsetWidth; el.classList.add('gb-quake') }
  }, [])
  const [sheet, setSheet] = useState<SheetState>(null)
  const [selected, setSelected] = useState<Obj | null>(null) // my unit picked to attack/use
  const [aiming, setAiming] = useState(false)
  const [pairing, setPairing] = useState<Obj | null>(null) // a hand card waiting for a unit
  const close = () => setSheet(null)
  const my = view.players[me], opp = view.players[1 - me]
  const myArea = view.areas.find(a => a.side === my.side), oppArea = view.areas.find(a => a.side === opp.side)
  const ask = view.ask
  const live = readOnly ? [] : actions.filter(a => a.act !== 'Concede')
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

  // helpers that answer for you when there's nothing to decide
  const [assist, setAssist] = useAssist()
  const [feel, setFeel] = useFeel()
  const realMoves = live.filter(a => a.act !== 'Pass' && a.act !== 'Done' && a.act !== 'EndMain')
  const nothingToDo = !!myAsk && realMoves.length === 0
  // ending the turn with units that could still attack asks once more
  const readyAttackers = idx.attack.size
  const [confirmEnd, setConfirmEnd] = useState(false)
  useEffect(() => { if (!confirmEnd) return; const t = setTimeout(() => setConfirmEnd(false), 2500); return () => clearTimeout(t) }, [confirmEnd])
  useEffect(() => { setConfirmEnd(false) }, [view.turn])
  const endTurn = () => {
    if (!idx.end) return
    if (readyAttackers > 0 && !confirmEnd) { setConfirmEnd(true); try { navigator.vibrate?.(20) } catch { /* no vibration */ } return }
    setConfirmEnd(false); send(idx.end)
  }
  // enough attackers to break every shield, the base and land the last hit, with no blocker in the way
  const lethal = (() => {
    const a = view.areas.find(x => x.side === view.players[1 - me].side)
    if (!a) return false
    const aps = [...idx.attack.entries()].filter(([, ts]) => ts.some(t => t.target === 'player'))
      .map(([o]) => view.players[me].battle.find(u => u.obj === o)?.ap ?? 0).sort((x, y) => y - x)
    if (view.players[1 - me].battle.some(u => !u.rested && hasKw(u, 'Blocker'))) return false
    let i = 0
    const base = a.base[0]
    if (base) { let hp = base.hp - base.damage; while (hp > 0 && i < aps.length) hp -= aps[i++]; if (hp > 0) return false }
    return aps.length - i > a.shields
  })()
  const autoKey = JSON.stringify([view.turn, ask?.why, ask?.picked, live, !!error])
  // when a helper is about to answer, don't flash its prompt
  const autoPassing = !error && myAsk?.why === 'Action' && !!idx.pass && (assist.skipAllResponses || (assist.skipNoResponse && realMoves.length === 0))
  useEffect(() => {
    if (!myAsk || view.outcome || error) return
    let auto: Action | undefined
    if (myAsk.why === 'Action' && idx.pass && (assist.skipAllResponses || (assist.skipNoResponse && realMoves.length === 0))) auto = idx.pass
    else if (assist.autoForced && myAsk.why !== 'Main' && myAsk.why !== 'Action' && myAsk.why !== 'Redraw' && myAsk.why !== 'GoFirst') {
      const picks = live.filter(a => pickOf(a) != null)
      // exactly one way to answer: a single pick with no way to skip, or only "done" left
      if (picks.length === 1 && !idx.done && myAsk.max === 1) auto = picks[0]
      else if (picks.length === 0 && idx.done) auto = idx.done
    } else if (myAsk.why === 'Main' && assist.autoEndTurn && nothingToDo && idx.end) auto = idx.end
    if (!auto) return
    const a = auto
    const t = setTimeout(() => send(a), myAsk.why === 'Main' ? 900 : 350)
    return () => clearTimeout(t)
  }, [autoKey, assist]) // eslint-disable-line react-hooks/exhaustive-deps

  const onBoard = new Set([...my.battle, ...opp.battle, ...(myArea?.base ?? []), ...(oppArea?.base ?? [])].map(c => c.obj))
  const boardPickable = picking ? new Set([...idx.picks.keys()].filter(o => onBoard.has(o))) : new Set<Obj>()
  const attackTargets = selected != null && aiming ? idx.attack.get(selected) ?? [] : []
  const pairTargets = pairing != null ? new Set([...(idx.pair.get(pairing)?.keys() ?? []), ...(idx.playFor.get(pairing)?.keys() ?? [])]) : new Set<Obj>()
  const battling = new Set(view.battles.flatMap(([a, t]) => ['Unit' in t ? t.Unit : -1, a]))
  const attackerObjs = new Set(view.battles.map(b => b[0]))

  const unitState = (u: CardV, mine: boolean): 'ready' | 'target' | 'selected' | 'dim' | undefined => {
    if (picking) return boardPickable.has(u.obj) ? 'target' : picking.picked.some(o => cardOpt(o) === u.obj) ? 'selected' : undefined
    if (drag?.moved) return mine ? (u.obj === drag.obj ? 'selected' : 'dim') : dragTargets.some(t => t.target === u.obj) ? 'target' : 'dim'
    if (handDragging && (idx.pair.has(handDragging.obj) || idx.playFor.has(handDragging.obj))) {
      const ok = idx.pair.get(handDragging.obj)?.has(u.obj) || idx.playFor.get(handDragging.obj)?.has(u.obj)
      return ok ? (handDragging.over === u.obj ? 'selected' : 'target') : 'dim'
    }
    if (pairing != null) return pairTargets.has(u.obj) ? 'target' : 'dim'
    if (aiming) return mine ? (u.obj === selected ? 'selected' : 'dim') : attackTargets.some(t => t.target === u.obj) ? 'target' : 'dim'
    if (mine && selected === u.obj) return 'selected'
    if (battling.has(u.obj)) return 'target'
    if (mine && (free || actionStep) && (idx.attack.has(u.obj) || idx.activate.has(u.obj))) return 'ready'
    return undefined
  }
  const tapUnit = (u: CardV, mine: boolean) => {
    if (swallowClick.current) return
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

  // drag a ready unit onto a target to attack; a short press stays a tap
  type Drag = { obj: Obj; x0: number; y0: number; x: number; y: number; moved: boolean; over: 'player' | Obj | null }
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const swallowClick = useRef(false)
  // a replay jumps around, so its opening hand doesn't fly in
  const seenHand = useRef<Set<Obj>>(new Set(readOnly ? view.players[me].hand.own.map(([o]) => o) : []))
  const handHold = useRef<{ t: ReturnType<typeof setTimeout>; x: number; y: number; fired: boolean } | null>(null)
  const holdHand = (obj: Obj, number: string) => ({
    onPointerDown: (e: RPointerEvent) => {
      if (handHold.current) clearTimeout(handHold.current.t)
      const h = { x: e.clientX, y: e.clientY, fired: false, t: setTimeout(() => {
        if (handDragRef.current?.moved) return
        h.fired = true; handDragRef.current = null; setHandDrag(null); swallowRelease()
        setSheet({ kind: 'card', number }); try { navigator.vibrate?.(12) } catch { /* no vibration */ }
      }, HOLD_MS) }
      handHold.current = h
      void obj
    },
    onPointerMove: (e: RPointerEvent) => { const h = handHold.current; if (h && !h.fired && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 10) { clearTimeout(h.t); handHold.current = null } },
    onPointerUp: () => { const h = handHold.current; if (h && !h.fired) { clearTimeout(h.t); handHold.current = null } },
    onPointerCancel: () => { const h = handHold.current; if (h) { clearTimeout(h.t); handHold.current = null } },
  })
  // a hold just opened the card: skip the tap that follows
  const handHoldFired = () => { const h = handHold.current; if (h?.fired) { handHold.current = null; return true } return false }
  const [handW, setHandW] = useState(360)
  useEffect(() => {
    const el = handRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setHandW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const freshRef = useRef<Obj[]>([])
  const drawDelays = useRef(new Map<Obj, number>())
  // point each newly drawn card's fly-in at the deck pile, before it paints
  useLayoutEffect(() => {
    if (!freshRef.current.length) return
    freshRef.current.forEach((_, k) => setTimeout(sfx.draw, k * 110))
    const deck = root.current?.querySelector(`[data-deck="${view.players[me].side}"]`)?.getBoundingClientRect()
    if (!deck) return
    for (const o of freshRef.current) {
      const el = root.current?.querySelector<HTMLElement>(`[data-hand="${o}"]`)
      if (!el) continue
      const r = el.getBoundingClientRect()
      el.style.setProperty('--fx', `${deck.left + deck.width / 2 - (r.left + r.width / 2)}px`)
      el.style.setProperty('--fy', `${deck.top + deck.height / 2 - (r.top + r.height / 2)}px`)
    }
  })
  const dragTargets = drag ? idx.attack.get(drag.obj) ?? [] : []
  const startDrag = (u: CardV) => (e: RPointerEvent) => {
    if (!free || !idx.attack.has(u.obj) || e.button > 0) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const d: Drag = { obj: u.obj, x0: r.left + r.width / 2, y0: r.top + r.height / 2, x: e.clientX, y: e.clientY, moved: false, over: null }
    dragRef.current = d
    setDrag(d)
  }
  useEffect(() => {
    if (!drag) return
    const targets = idx.attack.get(drag.obj) ?? []
    const hit = (x: number, y: number): 'player' | Obj | null => {
      const el = document.elementFromPoint(x, y)
      const uidEl = el?.closest('[data-uid]') as HTMLElement | null
      if (uidEl) { const o = Number(uidEl.dataset.uid); if (targets.some(t => t.target === o)) return o }
      if (el?.closest(`[data-fx="def-${opp.side}"]`) && targets.some(t => t.target === 'player')) return 'player'
      return null
    }
    const move = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const moved = d.moved || Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 28
      const next = { ...d, x: e.clientX, y: e.clientY, moved, over: moved ? hit(e.clientX, e.clientY) : null }
      dragRef.current = next
      setDrag(next)
      if (moved) e.preventDefault()
    }
    const up = (e: PointerEvent) => {
      const d = dragRef.current
      dragRef.current = null
      setDrag(null)
      if (!d?.moved || e.type === 'pointercancel') return // plain tap: the button's click handles it
      swallowClick.current = true
      setTimeout(() => { swallowClick.current = false }, 0)
      const t = targets.find(x => x.target === d.over)
      if (t) { draggedAttack.current = d.obj; send(t.action); setSelected(null); setAiming(false) }
    }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up) }
  }, [drag?.obj]) // eslint-disable-line react-hooks/exhaustive-deps
  // drag a card up out of your hand to play it: drop on the table, or on one of your units to pair a pilot
  type HandDrag = { obj: Obj; number: string; x0: number; y0: number; x: number; y: number; moved: boolean; over: 'board' | Obj | null; pid: number }
  const [handDrag, setHandDrag] = useState<HandDrag | null>(null)
  const handDragRef = useRef<HandDrag | null>(null)
  const handRef = useRef<HTMLElement>(null)
  const canPlay = (obj: Obj) => idx.play.has(obj) || idx.pair.has(obj) || idx.playFor.has(obj)
  const handDropAction = (obj: Obj, over: 'board' | Obj | null): Action | undefined =>
    over == null ? undefined : over === 'board' ? idx.play.get(obj) : idx.pair.get(obj)?.get(over) ?? idx.playFor.get(obj)?.get(over)
  const landscape = () => window.innerWidth > window.innerHeight
  const startHandDrag = (obj: Obj, number: string) => (e: RPointerEvent) => {
    if (!free || !canPlay(obj) || e.button > 0) return
    const d: HandDrag = { obj, number, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false, over: null, pid: e.pointerId }
    handDragRef.current = d
    setHandDrag(d)
  }
  useEffect(() => {
    if (!handDrag) return
    const { obj } = handDrag
    const hit = (x: number, y: number): 'board' | Obj | null => {
      const el = document.elementFromPoint(x, y)
      const uidEl = el?.closest('[data-uid]') as HTMLElement | null
      if (uidEl) { const o = Number(uidEl.dataset.uid); if (idx.pair.get(obj)?.has(o) || idx.playFor.get(obj)?.has(o)) return o }
      const hr = handRef.current?.getBoundingClientRect()
      const top = hr?.top ?? innerHeight
      const d = handDragRef.current
      // the card has to clear the hand properly, so a flick can't deploy by accident;
      // in landscape the board is to the left of the hand, so dragging left onto it counts too
      const up = y < top - 40 && (d ? d.y0 - y > 70 : true)
      const left = landscape() && !!hr && x < hr.left - 30 && (d ? d.x0 - x > 70 : true)
      return (up || left) && idx.play.has(obj) ? 'board' : null
    }
    const move = (e: PointerEvent) => {
      const d = handDragRef.current
      if (!d || e.pointerId !== d.pid) return
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0
      // sideways first means you're scrolling the hand, not dragging
      // (in landscape, a drag to the left goes towards the board, unless the hand needs scrolling)
      const leftToBoard = landscape() && handFits && dx < -16 && Math.abs(dx) > Math.abs(dy)
      if (!d.moved && !leftToBoard && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy)) { handDragRef.current = null; setHandDrag(null); return }
      const moved = d.moved || leftToBoard || (dy < -16 && Math.abs(dy) > Math.abs(dx))
      const next = { ...d, x: e.clientX, y: e.clientY, moved, over: moved ? hit(e.clientX, e.clientY) : null }
      handDragRef.current = next
      setHandDrag(next)
      if (moved) e.preventDefault()
    }
    const up = (e: PointerEvent) => {
      const d = handDragRef.current
      if (!d || e.pointerId !== d.pid) return
      handDragRef.current = null
      setHandDrag(null)
      if (!d.moved || e.type === 'pointercancel') return
      swallowClick.current = true
      setTimeout(() => { swallowClick.current = false }, 0)
      const a = handDropAction(d.obj, d.over)
      if (a) { send(a); setPairing(null) }
    }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up) }
  }, [handDrag?.obj]) // eslint-disable-line react-hooks/exhaustive-deps
  const handDragging = handDrag?.moved ? handDrag : null

  const name = (n: string) => db.get(n)?.name ?? n
  const sel = selected != null ? my.battle.find(u => u.obj === selected) : undefined

  const status = view.outcome ? 'Game over' : readOnly ? `Turn ${view.turn} · ${myTurn ? 'Your turn' : `${oppLabel}'s turn`}` : myAsk ? (free ? 'Your turn' : actionStep ? 'Respond?' : 'Your choice') : thinking ? `${oppLabel} is thinking…` : myTurn ? 'Waiting…' : `${oppLabel}'s turn`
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
                ? <button key={JSON.stringify(o)} onClick={() => send(a)} className="flex w-16 shrink-0 flex-col items-center gap-1 text-[10px] leading-tight landscape:w-12" aria-label={name(n)}><Face db={db} c={{ number: n }} className="w-16 landscape:w-12" /><span className="line-clamp-2 text-center">{name(n)}</span></button>
                : <button key={JSON.stringify(o)} onClick={() => send(a)} className={`h-11 shrink-0 rounded-lg px-4 text-sm font-semibold ${o === 'Yes' ? 'bg-fin text-fin-ink' : 'bg-white/10'}`}>{ask?.why === 'ExForCost' && typeof o === 'object' && 'Num' in o ? (o.Num === 0 ? 'Keep EX' : `Spend ${o.Num} EX`) : optLabel(o, n, db, me)}</button>
            })}
          </div>
        )}
        {idx.done && <button className="btn-ghost sticky bottom-0 min-h-11 bg-[#262d37]" onClick={() => send(idx.done!)}>{doneLabel}</button>}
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
    if (actionStep && !sel && autoPassing) return null
    // say what's happening: who's attacking what
    const fight = view.battles[0]
    const unitName = (o: Obj) => name([...my.battle, ...opp.battle].find(u => u.obj === o)?.number ?? '')
    const respondTitle = fight
      ? `${unitName(fight[0])} attacks ${'Unit' in fight[1] ? unitName(fight[1].Unit) : fight[1].Side === my.side ? 'you' : oppLabel.split(' · ')[0]}`
      : 'Your chance to respond'
    if (actionStep && !sel) return (
      <div className="flex items-center gap-3">
        <p className="flex-1 text-sm"><b>{respondTitle}</b><span className="block text-xs text-muted">{realMoves.length ? `You can respond with ${realMoves.length === 1 ? '1 card or ability' : `${realMoves.length} cards or abilities`} (glowing), or continue` : 'Nothing to respond with'}</span></p>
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
  const cardW = handW > 0 && innerHeight < innerWidth ? 58 : 66
  const handFits = hand.length * cardW - Math.max(0, hand.length - 1) * (cardW - 20) <= handW - 44
  const handOverlap = hand.length > 1 ? Math.min(cardW - 20, Math.max(16, (hand.length * cardW - (handW - 44)) / (hand.length - 1))) : 0
  // cards that just arrived in hand fly in from the deck one after another
  const seen = seenHand.current
  const fresh = hand.filter(([o]) => !seen.has(o)).map(([o]) => o)
  fresh.forEach((o, k) => { drawDelays.current.set(o, k * 110) })
  for (const o of drawDelays.current.keys()) if (!hand.some(([h]) => h === o)) drawDelays.current.delete(o)
  const drawDelay = (o: Obj) => drawDelays.current.get(o) ?? 0
  seenHand.current = new Set(hand.map(([o]) => o))
  freshRef.current = fresh
  // the drag hint, and about half its width so it can be kept on screen
  const hintLabel = handDragging ? (handDragging.over === 'board' ? `Release to ${db.get(handDragging.number)?.type === 'command' ? 'play' : 'deploy'}` : handDragging.over != null ? `Pair with ${name(my.battle.find(u => u.obj === handDragging.over)?.number ?? '')}` : idx.play.has(handDragging.obj) ? 'Drag onto the table' : 'Drag onto a unit') : ''
  const pillHalf = Math.min(innerWidth / 2, hintLabel.length * 4.6 + 16)
  return (
    <div ref={root} data-turn={view.outcome ? 'over' : view.active === my.side ? 'mine' : 'theirs'} className="gb-table fixed inset-0 z-30 flex flex-col overflow-hidden text-ink landscape:flex-row">
      <FxLayer view={view} root={root} me={me} onHurt={onHurt} db={db} />
      <KeywordPops log={log} root={root} view={view} db={db} />
      {handDragging && (
        <>
          <span className="gb-ghost pointer-events-none fixed z-[60] block aspect-[63/88] w-[84px] rounded-[7px]"
            style={{ left: handDragging.x - 42, top: handDragging.y - 80, transform: `rotate(${Math.max(-12, Math.min(12, (handDragging.x - handDragging.x0) / 10))}deg) scale(${handDragging.over != null ? 1.06 : 1})`,
              boxShadow: handDragging.over != null ? '0 0 0 2px #f2c230, 0 0 28px #f2c230aa, 0 18px 30px #000c' : '0 18px 30px #000c' }} aria-hidden>
            <Art card={db.get(handDragging.number)} cardId={handDragging.number} />
          </span>
          <span className="pointer-events-none fixed z-[61] -translate-x-1/2 whitespace-nowrap rounded-full bg-[#0b0f1d]/90 px-3 py-1 font-display text-sm font-bold tracking-wide text-fin shadow-[0_4px_14px_#000a]" style={{ left: Math.max(pillHalf, Math.min(innerWidth - pillHalf, handDragging.x)), top: Math.max(8, handDragging.y - 116), maxWidth: 'calc(100vw - 16px)' }} aria-hidden>
            {hintLabel}
          </span>
        </>
      )}
      {drag?.moved && <AimLine drag={drag} snap={(() => {
        if (drag.over == null) return null
        const el = root.current?.querySelector(drag.over === 'player' ? `[data-fx="def-${opp.side}"]` : `[data-uid="${drag.over}"]`)
        const r = el?.getBoundingClientRect()
        return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
      })()} />}
      {drag?.moved && (() => {
        const att = my.battle.find(u => u.obj === drag.obj)
        if (!att) return null
        const tilt = Math.max(-18, Math.min(18, (drag.x - drag.x0) / 8))
        return (
          <span className="pointer-events-none fixed z-[47] block aspect-[63/88] w-[64px] rounded-[6px]" aria-hidden
            style={{ left: drag.x > innerWidth / 2 ? Math.max(4, drag.x - 100) : Math.min(innerWidth - 68, drag.x + 36), top: Math.min(innerHeight - 100, Math.max(56, drag.y - 48)), opacity: drag.over != null ? 0.55 : 1, transform: `rotate(${tilt}deg) scale(${drag.over != null ? 0.92 : 1})`, transition: 'transform .12s, opacity .12s', boxShadow: `0 0 0 2px ${drag.over != null ? '#ff4a3d' : '#f2c230'}, 0 16px 26px #000c` }}>
            <Art card={db.get(att.number)} cardId={att.number} />
          </span>
        )
      })()}
      {drag?.moved && drag.over != null && (() => {
        const att = my.battle.find(u => u.obj === drag.obj)
        const tgt = drag.over === 'player' ? 'player' as const : opp.battle.find(u => u.obj === drag.over)
        if (!att || !tgt) return null
        const pv = attackPreview(att, tgt, oppArea, opp.battle.filter(u => !u.rested && hasKw(u, 'Blocker')).length)
        return <span key={String(drag.over)} className={`gb-rise gb-plate pointer-events-none fixed left-1/2 top-[46%] z-[47] -translate-x-1/2 px-4 py-1.5 font-display text-sm font-bold shadow-[0_6px_20px_#000b] ${pv.good ? 'bg-fin text-fin-ink' : 'bg-[#d8392f] text-white'}`} aria-live="polite">{pv.text}</span>
      })()}
      {hurt > 0 && <span key={hurt} className="gb-hurt pointer-events-none fixed inset-0 z-[44]" aria-hidden />}
      <TurnBanner view={view} mySide={my.side} />
      <Spotlight db={db} spots={spots} me={me} oppLabel={oppLabel} />
      <div className="gb-mat flex min-h-0 flex-1 flex-col landscape:min-w-0">
        <header className="flex items-center gap-2 px-2" style={{ paddingTop: 'calc(0.4rem + env(safe-area-inset-top))' }}>
          <button onClick={() => (readOnly ? onLeave() : setSheet({ kind: 'menu' }))} aria-label={readOnly ? 'Close replay' : 'Menu'} className="grid h-11 w-11 place-items-center rounded-full bg-white/5 text-[#c9d0e4]">
            {readOnly ? <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m15 6-6 6 6 6" /></svg>
              : <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>}
          </button>
          <div className="min-w-0 leading-tight"><b className="block truncate text-sm">{oppLabel}</b><span className="text-[11px] text-muted">{oppStatus ?? `Deck ${opp.deck}`}</span></div>
          <button className="ml-auto flex items-center" onClick={() => setSheet({ kind: 'trash', who: 1 - me })} aria-label={`${oppLabel} has ${opp.hand.count} cards in hand. Tap to see their trash`}>
            {Array.from({ length: Math.min(opp.hand.count, 8) }, (_, i) => <Back key={i} className={`w-[18px] ${i ? '-ml-3' : ''}`} />)}
            <span className="ml-1.5 font-display text-xs font-bold text-[#c9d0e4]">{opp.hand.count}</span>
          </button>
        </header>

        <section aria-label="Opponent" className="gb-zone gb-zone-opp flex flex-col gap-1.5 pb-2.5 pt-1.5">
          <div className="flex items-center justify-between px-2">
            <Defences db={db} shields={oppArea?.shields ?? 0} base={oppArea?.base[0]} side={opp.side} target={!!attackPlayer || (!!drag?.moved && dragTargets.some(t => t.target === 'player'))}
              onTarget={() => { if (attackPlayer) { send(attackPlayer.action); setAiming(false); setSelected(null) } }}
              onBase={() => tapBase(oppArea?.base[0], false)} baseState={oppArea?.base[0] && boardPickable.has(oppArea.base[0].obj) ? 'target' : undefined} />
            <div className="flex items-center gap-3"><DeckPile count={opp.deck} side={opp.side} label="Their deck" /><Gems p={opp} charge={view.active === opp.side ? view.turn : -1} /></div>
          </div>
          <Row count={opp.battle.length}>{opp.battle.map(u => <UnitTile key={u.obj} db={db} u={u} mine={false} state={unitState(u, false)} onTap={() => tapUnit(u, false)} onInspect={() => setSheet({ kind: 'unit', u, mine: false })} attacking={attackerObjs.has(u.obj)} />)}</Row>
        </section>

        <div className="max-h-12 min-h-1 flex-1" />
        <div className="relative flex h-9 shrink-0 items-center justify-center">
          <span className="gb-front" />
          <span data-status className={`gb-plate relative flex items-center gap-2 px-4 py-1.5 font-display text-[13px] font-bold tracking-wide ${myAsk && !view.outcome ? 'bg-fin text-fin-ink' : 'bg-[#262d37] text-[#c9d0e4]'}`}>
            {status}{timer && <span className="font-normal tabular-nums text-white/70">{timer}</span>}
          </span>
        </div>
        {lastLine && !lastLine.startsWith('—') && <p key={log.length} className="gb-tick -mt-1 truncate px-6 text-center text-[13px] text-[#e3e8f7]">{lastLine}</p>}
        {view.limbo.length > 0 && <div className="mx-auto mt-1 flex gap-1">{view.limbo.map(c => <button key={c.obj} onClick={() => setSheet({ kind: 'card', number: c.number })} className="w-9"><Face db={db} c={c} className="gb-flip w-9" /></button>)}</div>}
        <div className="max-h-12 min-h-1 flex-1" />

        <section aria-label="You" className={`gb-zone gb-zone-me flex flex-col gap-1.5 pb-1.5 pt-2.5 ${handDragging?.over === 'board' ? 'gb-drop' : ''}`}>
          <Row count={my.battle.length}>{my.battle.map(u => <UnitTile key={u.obj} db={db} u={u} mine state={unitState(u, true)} onTap={() => tapUnit(u, true)} onInspect={() => { dragRef.current = null; setDrag(null); setSheet({ kind: 'unit', u, mine: true }) }} attacking={attackerObjs.has(u.obj)} onDragStart={free && idx.attack.has(u.obj) ? startDrag(u) : undefined} />)}</Row>
          <div className="flex items-center justify-between px-2">
            <Defences db={db} shields={myArea?.shields ?? 0} base={myArea?.base[0]} side={my.side} target={false}
              onBase={() => tapBase(myArea?.base[0], true)}
              baseState={myArea?.base[0] && (boardPickable.has(myArea.base[0].obj) ? 'target' : idx.activate.has(myArea.base[0].obj) && free ? 'ready' : undefined)} />
            <div className="flex items-center gap-3 text-[11px] text-muted">
              <DeckPile count={my.deck} side={my.side} />
              <button onClick={() => setSheet({ kind: 'trash', who: me })} className="flex flex-col items-center leading-tight" aria-label={`Trash, ${my.trash.length} cards`}>
                <span className="relative block h-[34px] w-[26px]">{my.trash.length ? <Face db={db} c={my.trash[my.trash.length - 1]} className="w-[26px] opacity-80" /> : <span className="block aspect-[63/88] w-[26px] rounded-[5px] border border-dashed border-white/15" />}</span>
                <span className="text-[10px]">Trash {my.trash.length}</span>
              </button>
              <Gems p={my} charge={view.active === my.side ? view.turn : -1} />
            </div>
          </div>
        </section>
        {extra && <div className="flex flex-col gap-1.5 px-3 pt-2">{extra}</div>}
        <div className="min-h-4 flex-1 landscape:min-h-1" />
      </div>

      <div className="relative flex flex-col landscape:w-[300px] landscape:justify-end">
        {tray && !sheet && <div className="gb-rise gb-panel absolute inset-x-2 bottom-full z-[48] mb-1 border-l-[3px] border-fin bg-[#262d37] p-3 shadow-[0_-8px_30px_#000a] landscape:relative landscape:inset-auto landscape:bottom-auto landscape:mx-2 landscape:mb-2 landscape:max-h-[60dvh] landscape:overflow-y-auto">{tray}</div>}
        <section ref={handRef} aria-label={`Your hand, ${hand.length} cards`} className={`gb-noscroll relative h-[126px] px-3 pt-3 landscape:h-[112px] ${handFits ? 'gb-handfit overflow-visible' : 'overflow-x-auto'}`}>
          <div className="mx-auto flex w-max items-end pb-1">
            {hand.map(([obj, number], i) => {
              const c = db.get(number)
              const ok = idx.play.has(obj) || idx.pair.has(obj) || idx.playFor.has(obj)
              const pickable = picking && idx.picks.has(obj)
              const n = hand.length, mid = (n - 1) / 2, rot = (i - mid) * Math.min(6, 30 / n), lift = Math.min(12, Math.abs(i - mid) * (n > 7 ? 1.5 : 3))
              return (
                <button key={obj} type="button" onClick={() => { if (swallowClick.current || handHoldFired()) return; if (readOnly) setSheet({ kind: 'card', number }); else if (pickable) send(idx.picks.get(obj)!); else setSheet({ kind: 'hand', obj, number }) }}
                  {...holdHand(obj, number)} onContextMenu={e => e.preventDefault()}
                  onPointerDown={e => { holdHand(obj, number).onPointerDown(e); if (free && ok) startHandDrag(obj, number)(e) }}
                  aria-label={`${c?.name ?? number}${ok ? ', can play. Drag it up to play' : ''}`}
                  className={`relative w-[66px] shrink-0 transition-[transform,opacity,margin] duration-200 active:-translate-y-3 landscape:w-[58px] ${free && ok ? 'gb-handdrag' : ''} ${handDragging?.obj === obj ? 'opacity-25' : ''}`}
                  style={{ transform: `rotate(${rot}deg) translateY(${lift}px)`, zIndex: i, marginLeft: i ? -handOverlap : 0 }}>
                  <span data-hand={obj} className={`gb-draw relative block aspect-[63/88] rounded-[7px] ${ok || pickable ? 'gb-ready' : ''}`} style={{ boxShadow: ok || pickable ? undefined : '0 4px 12px #000a', animationDelay: `${drawDelay(obj)}ms` }}>
                    <Art card={c} cardId={number} />
                    {c?.cost != null && <span className="absolute -left-1 -top-1 grid h-5 w-5 place-items-center rounded-full border border-white/40 bg-[#0b0f1d] font-display text-[11px] font-bold">{c.cost}</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
        {readOnly ? controls : <div className="flex items-center gap-2 px-3 pt-1" style={{ paddingBottom: 'calc(0.5rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
          <button className="grid h-11 w-11 place-items-center rounded-full bg-white/5" onClick={() => setSheet({ kind: 'log' })} aria-label="Game log">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h10" /></svg></button>
          {undo && <button className="flex h-11 items-center gap-1.5 rounded-full bg-white/5 px-4 text-sm disabled:opacity-40" disabled={!undo.enabled} onClick={() => (undo.steps && undo.steps.length > 1 && undo.runTo ? setSheet({ kind: 'undo' }) : (fxQuiet.current = true, undo.run()))}>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>{undo.label}</button>}
          <div className="ml-auto flex flex-col items-end gap-0.5">
            {confirmEnd && <span className="gb-rise text-[11px] font-bold text-[#ff8a5a]">{readyAttackers} unit{readyAttackers === 1 ? '' : 's'} can still attack</span>}
            {free && lethal && !confirmEnd && <span className="gb-rise gb-lethal text-[11px] font-black tracking-wide text-[#ff5a45]">Possible lethal: attack!</span>}
            {free && nothingToDo && !lethal && !confirmEnd && <span className="gb-rise text-[10px] font-semibold text-fin">Nothing left to do</span>}
            <button className={`btn-primary gb-plate h-12 px-7 font-display text-base font-bold tracking-wide disabled:opacity-40 ${free && nothingToDo ? 'gb-ready' : ''}`} disabled={!idx.end} onClick={endTurn}>{confirmEnd ? 'Tap again to end' : 'End turn'}</button>
          </div>
        </div>}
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
        {sheet?.kind === 'undo' && undo?.steps && undo.runTo && (<>
          <b className="font-display">Go back to before…</b>
          <p className="-mt-2 text-xs text-muted">Your last {undo.steps.length} moves. Moves that drew or showed a hidden card can't be undone.</p>
          <ol className="flex flex-col gap-2">
            {undo.steps.map((l, i) => ({ l, i })).reverse().map(({ l, i }, k) => (
              <li key={i}>
                <button className="flex w-full items-center gap-3 rounded-xl border border-white/10 px-3 py-3 text-left text-sm active:bg-white/5" onClick={() => { fxQuiet.current = true; undo.runTo!(i); close() }}>
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/10 font-display text-xs font-bold">{k + 1}</span>
                  <span className="flex-1">{l}</span>
                  <span className="text-xs text-muted">{k === 0 ? 'Last move' : `${k + 1} moves back`}</span>
                </button>
              </li>
            ))}
          </ol>
        </>)}
        {sheet?.kind === 'log' && (
          <ol className="flex flex-col gap-1 text-sm">{log.map((l, i) => <li key={i} className="text-[#c9d0e4]">{l}</li>)}</ol>
        )}
        {sheet?.kind === 'assist' && (<>
          <b className="font-display">Sound and vibration</b>
          {([['sound', 'Sound effects'], ['haptics', 'Vibration (Android)']] as const).map(([k, label]) => (
            <label key={k} className="flex items-center gap-3 rounded-xl border border-white/10 px-3 py-2.5">
              <span className="flex-1 text-sm">{label}</span>
              <input type="checkbox" checked={feel[k]} onChange={e => { setFeel({ ...feel, [k]: e.target.checked }); if (k === 'sound' && e.target.checked) setTimeout(sfx.tap, 0) }} className="h-6 w-6 accent-[var(--color-fin)]" />
            </label>
          ))}
          <b className="font-display">Auto-skip</b>
          <p className="-mt-2 text-xs text-muted">Let the game answer for you when there's nothing to decide.</p>
          {([
            ['skipNoResponse', "Skip responses when I can't respond", 'Passes the response step when you have no 【Action】 card or ability to use.'],
            ['skipAllResponses', 'Always skip responses', "Never stop for the response step, even when you could respond. Fastest, but you can't counter."],
            ['autoForced', 'Pick forced choices', 'When a card has only one legal choice, pick it for me.'],
            ['autoEndTurn', "End my turn when I can't do anything", 'Ends the turn by itself when you have nothing left to play or attack with.'],
          ] as [keyof Assist, string, string][]).map(([k, label, help]) => (
            <label key={k} className="flex items-start gap-3 rounded-xl border border-white/10 px-3 py-2.5">
              <span className="flex-1 text-sm">{label}<span className="block text-xs text-muted">{help}</span></span>
              <input type="checkbox" checked={assist[k]} onChange={e => setAssist({ ...assist, [k]: e.target.checked })} className="mt-1 h-6 w-6 accent-[var(--color-fin)]" />
            </label>
          ))}
        </>)}
        {sheet?.kind === 'menu' && (<>
          <b className="font-display">Menu</b>
          <button className="btn-ghost h-11" onClick={() => setSheet({ kind: 'log' })}>Game log</button>
          <button className="btn-ghost h-11" onClick={() => setSheet({ kind: 'assist' })}>Sound and auto-skip</button>
          <button className="h-11 rounded-xl bg-bad/15 text-bad" onClick={() => { if (!confirm('Concede this game? It counts as a loss.')) return; const c = actions.find(a => a.act === 'Concede'); if (c) send(c); close() }}>Concede</button>
          <button className="btn-ghost h-11" onClick={onLeave}>Leave game</button>
        </>)}
      </Sheet>
    </div>
  )
}
