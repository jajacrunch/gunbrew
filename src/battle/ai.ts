// Simple AI opponent: plays from card stats and keywords. It can't read special card text, so it skips those prompts.
import { canAttack, canPlay, isLinked, MAX_UNITS, other, targetsFor, unitKeywords, unitStats, type CardDb } from './engine'
import { canPairAsPilot, meetsLink } from './cardText'
import type { Action, GameState, PlayerId, UnitInPlay } from './types'

export type Difficulty = 'easy' | 'normal' | 'hard'

const value = (db: CardDb, u: UnitInPlay) => { const s = unitStats(db, u); return s.ap + s.hp - u.damage }

export function aiAction(db: CardDb, s: GameState, me: PlayerId, level: Difficulty): Action | null {
  if (s.phase === 'over') return null
  const p = s.players[me], opp = s.players[other(me)]
  const pend = s.pending

  if (s.phase === 'setup') {
    if (p.redrawDone) return null
    const early = p.hand.filter(id => db.get(id)?.type === 'unit' && (db.get(id)?.level ?? 9) <= 3).length
    return { type: 'redraw', player: me, redraw: early === 0 }
  }

  if (pend) {
    if (!('player' in pend) || pend.player !== me) return null
    switch (pend.kind) {
      case 'block': {
        if (level === 'easy') return { type: 'block', player: me, uid: null }
        const att = s.players[other(me)].units.find(u => u.uid === pend.battle.attacker)
        if (!att) return { type: 'block', player: me, uid: null }
        const ap = unitStats(db, att).ap
        const lethal = pend.battle.target.kind === 'player' && !p.base && p.shields.length === 0
        const cands = p.units.filter(u => !u.rested && unitKeywords(db, u).blocker && !(pend.battle.target.kind === 'unit' && pend.battle.target.uid === u.uid))
        // block if it survives, or if not blocking loses the game
        const survivor = cands.find(u => unitStats(db, u).hp - u.damage > ap)
        const pick = survivor ?? (lethal || (level === 'hard' && !p.base && p.shields.length <= 1) ? cands[0] : undefined)
        return { type: 'block', player: me, uid: pick?.uid ?? null }
      }
      case 'action': return { type: 'pass', player: me }
      case 'burst': return { type: 'burst', player: me, use: true }
      case 'effect': return { type: 'effectDone', player: me }
      case 'choose': {
        const st = pend.step
        if (st.kind === 'mayDiscard') {
          // worth it when the hand is big enough to spare a card
          if (p.hand.length < 3) return { type: 'choose', player: me, handIndexes: [] }
          const order = p.hand.map((id, i) => ({ i, lv: db.get(id)?.level ?? 0 })).sort((a, b) => b.lv - a.lv)
          return { type: 'choose', player: me, handIndexes: order.slice(0, st.n).map(x => x.i) }
        }
        if (st.kind === 'discard') {
          const order = p.hand.map((id, i) => ({ i, lv: db.get(id)?.level ?? 0 })).sort((a, b) => b.lv - a.lv)
          return { type: 'choose', player: me, handIndexes: order.slice(0, st.n).map(x => x.i) }
        }
        if (st.kind !== 'target') return { type: 'choose', player: me }
        // hurt their best units, help ours
        const good = st.action.kind === 'recover' || st.action.kind === 'setActive' || st.action.kind === 'keyword' || (st.action.kind === 'ap' && st.action.n > 0)
        const cands = targetsFor(db, s, me, st)
          .map(u => ({ u, mine: p.units.includes(u), v: value(db, u) }))
          .filter(x => (good ? x.mine : !x.mine) || st.side !== 'any')
          .sort((a, b) => b.v - a.v)
        const n = Math.max(Math.min(st.min, cands.length), Math.min(st.max, cands.length))
        return { type: 'choose', player: me, uids: cands.slice(0, n).map(x => x.u.uid) }
      }
      case 'discard': {
        let worst = 0
        p.hand.forEach((id, i) => { if ((db.get(id)?.level ?? 0) > (db.get(p.hand[worst])?.level ?? 0)) worst = i })
        return { type: 'discard', player: me, handIndex: worst }
      }
      default: return null
    }
  }

  if (s.active !== me || s.battle) return null

  // 1. pilots onto units without one, Link first
  const pilots = p.hand.map((id, i) => ({ id, i })).filter(x => canPairAsPilot(db.get(x.id)) && db.get(x.id)?.type === 'pilot' && canPlay(db, p, x.id))
  for (const pl of pilots) {
    const open = p.units.filter(u => !u.pilotId)
    const best = open.find(u => meetsLink(db.get(u.cardId), db.get(pl.id))) ?? open.sort((a, b) => value(db, b) - value(db, a))[0]
    if (best) return { type: 'pair', player: me, handIndex: pl.i, unitUid: best.uid }
  }

  // 2. strongest unit we can afford
  const units = p.hand.map((id, i) => ({ id, i, c: db.get(id) })).filter(x => x.c?.type === 'unit' && canPlay(db, p, x.id))
    .sort((a, b) => (b.c!.ap ?? 0) + (b.c!.hp ?? 0) - ((a.c!.ap ?? 0) + (a.c!.hp ?? 0)))
  if (units.length) {
    const pick = units[0]
    if (p.units.length < MAX_UNITS) return { type: 'deploy', player: me, handIndex: pick.i }
    const weakest = [...p.units].sort((a, b) => value(db, a) - value(db, b))[0]
    if (weakest && (pick.c!.ap ?? 0) + (pick.c!.hp ?? 0) > value(db, weakest)) return { type: 'deploy', player: me, handIndex: pick.i, replaceUid: weakest.uid }
  }

  // 3. a Base if we only have the EX Base or none
  if (!p.base || p.base.cardId === 'EX') {
    const bi = p.hand.findIndex(id => db.get(id)?.type === 'base' && canPlay(db, p, id))
    if (bi >= 0 && level !== 'easy') return { type: 'base', player: me, handIndex: bi }
  }

  // 4. attacks
  const ready = p.units.filter(u => canAttack(db, s, u)).sort((a, b) => unitStats(db, b).ap - unitStats(db, a).ap)
  const oppBlockers = opp.units.filter(u => !u.rested && unitKeywords(db, u).blocker)
  for (const u of ready) {
    const me_ = unitStats(db, u), hpLeft = me_.hp - u.damage
    // a rested enemy we can destroy and survive
    const kill = opp.units.filter(t => t.rested).find(t => {
      const ts = unitStats(db, t)
      return ts.hp - t.damage <= me_.ap && (ts.ap < hpLeft || unitKeywords(db, u).firstStrike)
    })
    if (kill && level !== 'easy') return { type: 'attack', player: me, uid: u.uid, target: { kind: 'unit', uid: kill.uid } }
    const lethal = !opp.base && opp.shields.length === 0
    const wouldDie = !unitKeywords(db, u).highManeuver && oppBlockers.some(b => unitStats(db, b).ap >= hpLeft)
    if (lethal || level === 'easy' || !wouldDie || (level === 'hard' && isLinked(db, u)))
      return { type: 'attack', player: me, uid: u.uid, target: { kind: 'player' } }
  }
  return { type: 'endTurn', player: me }
}
