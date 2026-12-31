import { describe, it, expect } from 'vitest'
import type { Card } from '../lib/types'
import { apply, canAttack, level, newGame, unitStats, viewFor, type CardDb } from './engine'
import type { Action, GameState, PlayerId } from './types'

const u = (id: string, ap: number, hp: number, effect = '', extra: Partial<Card> = {}): Card =>
  ({ id, name: id, colour: 'green', type: 'unit', cost: 1, level: 1, set: 'T', imageUrl: '', effect, ap, hp, ...extra })
const db: CardDb = new Map([
  u('SMALL', 2, 2), u('BIG', 4, 4, '', { level: 3, cost: 2 }), u('HUGE', 5, 5, '', { level: 6, cost: 5 }),
  u('BLK', 1, 3, '<Blocker>\n(Rest this Unit to change the attack target to it.)'),
  u('HM', 3, 3, '<High-Maneuver>'), u('FS', 3, 1, '<First Strike>'), u('SUP', 3, 3, '<Suppression>'),
  u('REP', 1, 4, '<Repair 2>'), u('BRE', 5, 5, '<Breach 3>'), u('SPT', 1, 1, '【Activate･Main】<Support 2>'),
  u('SPT2', 1, 1, '<Support 2>'), u('CONDBLK', 1, 3, 'While you have another Unit in play, this Unit gains <Blocker>.'),
  u('LINK', 3, 3, '', { link: '[Amuro Ray]' }), u('DEP', 2, 2, '【Deploy】Draw 1.'),
  u('ODD', 2, 2, '【Deploy】If you have 3 or more Command cards in your trash, look at the top card of your deck.'),
  u('RESTER', 2, 2, '【Deploy】Choose 1 enemy Unit with 3 or less HP. Rest it.'),
  u('PING', 2, 2, '【Deploy】Choose 1 enemy Unit. Deal 2 damage to it.'),
  u('BOUNCE', 2, 2, "【Deploy】You may choose 1 enemy Unit that is Lv.2 or lower. Return it to its owner's hand."),
  { id: 'TOKMAKER', name: 'Token Maker', colour: 'green', type: 'command', cost: 1, level: 1, set: 'T', imageUrl: '', effect: '【Main】Deploy 2 [Zaku Ⅱ]((Zeon)･AP1･HP1) Unit tokens.' },
  { id: 'T-ZAKU', name: 'Zaku Ⅱ', colour: null, type: 'token', cost: null, level: null, set: 'T', imageUrl: '', ap: 1, hp: 1 },
  { id: 'LOOT', name: 'Loot', colour: 'green', type: 'command', cost: 1, level: 1, set: 'T', imageUrl: '', effect: '【Main】Draw 2. Then, discard 1.' },
  { id: 'MIOBASE', name: 'Academy Ship', colour: 'green', type: 'base', cost: 1, level: 1, set: 'T', imageUrl: '', hp: 5, effect: '【Burst】Deploy this card.\n【Deploy】Add 1 of your Shields to your hand.' },
  { id: 'AMURO', name: 'Amuro Ray', colour: 'green', type: 'pilot', cost: 1, level: 1, set: 'T', imageUrl: '', effect: '【Burst】Add this card to your hand.', ap: 1, hp: 2 },
  { id: 'CBURST', name: 'Draw Burst', colour: 'green', type: 'command', cost: 1, level: 1, set: 'T', imageUrl: '', effect: '【Burst】Draw 1.\n【Main】Draw 1.' },
  { id: 'R', name: 'Resource', colour: null, type: 'resource', cost: null, level: null, set: 'R', imageUrl: '' },
].map(c => [c.id, c as Card]))

const deck = (name: string, fill = 'SMALL') => ({ name, main: Array(50).fill(fill), resources: Array(10).fill('R') })

function started(seed = 1): GameState {
  let s = newGame(db, deck('A'), deck('B'), seed, 0)
  s = apply(db, s, { type: 'redraw', player: 0, redraw: false })
  return apply(db, s, { type: 'redraw', player: 1, redraw: false })
}

