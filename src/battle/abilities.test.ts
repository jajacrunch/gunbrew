import { describe, it, expect } from 'vitest'
import type { Card } from '../lib/types'
import { apply, canAttack, newGame, unitKeywords, unitStats, type CardDb } from './engine'
import { drawAllowance, parseEffect } from './effects'
import type { Action, GameState } from './types'

const u = (id: string, ap: number, hp: number, effect = '', extra: Partial<Card> = {}): Card =>
  ({ id, name: id, colour: 'green', type: 'unit', cost: 1, level: 1, set: 'T', imageUrl: '', effect, ap, hp, ...extra })
const db: CardDb = new Map([
  u('SMALL', 2, 2), u('ZAKU', 1, 2, '【Attack】This Unit gets AP+2 during this turn.'),
  u('LINKBOOST', 2, 2, '【During Link】This Unit gets AP+2.\n【During Link】【Attack】Draw 1.', { link: '[Amuro Ray]' }),
  u('PAIRBREACH', 2, 2, '【During Pair】This Unit gains <Breach 2>.'),
  u('IFHURT', 2, 3, '【Attack】If this Unit is damaged, draw 1.'),
  u('MASS', 2, 2, '【Deploy】Deal 1 damage to all enemy Units that are Lv.2 or lower.'),
  u('FREEZER', 2, 2, "【Deploy】Choose 1 rested enemy Unit. Rest it. It won't be set as active during the start phase of your opponent's next turn."),
  u('LOOTER', 2, 2, '【Deploy】You may discard 1. If you do, draw 2.'),
  u('GIVER', 2, 2, '【Deploy】Choose 1 of your other Units. It gains <High-Maneuver> during this turn.'),
  u('WEIRD', 2, 2, '【Deploy】Look at the top 3 cards of your deck. Return the remaining cards randomly to the bottom of your deck.'),
  { id: 'AMURO', name: 'Amuro Ray', colour: 'green', type: 'pilot', cost: 1, level: 1, set: 'T', imageUrl: '', effect: '', ap: 1, hp: 1 },
  { id: 'DRAWBASE', name: 'Draw Base', colour: 'green', type: 'base', cost: 1, level: 1, set: 'T', imageUrl: '', hp: 5, effect: '【Activate･Main】【Once per Turn】Rest this Base：Draw 1.' },
  { id: 'R', name: 'Resource', colour: null, type: 'resource', cost: null, level: null, set: 'R', imageUrl: '' },
].map(c => [c.id, c as Card]))

const deck = (name: string) => ({ name, main: Array(50).fill('SMALL'), resources: Array(10).fill('R') })
function board(mine: string[], theirs: string[] = [], hand: string[] = []): GameState {
  let s = newGame(db, deck('A'), deck('B'), 1, 0)
  s = apply(db, s, { type: 'redraw', player: 0, redraw: false })
  s = apply(db, s, { type: 'redraw', player: 1, redraw: false })
  s.players[0].units = mine.map((c, i) => ({ uid: `m${i}`, cardId: c, rested: false, damage: 0, deployedTurn: 0, apMod: 0 }))
  s.players[1].units = theirs.map((c, i) => ({ uid: `t${i}`, cardId: c, rested: true, damage: 0, deployedTurn: 0, apMod: 0 }))
  s.players[0].hand = [...hand]
  s.players[0].resources = 6
  return s
}
const act = (s: GameState, ...as: Action[]) => as.reduce((x, a) => apply(db, x, a), s)
// play through the block and action windows with no responses
function settle(s: GameState): GameState {
  for (let i = 0; i < 6 && s.pending; i++) {
    const p = s.pending
    if (p.kind === 'block') s = apply(db, s, { type: 'block', player: 1, uid: null })
    else if (p.kind === 'action') s = apply(db, s, { type: 'pass', player: p.player })
    else break
  }
  return s
}

