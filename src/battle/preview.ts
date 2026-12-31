// Plain-language outcome of an attack, shown before you confirm it
import { other, unitKeywords, unitStats, type CardDb } from './engine'
import type { GameState, PlayerId, Target, UnitInPlay } from './types'

export function attackPreview(db: CardDb, s: GameState, attacker: UnitInPlay, owner: PlayerId, t: Target): string {
  const { ap, hp } = unitStats(db, attacker)
  const left = hp - attacker.damage
  const opp = s.players[other(owner)]
  if (t.kind === 'player') {
    if (opp.base) {
      const bhp = (opp.base.cardId === 'EX' ? 3 : db.get(opp.base.cardId)?.hp ?? 0) - opp.base.damage
      return ap >= bhp ? `Their Base takes ${ap} and is destroyed. Extra damage doesn't go to a shield.` : `Their Base takes ${ap} (${bhp - ap} HP left).`
    }
    if (opp.shields.length === 0) return 'They have no shields left: this wins the game.'
    const n = unitKeywords(db, attacker).suppression ? Math.min(2, opp.shields.length) : 1
    return `No Base, so ${n === 2 ? 'their top 2 shields are' : 'their top shield is'} destroyed. They may use a Burst.`
  }
  const target = opp.units.find(u => u.uid === t.uid)
  if (!target) return ''
  return fight(db, ap, left, unitKeywords(db, attacker).firstStrike, target)
}

export function fight(db: CardDb, ap: number, left: number, firstStrike: boolean, target: UnitInPlay): string {
  const ts = unitStats(db, target)
  const tLeft = ts.hp - target.damage
  const name = db.get(target.cardId)?.name ?? 'It'
  const kills = ap >= tLeft
  const takes = kills && firstStrike ? 0 : ts.ap
  const a = kills ? `${name} takes ${ap} and is destroyed.` : `${name} takes ${ap} (${tLeft - ap} HP left).`
  const b = takes === 0 ? 'You take no damage.' : takes >= left ? `You take ${takes} and are destroyed.` : `You take ${takes} (${left - takes} HP left).`
  return `${a} ${b}`
}
