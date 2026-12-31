// AI for the engine: tries each legal move on a copy of the game, plays the battle out with plain answers,
// and keeps the move that leaves the best board. It works for every card because the engine runs the card text.
import type { Match } from './client'
import type { Action, View } from './types'

export type Difficulty = 'easy' | 'normal' | 'hard'

function score(v: View, me: number): number {
  const p = v.players[me], o = v.players[1 - me]
  if (v.outcome) return v.outcome.winners.includes(me) ? 10_000 : -10_000
  const unit = (c: { ap: number; hp: number; damage: number; rested: boolean; pilot: unknown }) => c.ap * 1.2 + (c.hp - c.damage) + (c.pilot ? 1 : 0) + 2
  const side = (pl: typeof p, i: number) => {
    const area = v.areas[pl.side]
    const base = area?.base[0]
    return pl.battle.reduce((n, c) => n + unit(c), 0) + (area?.shields ?? 0) * 5 + (base ? 3 + base.hp - base.damage : 0) + pl.hand.count * 1.5 + pl.level * 0.8 + (i === me ? 0 : 0)
  }
  return side(p, me) - side(o, 1 - me)
}

// plain answers for whoever is asked while we look ahead: no blocks, no responses, take optional effects
function plain(acts: Action[]): Action | undefined {
  const by = (f: (a: Action) => boolean) => acts.find(f)
  return by(a => a.act === 'Pass') ?? by(a => typeof a.act === 'object' && 'Pick' in a.act && a.act.Pick === 'Yes')
    ?? by(a => a.act === 'Done') ?? by(a => typeof a.act === 'object' && 'Pick' in a.act)
}

function settle(m: Match, me: number, steps = 40) {
  for (let i = 0; i < steps; i++) {
    const v = m.view(me)
    if (v.outcome || !v.ask) return
    // stop when someone is back in their main phase
    if (v.ask.why === 'Main') return
    const acts = [...m.actions(0), ...m.actions(1)].filter(a => a.act !== 'Concede')
    const a = plain(acts)
    if (!a) return
    try { m.apply(a) } catch { return }
  }
}

export function chooseAction(m: Match, me: number, level: Difficulty, rand: () => number = Math.random): Action | null {
  const acts = m.actions(me).filter(a => a.act !== 'Concede')
  if (!acts.length) return null
  if (acts.length === 1) return acts[0]
  const v = m.view(me)
  // fixed answers for the opening questions
  if (v.ask?.why === 'Redraw') {
    const cheap = v.players[me].hand.own.length
    return acts.find(a => typeof a.act === 'object' && 'Pick' in a.act && a.act.Pick === (cheap >= 5 ? 'No' : 'Yes')) ?? acts[0]
  }
  if (v.ask?.why === 'GoFirst') return acts.find(a => typeof a.act === 'object' && 'Pick' in a.act) ?? acts[0]
  const base = score(v, me)
  const rated = acts.map(a => {
    const f = m.fork()
    try {
      f.apply(a)
      // ending the turn is judged on the board as it is
      if (a.act !== 'EndMain') settle(f, me)
      return { a, s: score(f.view(me), me) - base }
    } catch { return { a, s: -1e9 } } finally { f.free() }
  })
  // ending the turn should win ties so the AI doesn't loop on moves that change nothing
  for (const r of rated) if (r.a.act === 'EndMain' || r.a.act === 'Pass' || r.a.act === 'Done') r.s += 0.01
  rated.sort((x, y) => y.s - x.s)
  if (level === 'easy') return rated[Math.min(rated.length - 1, Math.floor(rand() * 3))].a
  if (level === 'normal' && rand() < 0.1 && rated.length > 1) return rated[1].a
  return rated[0].a
}