// put the game in player 0's main phase with a chosen board
function board(opts: { mine?: string[]; theirs?: string[]; hand?: string[]; lv?: number; theirRested?: boolean; theirShields?: string[]; theirBase?: boolean }): GameState {
  const s = started()
  const [me, opp] = s.players
  me.units = (opts.mine ?? []).map((c, i) => ({ uid: `m${i}`, cardId: c, rested: false, damage: 0, deployedTurn: 0, apMod: 0 }))
  opp.units = (opts.theirs ?? []).map((c, i) => ({ uid: `t${i}`, cardId: c, rested: !!opts.theirRested, damage: 0, deployedTurn: 0, apMod: 0 }))
  if (opts.hand) me.hand = [...opts.hand]
  me.resources = opts.lv ?? 6
  if (opts.theirShields) opp.shields = [...opts.theirShields]
  if (opts.theirBase === false) opp.base = null
  return s
}
const act = (s: GameState, ...as: Action[]) => as.reduce((x, a) => apply(db, x, a), s)
const attack = (uid: string, target: Action extends never ? never : { kind: 'player' } | { kind: 'unit'; uid: string }) => ({ type: 'attack', player: 0 as PlayerId, uid, target }) as Action

describe('setup (6-2)', () => {
  it('5-card hands, redraw once, then 6 shields, EX Base, EX Resource for player two, player one draws and gets a resource', () => {
    let s = newGame(db, deck('A'), deck('B'), 7, 0)
    expect(s.players.map(p => p.hand.length)).toEqual([5, 5])
    s = apply(db, s, { type: 'redraw', player: 0, redraw: true })
    expect(() => apply(db, s, { type: 'redraw', player: 0, redraw: true })).toThrow()
    s = apply(db, s, { type: 'redraw', player: 1, redraw: false })
    expect(s.phase).toBe('main')
    expect(s.players.map(p => p.shields.length)).toEqual([6, 6])
    expect(s.players.map(p => p.base?.cardId)).toEqual(['EX', 'EX'])
    expect([s.players[0].ex, s.players[1].ex]).toEqual([0, 1])
    expect(s.players[0].hand.length).toBe(6)
    expect(level(s.players[0])).toBe(1)
    expect(s.players[0].deck.length).toBe(50 - 5 - 6 - 1)
  })
  it('same seed gives the same game', () => {
    expect(started(3).players[0].hand).toEqual(started(3).players[0].hand)
  })
})

describe('playing cards (2-9, 2-10)', () => {
  it('needs Lv and active resources; paying rests resources', () => {
    const s = board({ hand: ['BIG', 'HUGE'], lv: 3 })
    expect(() => act(s, { type: 'deploy', player: 0, handIndex: 1 })).toThrow(/Lv.6/)
    const t = act(s, { type: 'deploy', player: 0, handIndex: 0 })
    expect(t.players[0].restedResources).toBe(2)
    expect(t.players[0].units.map(x => x.cardId)).toEqual(['BIG'])
  })
  it('EX Resources count for Lv and are removed once used', () => {
    const s = board({ hand: ['BIG'], lv: 1 })
    s.players[0].ex = 2
    const t = act(s, { type: 'deploy', player: 0, handIndex: 0 })
    expect([t.players[0].restedResources, t.players[0].ex]).toEqual([1, 1])
  })
  it("can't act on the opponent's turn", () => {
    const s = board({ hand: ['SMALL'] })
    expect(() => act(s, { type: 'deploy', player: 1, handIndex: 0 })).toThrow()
  })
  it('7th unit: one of yours goes to the trash with its pilot, not destroyed (11-4-2)', () => {
    const s = board({ mine: ['SMALL', 'SMALL', 'SMALL', 'SMALL', 'SMALL', 'SMALL'], hand: ['BIG'] })
    s.players[0].units[2].pilotId = 'AMURO'
    expect(() => act(s, { type: 'deploy', player: 0, handIndex: 0 })).toThrow(/full/)
    const t = act(s, { type: 'deploy', player: 0, handIndex: 0, replaceUid: 'm2' })
    expect(t.players[0].units.length).toBe(6)
    expect(t.players[0].trash).toEqual(['SMALL', 'AMURO'])
  })
  it('【Deploy】 text the engine understands runs by itself', () => {
    const s = board({ hand: ['DEP'] })
    const t = act(s, { type: 'deploy', player: 0, handIndex: 0 })
    expect(t.pending).toBeNull()
    expect(t.players[0].hand.length).toBe(1) // played 1, drew 1
  })
  it('text it can\'t read becomes a prompt the player finishes by hand', () => {
    const t = act(board({ hand: ['ODD'] }), { type: 'deploy', player: 0, handIndex: 0 })
    expect(t.pending).toMatchObject({ kind: 'effect', trigger: 'Deploy' })
    expect(() => act(t, { type: 'endTurn', player: 0 })).toThrow()
    expect(act(t, { type: 'effectDone', player: 0 }).pending).toBeNull()
  })
})

