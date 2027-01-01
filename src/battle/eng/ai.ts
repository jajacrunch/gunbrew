// AI for the engine: tries each legal move on a copy of the game, plays out what follows, and keeps the move
// that leaves the best board. It works for every card because the engine runs the card text.
//   easy:   often plays a random legal move, never blocks, doesn't aim its effects
//   normal: best move right now, aims effects and blocks sensibly, sometimes slips
//   hard:   also plays out the rest of its turn and your next turn before deciding
import type { Match } from './client'
import type { Action, CardV, View } from './types'

export type Difficulty = 'easy' | 'normal' | 'hard'

const isPick = (a: Action) => typeof a.act === 'object' && a.act !== null && 'Pick' in a.act
const pickIs = (a: Action, v: unknown) => isPick(a) && (a.act as { Pick: unknown }).Pick === v

export function score(v: View, me: number): number {
  if (v.outcome) return v.outcome.winners.includes(me) ? 100_000 : -100_000
  const side = (i: number) => {
    const pl = v.players[i], foe = v.players[1 - i]
    const area = v.areas.find(a => a.side === pl.side)
    const shields = area?.shields ?? 0, base = area?.base[0]
    // on the other player's turn, rested units are open to attack
    const exposed = v.active !== pl.side
    const foeAp = foe.battle.filter(u => !u.rested).map(u => u.ap)
    const unit = (u: CardV) => {
      const hp = u.hp - u.damage
      let val = u.ap * 1.3 + hp + (u.pilot ? 1.5 : 0) + 2.5
      if (exposed && u.rested && foeAp.some(ap => ap >= hp)) val *= 0.55
      return val
    }
    let s = pl.battle.reduce((n, u) => n + unit(u), 0)
    s += shields * 5.5 + (base ? 3 + (base.hp - base.damage) * 0.8 : 0)
    // nothing left between you and a loss
    if (shields === 0 && !base) s -= exposed && foeAp.length ? 40 : 18
    s += pl.hand.count * 1.3 + pl.level * 0.7 + pl.resources.filter(r => !r.rested).length * 0.1
    return s
  }
  return side(me) - side(1 - me)
}

// quick answers used while looking ahead: no responses, take optional effects
function plain(acts: Action[]): Action | undefined {
  const by = (f: (a: Action) => boolean) => acts.find(f)
  return by(a => a.act === 'Pass') ?? by(a => pickIs(a, 'Yes')) ?? by(a => a.act === 'Done') ?? by(isPick)
}

// the player being asked picks the option that scores best for them, one step deep (targets, blocks, bursts)
function bestPick(m: Match, who: number, acts: Action[]): Action | undefined {
  const opts = acts.filter(a => isPick(a) || a.act === 'Done').slice(0, 8)
  if (opts.length <= 1) return opts[0] ?? plain(acts)
  let best: Action | undefined, bs = -Infinity
  for (const a of opts) {
    const f = m.fork()
    try { f.apply(a); settle(f, who, false, 20); const s = score(f.view(who), who); if (s > bs) { bs = s; best = a } } catch { /* skip */ } finally { f.free() }
  }
  return best ?? plain(acts)
}

// play out the open questions until someone is back in their main phase
function settle(m: Match, me: number, smart: boolean, steps = 40) {
  for (let i = 0; i < steps; i++) {
    const v = m.view(me)
    if (v.outcome || !v.ask || v.ask.why === 'Main') return
    const who = v.ask.player
    const acts = m.actions(who).filter(a => a.act !== 'Concede')
    if (!acts.length) return
    const a = smart && v.ask.why !== 'Action' ? bestPick(m, who, acts) : plain(acts)
    if (!a) return
    try { m.apply(a) } catch { return }
  }
}

function rate(m: Match, me: number, acts: Action[], smart: boolean) {
  const base = score(m.view(me), me)
  const rated = acts.map(a => {
    const f = m.fork()
    try {
      f.apply(a)
      // ending the turn is judged on the board as it is
      if (a.act !== 'EndMain') settle(f, me, smart)
      return { a, s: score(f.view(me), me) - base }
    } catch { return { a, s: -1e9 } } finally { f.free() }
  })
  // ending the turn wins ties so the AI doesn't loop on moves that change nothing
  for (const r of rated) if (r.a.act === 'EndMain' || r.a.act === 'Pass' || r.a.act === 'Done') r.s += 0.01
  return rated.sort((x, y) => y.s - x.s)
}

// normal-strength play for both sides, until `me` is back in their own main phase on a later turn
function playOut(m: Match, me: number, maxSteps = 90) {
  const startTurn = m.view(me).turn
  for (let i = 0; i < maxSteps; i++) {
    const v = m.view(me)
    if (v.outcome || !v.ask) return
    if (v.turn > startTurn && v.ask.why === 'Main' && v.ask.player === me) return
    const who = v.ask.player
    const acts = m.actions(who).filter(a => a.act !== 'Concede')
    if (!acts.length) return
    // quick greedy play: good enough to see what the reply looks like, and fast
    const a = v.ask.why === 'Main' ? rate(m, who, acts, false)[0].a : plain(acts)
    if (!a) return
    try { m.apply(a) } catch { return }
  }
}

function decide(m: Match, me: number, level: Difficulty, rand: () => number): Action | null {
  const acts = m.actions(me).filter(a => a.act !== 'Concede')
  if (!acts.length) return null
  if (acts.length === 1) return acts[0]
  const v = m.view(me)
  const why = v.ask?.why
  if (why === 'Redraw') return acts.find(a => pickIs(a, 'No')) ?? acts[0]
  if (why === 'GoFirst') return acts.find(a => pickIs(a, 'Yes')) ?? acts[0]

  if (level === 'easy') {
    if (why === 'Block') return acts.find(a => a.act === 'Done') ?? acts[0]
    if (why === 'Action') return acts.find(a => a.act === 'Pass') ?? acts[0]
    if (why !== 'Main') return rand() < 0.5 ? acts[Math.floor(rand() * acts.length)] : plain(acts) ?? acts[0]
    const rated = rate(m, me, acts, false)
    if (rand() < 0.35) return acts[Math.floor(rand() * acts.length)]
    return rated[Math.floor(rand() * Math.max(1, Math.ceil(rated.length / 2)))].a
  }

  // targets, blocks and bursts: pick the answer that works out best
  if (why !== 'Main' && why !== 'Action') return bestPick(m, me, acts) ?? acts[0]

  const rated = rate(m, me, acts, true)
  if (level === 'normal') return rand() < 0.08 && rated.length > 1 && rated[1].s > rated[0].s - 3 ? rated[1].a : rated[0].a

  // hard: for the strongest few moves, play out the rest of this turn and the opponent's reply
  if (why !== 'Main') return rated[0].a
  const shortlist = rated.slice(0, 4)
  const end = rated.find(r => r.a.act === 'EndMain')
  if (end && !shortlist.includes(end)) shortlist.push(end)
  let best = rated[0].a, bs = -Infinity
  const t0 = Date.now()
  for (const r of shortlist) {
    // keep each move under about a second on a phone
    if (Date.now() - t0 > 700 && bs > -Infinity) break
    const f = m.fork()
    try {
      f.apply(r.a)
      playOut(f, me)
      const s = score(f.view(me), me) + r.s * 0.25
      if (s > bs) { bs = s; best = r.a }
    } catch { /* skip */ } finally { f.free() }
  }
  return best
}

export function chooseAction(m: Match, me: number, level: Difficulty, rand: () => number = Math.random): Action | null {
  return decide(m, me, level, rand)
}