describe('abilities that now run by themselves', () => {
  it('Zaku II gets AP+2 when it attacks', () => {
    let s = board(['ZAKU'])
    s = act(s, { type: 'attack', player: 0, uid: 'm0', target: { kind: 'player' } })
    expect(unitStats(db, s.players[0].units[0]).ap).toBe(3)
    s = settle(s)
    // 3 damage hits the 3-HP EX Base and destroys it
    expect(s.players[1].base).toBeNull()
  })

  it('During Link boosts only count while linked, and During Link attack lines need the link', () => {
    let s = board(['LINKBOOST'])
    expect(unitStats(db, s.players[0].units[0]).ap).toBe(2)
    const hand0 = s.players[0].hand.length
    s = act(s, { type: 'attack', player: 0, uid: 'm0', target: { kind: 'player' } })
    expect(s.players[0].hand.length).toBe(hand0) // not linked: no draw
    s = board(['LINKBOOST'], [], ['AMURO'])
    s = act(s, { type: 'pair', player: 0, handIndex: 0, unitUid: 'm0' })
    expect(unitStats(db, s.players[0].units[0]).ap).toBe(2 + 1 + 2)
    const h = s.players[0].hand.length
    s = act(s, { type: 'attack', player: 0, uid: 'm0', target: { kind: 'player' } })
    expect(s.players[0].hand.length).toBe(h + 1)
  })

  it('During Pair keywords apply once paired', () => {
    let s = board(['PAIRBREACH'], [], ['AMURO'])
    expect(unitKeywords(db, s.players[0].units[0]).breach).toBe(0)
    s = act(s, { type: 'pair', player: 0, handIndex: 0, unitUid: 'm0' })
    expect(unitKeywords(db, s.players[0].units[0]).breach).toBe(2)
  })

  it('conditions are checked: draws only when damaged', () => {
    let s = board(['IFHURT'])
    const h = s.players[0].hand.length
    s = act(s, { type: 'attack', player: 0, uid: 'm0', target: { kind: 'player' } })
    expect(s.players[0].hand.length).toBe(h)
    s = board(['IFHURT']); s.players[0].units[0].damage = 1
    s = act(s, { type: 'attack', player: 0, uid: 'm0', target: { kind: 'player' } })
    expect(s.players[0].hand.length).toBe(h + 1)
  })

  it('damage to all enemy units with a level limit', () => {
    let s = board([], ['SMALL', 'SMALL'], ['MASS'])
    s = act(s, { type: 'deploy', player: 0, handIndex: 0 })
    expect(s.players[1].units.map(x => x.damage)).toEqual([1, 1])
  })

  it('a frozen unit stays rested through its next start phase', () => {
    let s = board([], ['SMALL'], ['FREEZER'])
    s = act(s, { type: 'deploy', player: 0, handIndex: 0 })
    expect(s.pending?.kind).toBe('choose')
    s = act(s, { type: 'choose', player: 0, uids: ['t0'] }, { type: 'endTurn', player: 0 })
    expect(s.players[1].units[0].rested).toBe(true)
  })

  it('optional discard: skipping draws nothing, discarding draws 2', () => {
    let s = board([], [], ['LOOTER', 'SMALL'])
    s = act(s, { type: 'deploy', player: 0, handIndex: 0 })
    expect(s.pending?.kind).toBe('choose')
    const skip = act(s, { type: 'choose', player: 0, handIndexes: [] })
    expect(skip.players[0].hand.length).toBe(1)
    const used = act(s, { type: 'choose', player: 0, handIndexes: [0] })
    expect(used.players[0].hand.length).toBe(2)
  })

  it('"your other Units" can\'t pick the card itself, and gained keywords end with the turn', () => {
    let s = board(['SMALL'], [], ['GIVER'])
    s = act(s, { type: 'deploy', player: 0, handIndex: 0 })
    const p = s.pending
    expect(p?.kind === 'choose' && p.step.kind === 'target' && p.step.exclude).toBeTruthy()
    expect(() => act(s, { type: 'choose', player: 0, uids: [s.players[0].units[1].uid] })).toThrow()
    s = act(s, { type: 'choose', player: 0, uids: ['m0'] })
    expect(unitKeywords(db, s.players[0].units[0]).highManeuver).toBe(true)
    s = act(s, { type: 'endTurn', player: 0 })
    expect(unitKeywords(db, s.players[0].units[0]).highManeuver).toBe(false)
  })

  it('Base ability: rest to draw, once per turn', () => {
    let s = board([])
    s.players[0].base = { cardId: 'DRAWBASE', damage: 0, rested: false }
    const h = s.players[0].hand.length
    s = act(s, { type: 'activate', player: 0, uid: 'base' })
    expect(s.players[0].hand.length).toBe(h + 1)
    expect(s.players[0].base?.rested).toBe(true)
    expect(() => act(s, { type: 'activate', player: 0, uid: 'base' })).toThrow()
  })

  it('cards it can\'t read still go to the manual tools, and you can\'t draw more than the card says', () => {
    let s = board([], [], ['WEIRD'])
    s = act(s, { type: 'deploy', player: 0, handIndex: 0 })
    expect(s.pending?.kind).toBe('effect')
    expect(() => act(s, { type: 'manual', player: 0, op: 'draw', amount: 1 })).toThrow()
    expect(drawAllowance('Discard 1. If you do, draw 2.')).toBe(2)
  })

  it('manual tools are locked when no effect is resolving', () => {
    const s = board(['SMALL'])
    expect(() => act(s, { type: 'manual', player: 0, op: 'draw', amount: 1 })).toThrow()
    expect(() => act(s, { type: 'manual', player: 0, op: 'damage', uid: 'm0', amount: 1 })).toThrow()
  })

  it('parses common wordings', () => {
    expect(parseEffect('This Unit gets AP+2 during this turn.')).toEqual([{ kind: 'self', action: { kind: 'ap', n: 2 } }])
    expect(parseEffect('Choose 1 friendly (Zeon) Unit. It recovers 2 HP.')?.[0]).toMatchObject({ kind: 'target', side: 'friendly', filter: { trait: 'Zeon' } })
    expect(parseEffect('If you are attacking the enemy player, this Unit gets AP+1 during this battle.')?.[0]).toMatchObject({ kind: 'cond', cond: { kind: 'attackingPlayer' } })
    expect(parseEffect('All players draw 1.')).toEqual([{ kind: 'allDraw', n: 1 }])
    expect(canAttack).toBeTypeOf('function')
  })
})