describe('pilots and Link (3-3, 3-2-6)', () => {
  it('pilot adds AP/HP; Link Units can attack the turn they come out', () => {
    let s = board({ hand: ['LINK', 'AMURO', 'SMALL'] })
    s = act(s, { type: 'deploy', player: 0, handIndex: 0 })
    const linkUid = s.players[0].units[0].uid
    expect(canAttack(db, s, s.players[0].units[0])).toBe(false)
    s = act(s, { type: 'pair', player: 0, handIndex: 0, unitUid: linkUid })
    const unit = s.players[0].units[0]
    expect(unitStats(db, unit)).toEqual({ ap: 4, hp: 5 })
    expect(canAttack(db, s, unit)).toBe(true)
    // a normal unit deployed this turn can't
    s = act(s, { type: 'deploy', player: 0, handIndex: 0 })
    expect(() => act(s, attack(s.players[0].units[1].uid, { kind: 'player' }))).toThrow(/deployed/)
  })
  it("a unit takes only one pilot", () => {
    const s = board({ mine: ['SMALL'], hand: ['AMURO', 'AMURO'] })
    const t = act(s, { type: 'pair', player: 0, handIndex: 0, unitUid: 'm0' })
    expect(() => act(t, { type: 'pair', player: 0, handIndex: 0, unitUid: 'm0' })).toThrow(/already/)
  })
})

describe('attacking the player (8-5-2)', () => {
  it('Base takes the hit first; extra damage does not carry to a shield', () => {
    let s = act(board({ mine: ['HUGE'] }), attack('m0', { kind: 'player' }))
    expect(s.players[1].base).toBeNull()
    expect(s.players[1].shields.length).toBe(6)
    expect(s.players[0].units[0].rested).toBe(true)
    expect(() => act(s, attack('m0', { kind: 'player' }))).toThrow(/Rested/)
    s = board({ mine: ['SMALL'] })
    s = act(s, attack('m0', { kind: 'player' }))
    expect(s.players[1].base?.damage).toBe(2)
  })
  it('no Base: top shield is destroyed; Suppression takes two', () => {
    const one = act(board({ mine: ['SMALL'], theirBase: false }), attack('m0', { kind: 'player' }))
    expect(one.players[1].shields.length).toBe(5)
    expect(one.players[1].trash.length).toBe(1)
    const two = act(board({ mine: ['SUP'], theirBase: false }), attack('m0', { kind: 'player' }))
    expect(two.players[1].shields.length).toBe(4)
    expect(two.reveals).toBeGreaterThan(0)
  })
  it('no Base and no shields: battle damage wins the game', () => {
    const s = act(board({ mine: ['SMALL'], theirBase: false, theirShields: [] }), attack('m0', { kind: 'player' }))
    expect([s.phase, s.winner]).toEqual(['over', 0])
  })
})

describe('attacking units (8-2-1, 8-5-3)', () => {
  it("can't attack active units or your own", () => {
    const s = board({ mine: ['BIG', 'SMALL'], theirs: ['SMALL'] })
    expect(() => act(s, attack('m0', { kind: 'unit', uid: 't0' }))).toThrow(/rested/)
    expect(() => act(s, attack('m0', { kind: 'unit', uid: 'm1' }))).toThrow(/enemy/)
  })
  it('damage is simultaneous and stays on the unit', () => {
    const s = act(board({ mine: ['BIG'], theirs: ['SMALL'], theirRested: true }), attack('m0', { kind: 'unit', uid: 't0' }))
    expect(s.players[1].units).toEqual([])
    expect(s.players[0].units[0].damage).toBe(2)
    const both = act(board({ mine: ['SMALL'], theirs: ['SMALL'], theirRested: true }), attack('m0', { kind: 'unit', uid: 't0' }))
    expect([both.players[0].units.length, both.players[1].units.length]).toEqual([0, 0])
  })
  it('First Strike: attacker hits first and takes nothing if the target is destroyed', () => {
    const s = act(board({ mine: ['FS'], theirs: ['SMALL'], theirRested: true }), attack('m0', { kind: 'unit', uid: 't0' }))
    expect(s.players[0].units[0].damage).toBe(0)
    expect(s.players[1].units).toEqual([])
  })
  it('Breach hits the shield area after destroying a unit', () => {
    const s = act(board({ mine: ['BRE'], theirs: ['SMALL'], theirRested: true }), attack('m0', { kind: 'unit', uid: 't0' }))
    expect(s.players[1].base).toBeNull() // EX Base has 3 HP
    expect(s.players[1].shields.length).toBe(6)
  })
})

