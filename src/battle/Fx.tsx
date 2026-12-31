import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { GameState } from './types'

type R = { x: number; y: number; w: number; h: number }
type Fx =
  | { id: number; kind: 'beam'; from: R; to: R; mine: boolean }
  | { id: number; kind: 'num'; at: R; text: string; good: boolean }
  | { id: number; kind: 'boom'; at: R }
  | { id: number; kind: 'shatter'; at: R }

const center = (r: R) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
let nextId = 1

// Watches the game state and plays effects for what changed: attacks, damage, destroyed units, broken shields.
// Units carry data-uid; shield areas carry data-fx="def-0" / "def-1".
export function FxLayer({ s, root, me }: { s: GameState; root: RefObject<HTMLElement | null>; me: number }) {
  const [fx, setFx] = useState<Fx[]>([])
  const rects = useRef(new Map<string, R>())
  const prev = useRef<GameState | null>(null)

  const rectOf = (sel: string): R | null => {
    const el = root.current?.querySelector(sel)
    if (!el) return null
    const b = el.getBoundingClientRect()
    return { x: b.left, y: b.top, w: b.width, h: b.height }
  }

  // remember where every unit was, so destroyed ones can explode in place
  useLayoutEffect(() => {
    const p = prev.current
    const add: Fx[] = []
    if (p && p.version !== s.version) {
      for (const side of [0, 1] as const) {
        const before = p.players[side], now = s.players[side]
        for (const u of before.units) {
          const cur = now.units.find(x => x.uid === u.uid)
          const at = rects.current.get(u.uid)
          if (!cur) { if (at) add.push({ id: nextId++, kind: 'boom', at }); continue }
          const r = rectOf(`[data-uid="${u.uid}"]`) ?? at
          if (r && cur.damage > u.damage) add.push({ id: nextId++, kind: 'num', at: r, text: `−${cur.damage - u.damage}`, good: false })
          if (r && cur.damage < u.damage) add.push({ id: nextId++, kind: 'num', at: r, text: `+${u.damage - cur.damage}`, good: true })
        }
        const lostShields = before.shields.length - now.shields.length
        const baseGone = !!before.base && !now.base
        const baseHit = before.base && now.base && now.base.damage > before.base.damage
        const def = rectOf(`[data-fx="def-${side}"]`)
        if (def && (lostShields > 0 || baseGone)) add.push({ id: nextId++, kind: 'shatter', at: def })
        if (def && baseHit) add.push({ id: nextId++, kind: 'num', at: def, text: `−${now.base!.damage - before.base!.damage}`, good: false })
      }
      // a new attack: beam from attacker to its target
      if (s.battle && (!p.battle || p.battle.attacker !== s.battle.attacker || JSON.stringify(p.battle.target) !== JSON.stringify(s.battle.target))) {
        const from = rectOf(`[data-uid="${s.battle.attacker}"]`)
        const t = s.battle.target
        const to = t.kind === 'unit' ? rectOf(`[data-uid="${t.uid}"]`) : rectOf(`[data-fx="def-${s.battle.attackerOwner === 0 ? 1 : 0}"]`)
        if (from && to) add.push({ id: nextId++, kind: 'beam', from, to, mine: s.battle.attackerOwner === me })
      }
    }
    prev.current = s
    const m = new Map<string, R>()
    root.current?.querySelectorAll<HTMLElement>('[data-uid]').forEach(el => {
      const b = el.getBoundingClientRect()
      m.set(el.dataset.uid!, { x: b.left, y: b.top, w: b.width, h: b.height })
    })
    rects.current = m
    if (add.length) {
      setFx(f => [...f, ...add].slice(-40))
      // each effect clears itself once it has played
      const ids = new Set(add.map(x => x.id))
      setTimeout(() => setFx(f => f.filter(x => !ids.has(x.id))), 1300)
    }
  }, [s, me, root])

  return (
    <div className="pointer-events-none fixed inset-0 z-[45] overflow-hidden" aria-hidden>
      {fx.map(f => <One key={f.id} f={f} />)}
    </div>
  )
}

function One({ f }: { f: Fx }) {
  if (f.kind === 'beam') {
    const a = center(f.from), b = center(f.to)
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    const col = f.mine ? '#f2c230' : '#c9a6ff'
    return (
      <>
        <svg className="absolute inset-0 h-full w-full">
          <defs>
            <linearGradient id={`g${f.id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor={col} stopOpacity=".2" /><stop offset="1" stopColor="#fff" />
            </linearGradient>
          </defs>
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={col} strokeWidth="10" strokeLinecap="round" opacity=".25"
            className="gb-beam-line" style={{ strokeDasharray: len, ['--len' as string]: len }} />
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={`url(#g${f.id})`} strokeWidth="3.5" strokeLinecap="round"
            className="gb-beam-line" style={{ strokeDasharray: len, ['--len' as string]: len }} />
        </svg>
        <span className="gb-impact absolute block h-16 w-16 rounded-full border-4" style={{ left: b.x, top: b.y, borderColor: col, boxShadow: `0 0 24px ${col}` }} />
      </>
    )
  }
  if (f.kind === 'num') {
    const c = center(f.at)
    return <span className={`gb-float absolute font-display text-2xl font-bold ${f.good ? 'text-ok' : 'text-[#ff6b5a]'}`}
      style={{ left: c.x, top: f.at.y + 4, textShadow: '0 2px 0 #000, 0 0 12px #000' }}>{f.text}</span>
  }
  if (f.kind === 'boom') {
    const c = center(f.at)
    return (
      <>
        <span className="gb-flash absolute block rounded-full" style={{ left: c.x, top: c.y, width: f.at.w * 1.6, height: f.at.w * 1.6, background: 'radial-gradient(circle,#fff 0,#ffd27a 30%,#ff6b3a 55%,transparent 70%)' }} />
        {Array.from({ length: 14 }, (_, i) => {
          const ang = (i / 14) * Math.PI * 2 + (i % 3) * 0.3, dist = 34 + (i % 4) * 14
          return <span key={i} className="gb-spark absolute block h-1.5 w-1.5 rounded-full"
            style={{ left: c.x, top: c.y, background: i % 2 ? '#ffd27a' : '#ff7a4a', boxShadow: '0 0 6px #ffb04a', ['--dx' as string]: `${Math.cos(ang) * dist}px`, ['--dy' as string]: `${Math.sin(ang) * dist}px`, animationDelay: `${(i % 3) * 30}ms` }} />
        })}
      </>
    )
  }
  const c = center(f.at)
  return (
    <>
      {Array.from({ length: 10 }, (_, i) => {
        const ang = (i / 10) * Math.PI * 2, dist = 30 + (i % 3) * 18
        return <span key={i} className="gb-shard absolute block h-3 w-2"
          style={{ left: c.x, top: c.y, background: 'linear-gradient(135deg,#9fb2ff,#3b4780)', clipPath: 'polygon(50% 0,100% 100%,0 70%)', ['--dx' as string]: `${Math.cos(ang) * dist}px`, ['--dy' as string]: `${Math.sin(ang) * dist}px`, ['--rot' as string]: `${(i % 2 ? 1 : -1) * (120 + i * 20)}deg` }} />
      })}
    </>
  )
}