describe('Blocker (8-3, 13-1-4)', () => {
  it('defender may block with an active Blocker, or not', () => {
    let s = act(board({ mine: ['BIG'], theirs: ['BLK'], theirBase: false }), attack('m0', { kind: 'player' }))
    expect(s.pending).toMatchObject({ kind: 'block', player: 1 })
    expect(() => act(s, { type: 'endTurn', player: 0 })).toThrow()
    const blocked = act(s, { type: 'block', player: 1, uid: 't0' })
    expect(blocked.players[1].units).toEqual([]) // BLK took 4
    expect(blocked.players[1].shields.length).toBe(6)
    s = act(s, { type: 'block', player: 1, uid: null })
    expect(s.players[1].shields.length).toBe(5)
  })
  it('High-Maneuver stops Blocker; conditional Blocker is not assumed', () => {
    expect(act(board({ mine: ['HM'], theirs: ['BLK'] }), attack('m0', { kind: 'player' })).pending).toBeNull()
    expect(act(board({ mine: ['BIG'], theirs: ['CONDBLK'] }), attack('m0', { kind: 'player' })).pending).toBeNull()
  })
  it("the attacked unit can't block for itself; rested Blockers can't block", () => {
    const s = board({ mine: ['BIG'], theirs: ['BLK'], theirRested: true })
    expect(act(s, attack('m0', { kind: 'unit', uid: 't0' })).pending).toBeNull()
  })
})

describe('Burst (13-2-5)', () => {
  it('"Add this card to your hand" runs by itself; other Bursts become a prompt; you can skip', () => {
    let s = act(board({ mine: ['SMALL'], theirBase: false, theirShields: ['AMURO', 'SMALL'] }), attack('m0', { kind: 'player' }))
    expect(s.pending).toMatchObject({ kind: 'burst', player: 1, cards: ['AMURO'] })
    const used = act(s, { type: 'burst', player: 1, use: true })
    expect(used.players[1].hand).toContain('AMURO')
    s = act(board({ mine: ['SUP'], theirBase: false, theirShields: ['CBURST', 'AMURO'] }), attack('m0', { kind: 'player' }))
    const handBefore = s.players[1].hand.length
    s = act(s, { type: 'burst', player: 1, use: true })
    expect(s.players[1].hand.length).toBe(handBefore + 1) // Draw 1 ran by itself
    expect(s.pending).toMatchObject({ kind: 'burst', cards: ['AMURO'] })
    s = act(s, { type: 'burst', player: 1, use: false })
    expect(s.pending).toBeNull()
    expect(s.players[1].trash).toEqual(['CBURST', 'AMURO'])
  })
})

describe('end of turn', () => {
  it('Repair heals at the end of your turn; damage stays otherwise', () => {
    const s = board({ mine: ['REP', 'SMALL'] })
    s.players[0].units[0].damage = 3
    s.players[0].units[1].damage = 1
    const t = act(s, { type: 'endTurn', player: 0 })
    expect(t.players[0].units.map(x => x.damage)).toEqual([1, 1])
    expect(t.active).toBe(1)
  })
  it('hand limit 10: discard down before the turn passes', () => {
    const s = board({ hand: Array(12).fill('SMALL') })
    let t = act(s, { type: 'endTurn', player: 0 })
    expect(t.pending).toMatchObject({ kind: 'discard', count: 2 })
    t = act(t, { type: 'discard', player: 0, handIndex: 0 }, { type: 'discard', player: 0, handIndex: 0 })
    expect(t.players[0].hand.length).toBe(10)
    expect(t.active).toBe(1)
  })
  it('start of turn: units and resources set active, draw 1, place 1 resource', () => {
    const s = board({ mine: ['SMALL'] })
    s.players[0].units[0].rested = true
    s.players[0].restedResources = 3
    const t = act(s, { type: 'endTurn', player: 0 }, { type: 'endTurn', player: 1 })
    expect(t.players[0].units[0].rested).toBe(false)
    expect(t.players[0].restedResources).toBe(0)
    expect(t.players[0].resources).toBe(7)
  })
  it('drawing your last card loses (7-3-1-1)', () => {
    const s = board({})
    s.players[1].deck = ['SMALL']
    const t = act(s, { type: 'endTurn', player: 0 })
    expect([t.phase, t.winner]).toEqual(['over', 0])
  })
})

describe('other', () => {
  it('Support gives another unit AP this turn', () => {
    const s = act(board({ mine: ['SPT2', 'SMALL'] }), { type: 'support', player: 0, uid: 'm0', targetUid: 'm1' })
    expect(unitStats(db, s.players[0].units[1]).ap).toBe(4)
    expect(act(s, { type: 'endTurn', player: 0 }).players[0].units[1].apMod).toBe(0)
  })
  it('manual tools are logged for both players', () => {
    const b = board({ theirs: ['SMALL'] })
    b.pending = { kind: 'effect', player: 0, cardId: 'SMALL', trigger: 'Main', text: 'Rest it.', next: { kind: 'none' } }
    const s = act(b, { type: 'manual', player: 0, op: 'rest', uid: 't0' })
    expect(s.players[1].units[0].rested).toBe(true)
    expect(s.log.at(-1)?.text).toMatch(/card effect/)
  })
  it("the opponent's hand, decks and shields are hidden in a player's view", () => {
    const v = viewFor(board({ hand: ['BIG'] }), 1)
    expect(v.players[0].hand).toEqual(['?'])
    expect(v.players[1].hand).not.toContain('?')
    expect(v.players[0].shields.every(c => c === '?')).toBe(true)
  })
  it('concede ends the game', () => {
    expect(act(board({}), { type: 'concede', player: 0 }).winner).toBe(1)
  })
})

describe('log wording', () => {
  it('"You go first" / "You win" for the local player, "-s" for others', () => {
    const s = newGame(db, { ...deck('You') }, deck('kenji'), 1, 0)
    expect(s.log[0].text).toBe('You go first')
    expect(newGame(db, deck('You'), deck('kenji'), 1, 1).log[0].text).toBe('kenji goes first')
    const t = act(board({}), { type: 'concede', player: 1 })
    expect(t.log.at(-1)?.text).toMatch(/^A wins/)
  })
})

describe('card effects the engine runs', () => {
  it('Choose an enemy unit with a filter: only matching units can be picked', () => {
    let s = board({ hand: ['RESTER'], theirs: ['SMALL', 'HUGE'] })
    s = act(s, { type: 'deploy', player: 0, handIndex: 0 })
    expect(s.pending).toMatchObject({ kind: 'choose' })
    expect(() => act(s, { type: 'choose', player: 0, uids: ['t1'] })).toThrow() // HUGE has 5 HP
    expect(() => act(s, { type: 'choose', player: 0, uids: [] })).toThrow() // must choose
    s = act(s, { type: 'choose', player: 0, uids: ['t0'] })
    expect(s.players[1].units[0].rested).toBe(true)
    expect(s.pending).toBeNull()
  })
  it('damage destroys when HP runs out', () => {
    let s = act(board({ hand: ['PING'], theirs: ['SMALL'] }), { type: 'deploy', player: 0, handIndex: 0 })
    s = act(s, { type: 'choose', player: 0, uids: ['t0'] })
    expect(s.players[1].units).toEqual([])
    expect(s.players[1].trash).toContain('SMALL')
  })
  it('"You may choose" can be skipped; no valid target means nothing happens', () => {
    let s = act(board({ hand: ['BOUNCE'], theirs: ['BIG'] }), { type: 'deploy', player: 0, handIndex: 0 })
    expect(s.pending).toBeNull() // BIG is Lv.3
    s = act(board({ hand: ['BOUNCE'], theirs: ['SMALL'] }), { type: 'deploy', player: 0, handIndex: 0 })
    expect(act(s, { type: 'choose', player: 0, uids: [] }).players[1].units.length).toBe(1)
    expect(act(s, { type: 'choose', player: 0, uids: ['t0'] }).players[1].hand).toContain('SMALL')
  })
  it('tokens come out as real units; draw then discard asks for the discard', () => {
    let s = act(board({ hand: ['TOKMAKER'] }), { type: 'command', player: 0, handIndex: 0 })
    expect(s.players[0].units.map(u => u.cardId)).toEqual(['T-ZAKU', 'T-ZAKU'])
    s = act(board({ hand: ['LOOT', 'SMALL'] }), { type: 'command', player: 0, handIndex: 0 })
    expect(s.players[0].hand.length).toBe(3)
    expect(s.pending).toMatchObject({ kind: 'choose' })
    s = act(s, { type: 'choose', player: 0, handIndexes: [0] })
    expect(s.players[0].hand.length).toBe(2)
  })
  it('Burst "Deploy this card" puts the Base in play and runs its 【Deploy】', () => {
    let s = act(board({ mine: ['SMALL'], theirShields: ['MIOBASE', 'SMALL', 'SMALL'], theirBase: false }), attack('m0', { kind: 'player' }))
    s = act(s, { type: 'burst', player: 1, use: true })
    expect(s.players[1].base?.cardId).toBe('MIOBASE')
    expect(s.players[1].shields.length).toBe(1) // one broken, one added to hand
    expect(s.pending).toBeNull()
  })
})
