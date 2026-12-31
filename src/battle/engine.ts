// GCG rules engine. Rule numbers refer to the Comprehensive Rules v1.10.
import type { Card } from '../lib/types'
import { canPairAsPilot, hasTrigger, isSimpleBurst, keywords, meetsLink, triggerLines, triggerText } from './cardText'
import type { Action, Battle, Continuation, GameState, Pending, ManualOp, PlayerId, PlayerState, Target, UnitInPlay } from './types'
import { IllegalMove } from './types'
import { drawAllowance, parseEffect, triggerBody, type Cond, type Filter, type Step, type UnitAction } from './effects'

export type CardDb = Map<string, Card>

export const HAND_LIMIT = 10
export const MAX_UNITS = 6
export const MAX_RESOURCES = 15
export const MAX_EX = 5

// ---------- helpers ----------
const other = (p: PlayerId): PlayerId => (p === 0 ? 1 : 0)

function rand(s: GameState): number {
  // mulberry32
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

function shuffle(s: GameState, a: string[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand(s) * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
}

function fail(msg: string): never { throw new IllegalMove(msg) }

function log(s: GameState, player: PlayerId | null, text: string) { s.log.push({ turn: s.turn, player, text }) }

const nm = (db: CardDb, id: string) => db.get(id)?.name ?? id
// "You win" vs "kenji wins"
const says = (name: string, verb: string) => `${name} ${name === 'You' ? verb : `${verb}s`}`

export function level(p: PlayerState): number { return p.resources + p.ex }
export function readyResources(p: PlayerState): number { return p.resources - p.restedResources + (p.ex - p.restedEx) }

export const isLinked = (db: CardDb, u: UnitInPlay) => !!u.pilotId && meetsLink(db.get(u.cardId), db.get(u.pilotId))

// 【During Pair】/【During Link】 lines that simply boost the unit, e.g. "This Unit gets AP+1." or "This Unit gains <Breach 2>."
function staticBoosts(db: CardDb, u: UnitInPlay): { ap: number; kw: string[] } {
  const out = { ap: 0, kw: [] as string[] }
  if (!u.pilotId) return out
  const linked = isLinked(db, u)
  for (const line of (db.get(u.cardId)?.effect ?? '').split('\n')) {
    const m = line.match(/^【(During Pair|During Link)】(.*)$/)
    if (!m || (m[1] === 'During Link' && !linked)) continue
    const body = m[2].trim()
    const ap = body.match(/^This Unit gets AP\+(\d+)\.$/)
    if (ap) out.ap += Number(ap[1])
    const kw = body.match(/^This Unit gains <([A-Za-z\- ]+?(?: \d+)?)>\.$/)
    if (kw) out.kw.push(kw[1])
  }
  return out
}

export function unitStats(db: CardDb, u: UnitInPlay): { ap: number; hp: number } {
  const c = db.get(u.cardId), pl = u.pilotId ? db.get(u.pilotId) : undefined
  return { ap: Math.max(0, (c?.ap ?? 0) + (pl?.ap ?? 0) + u.apMod + staticBoosts(db, u).ap), hp: (c?.hp ?? 0) + (pl?.hp ?? 0) }
}
export const unitKeywords = (db: CardDb, u: UnitInPlay) => {
  const extra = [...(u.kw ?? []), ...staticBoosts(db, u).kw]
  const gained = extra.length ? ({ effect: extra.map(k => `<${k}>`).join(' ') } as Card) : undefined
  return keywords(db.get(u.cardId), u.pilotId ? db.get(u.pilotId) : undefined, gained)
}

// a unit can attack if active and not deployed this turn, unless it's a Link Unit (3-2-4, 3-2-6-3)
export function canAttack(db: CardDb, s: GameState, u: UnitInPlay): boolean {
  return !u.rested && !u.noAttack && (u.deployedTurn !== s.turn || isLinked(db, u))
}

export function canPlay(db: CardDb, p: PlayerState, cardId: string): boolean {
  const c = db.get(cardId)
  if (!c) return false
  return level(p) >= (c.level ?? 0) && readyResources(p) >= (c.cost ?? 0)
}

function pay(p: PlayerState, cost: number) {
  if (readyResources(p) < cost) fail('Not enough active resources')
  // normal resources first; EX Resources are removed from the game when used (5-17-3-2)
  const normal = Math.min(cost, p.resources - p.restedResources)
  p.restedResources += normal
  const exUsed = cost - normal
  p.ex -= exUsed
}

function findUnit(s: GameState, uid: string): { owner: PlayerId; unit: UnitInPlay } | null {
  for (const owner of [0, 1] as PlayerId[]) {
    const unit = s.players[owner].units.find(u => u.uid === uid)
    if (unit) return { owner, unit }
  }
  return null
}

function removeUnit(s: GameState, owner: PlayerId, uid: string, to: 'trash' | 'hand') {
  const p = s.players[owner]
  const i = p.units.findIndex(u => u.uid === uid)
  if (i < 0) return
  const [u] = p.units.splice(i, 1)
  const dest = to === 'trash' ? p.trash : p.hand
  dest.push(u.cardId)
  if (u.pilotId) dest.push(u.pilotId) // pilot follows its unit (3-3-6)
}

function lose(s: GameState, loser: PlayerId, reason: string) {
  if (s.phase === 'over') return
  s.phase = 'over'
  s.winner = other(loser)
  s.endReason = reason
  s.pending = null
  s.battle = null
  log(s, null, `${says(s.players[s.winner].name, 'win')}: ${reason}`)
}

// draw 1; if that leaves the deck empty the player loses (7-3-1-1)
function draw(s: GameState, pl: PlayerId) {
  const p = s.players[pl]
  const c = p.deck.shift()
  if (!c) return lose(s, pl, `${p.name} had no cards left to draw`)
  p.hand.push(c)
  if (p.deck.length === 0) lose(s, pl, `${p.name}'s deck ran out`)
}

// queue a printed trigger: run it if the text is understood, otherwise the players resolve it by hand
function trigger(db: CardDb, s: GameState, player: PlayerId, cardId: string, name: string, next: Continuation): boolean {
  // 【During Link】/【During Pair】 lines only count while the unit is linked or paired
  const u = sourceUnit(s, player, cardId)
  const text = triggerLines(db.get(cardId), name).find(l => {
    const tags = l.match(/^(?:【[^】]+】|\/)+/)?.[0] ?? ''
    if (tags.includes('【During Link】') && !(u && isLinked(db, u))) return false
    if (tags.includes('【During Pair】') && !u?.pilotId) return false
    return true
  })
  if (!text) return false
  startEffect(db, s, player, cardId, name, text, next)
  return true
}

function startEffect(db: CardDb, s: GameState, player: PlayerId, cardId: string, name: string, text: string, next: Continuation) {
  const steps = parseEffect(triggerBody(text))
  if (!steps) { s.pending = { kind: 'effect', player, cardId, trigger: name, text, next }; return }
  log(s, player, `${nm(db, cardId)}: ${triggerBody(text)}`)
  runSteps(db, s, player, cardId, text, steps, next, [])
}

const MAX_TOKEN_SEARCH = (db: CardDb, name: string, ap: number, hp: number) =>
  [...db.values()].find(c => c.type === 'token' && c.name === name && c.ap === ap && c.hp === hp) ??
  [...db.values()].find(c => c.type === 'token' && c.name === name)

export function matches(db: CardDb, u: UnitInPlay, f: Filter): boolean {
  const c = db.get(u.cardId), st = unitStats(db, u), hpLeft = st.hp - u.damage
  if (f.rested && !u.rested) return false
  if (f.active && u.rested) return false
  if (f.trait && !(c?.trait ?? '').includes(f.trait)) return false
  if (f.link && !isLinked(db, u)) return false
  if (f.damaged && u.damage === 0) return false
  if (f.maxHp != null && hpLeft > f.maxHp) return false
  if (f.hpEq != null && hpLeft !== f.hpEq) return false
  if (f.maxAp != null && st.ap > f.maxAp) return false
  if (f.maxLv != null && (c?.level ?? 0) > f.maxLv) return false
  if (f.minLv != null && (c?.level ?? 0) < f.minLv) return false
  if (f.blocker && !unitKeywords(db, u).blocker) return false
  return true
}

export function targetsFor(db: CardDb, s: GameState, player: PlayerId, step: Extract<Step, { kind: 'target' }>): UnitInPlay[] {
  const pools = step.side === 'enemy' ? [s.players[other(player)].units] : step.side === 'friendly' ? [s.players[player].units] : [s.players[player].units, s.players[other(player)].units]
  return pools.flat().filter(u => u.uid !== step.exclude && matches(db, u, step.filter))
}

// 【Activate･Main】Rest this Base：Draw 1. → cost + body; cost null when it's one we can't pay automatically
export type ActCost = { kind: 'restSelf' } | { kind: 'pay'; n: number } | { kind: 'destroySelf' }
export function activations(db: CardDb, cardId: string) {
  return (db.get(cardId)?.effect ?? '').split('\n').flatMap((line, index) => {
    const tags = line.match(/^(?:【[^】]+】|\/)+/)?.[0] ?? ''
    const tag = tags.includes('【Activate･Main】') ? 'Activate･Main' as const : tags.includes('【Activate･Action】') ? 'Activate･Action' as const : null
    if (!tag) return []
    const rest = line.slice(tags.length).trim()
    const m = rest.match(/^([^：:]{1,40})[：:]\s*(.+)$/)
    const costText = m?.[1].trim() ?? ''
    const circled = '①②③④⑤⑥⑦⑧⑨'.indexOf(costText)
    const cost: ActCost | null = !m ? null
      : /^Rest this (Base|Unit)$/.test(costText) ? { kind: 'restSelf' }
      : circled >= 0 ? { kind: 'pay', n: circled + 1 }
      : costText === 'Destroy this Unit' ? { kind: 'destroySelf' } : null
    return [{ tag, line, index, body: m ? m[2].trim() : rest, cost, once: tags.includes('【Once per Turn】'), linkOnly: tags.includes('【During Link】') }]
  })
}

// the unit a card's ability belongs to: the attacker during its 【Attack】, else the newest unit carrying that card
export function sourceUnit(s: GameState, player: PlayerId, cardId: string): UnitInPlay | undefined {
  const p = s.players[player]
  const has = (u: UnitInPlay) => u.cardId === cardId || u.pilotId === cardId
  const atk = s.battle && p.units.find(u => u.uid === s.battle!.attacker)
  if (atk && has(atk)) return atk
  return [...p.units].reverse().find(has)
}

function condHolds(db: CardDb, s: GameState, player: PlayerId, cardId: string, c: Cond): boolean {
  const me = s.players[player], them = s.players[other(player)], src = sourceUnit(s, player, cardId)
  const b = s.battle && src && b0(s, src.uid)
  switch (c.kind) {
    case 'selfDamaged': return !!src && src.damage > 0
    case 'attackingPlayer': return !!b && s.battle!.target.kind === 'player'
    case 'attackingUnit': return !!b && s.battle!.target.kind === 'unit'
    case 'selfApAtLeast': return !!src && unitStats(db, src).ap >= c.n
    case 'otherRested': return [...me.units, ...(c.friendly ? [] : them.units)].filter(u => u.rested && u.uid !== src?.uid).length >= c.n
    case 'otherTrait': return me.units.some(u => u.uid !== src?.uid && (db.get(u.cardId)?.trait ?? '').includes(c.trait))
    case 'enemyHandAtLeast': return them.hand.length >= c.n
    case 'friendlyBlocker': return me.units.some(u => unitKeywords(db, u).blocker)
    case 'enemyUnitsAtLeast': return them.units.length >= c.n
    case 'myTurn': return s.active === player
    case 'oppTurn': return s.active !== player
    case 'otherUnitsAtLeast': return me.units.filter(u => u.uid !== src?.uid && (!c.trait || (db.get(u.cardId)?.trait ?? '').includes(c.trait))).length >= c.n
    case 'haveInPlay': return me.units.some(u => {
      const id = c.what === 'pilot' ? u.pilotId : u.cardId
      if (!id || (c.what === 'link' && !isLinked(db, u))) return false
      return !c.trait || (db.get(id)?.trait ?? '').includes(c.trait)
    })
    case 'restedAtLeast': return [...me.units, ...them.units].filter(u => u.rested).length >= c.n
  }
}
const b0 = (s: GameState, uid: string) => s.battle?.attacker === uid

function applyToUnit(db: CardDb, s: GameState, by: PlayerId, uid: string, a: UnitAction) {
  const f = findUnit(s, uid)
  if (!f) return
  const u = f.unit, name = nm(db, u.cardId)
  switch (a.kind) {
    case 'rest': u.rested = true; log(s, by, `${name} was rested`); break
    case 'setActive': u.rested = false; log(s, by, `${name} was set active`); break
    case 'destroy': destroyUnit(db, s, f.owner, uid); break
    case 'toHand': log(s, by, `${name} returned to its owner's hand`); removeUnit(s, f.owner, uid, 'hand'); break
    case 'damage': u.damage += a.n; log(s, by, `${name} took ${a.n} damage`); if (u.damage >= unitStats(db, u).hp) destroyUnit(db, s, f.owner, uid); break
    case 'recover': u.damage = Math.max(0, u.damage - a.n); log(s, by, `${name} recovered ${a.n} HP`); break
    case 'ap': u.apMod += a.n; log(s, by, `${name} got AP${a.n > 0 ? '+' : ''}${a.n} this turn`); break
    case 'keyword': u.kw = [...(u.kw ?? []), a.kw]; log(s, by, `${name} gained <${a.kw}> this turn`); break
    case 'noAttack': u.noAttack = true; log(s, by, `${name} can't attack this turn`); break
    case 'freeze': u.frozen = true; log(s, by, `${name} won't be set active next turn`); break
  }
}

// run steps until one needs a choice; then wait for the player
function runSteps(db: CardDb, s: GameState, player: PlayerId, cardId: string, text: string, steps: Step[], next: Continuation, deployed: string[]) {
  const p = s.players[player]
  for (let i = 0; i < steps.length; i++) {
    if (s.phase === 'over') return
    const st = steps[i]
    const rest = steps.slice(i + 1)
    switch (st.kind) {
      case 'draw': for (let k = 0; k < st.n && (s.phase as string) !== 'over'; k++) draw(s, player); s.reveals++; break
      case 'discard':
        if (p.hand.length) { s.pending = { kind: 'choose', player, cardId, text, step: { ...st, n: Math.min(st.n, p.hand.length) }, rest, next, deployed }; return }
        break
      case 'shieldsToHand': { const got = p.shields.splice(0, st.n); p.hand.push(...got); s.reveals++; log(s, player, `${p.name} added ${got.length} shield${got.length === 1 ? '' : 's'} to hand`); break }
      case 'placeEx': { const n = Math.max(0, Math.min(st.n, MAX_EX - p.ex, MAX_RESOURCES - p.resources - p.ex)); p.ex += n; if (st.rested) p.restedEx += n; log(s, player, `${p.name} placed ${n} EX Resource${n === 1 ? '' : 's'}`); break }
      case 'placeResource': { const n = Math.max(0, Math.min(st.n, MAX_RESOURCES - p.resources - p.ex)); p.resources += n; if (st.rested) p.restedResources += n; break }
      case 'toHandSelf': { const i2 = p.trash.lastIndexOf(cardId); if (i2 >= 0) { p.trash.splice(i2, 1); p.hand.push(cardId) } break }
      case 'deploySelf': {
        const c = db.get(cardId), i2 = p.trash.lastIndexOf(cardId)
        if (i2 < 0 || !c) break
        if (c.type === 'base') {
          p.trash.splice(i2, 1)
          if (p.base && p.base.cardId !== 'EX') p.trash.push(p.base.cardId)
          p.base = { cardId, damage: 0, rested: false }
          log(s, player, `${p.name} deployed ${c.name}`); deployed.push(cardId)
        } else if (c.type === 'unit' && p.units.length < MAX_UNITS) {
          p.trash.splice(i2, 1)
          p.units.push({ uid: `u${s.nextUid++}`, cardId, rested: false, damage: 0, deployedTurn: s.turn, apMod: 0 })
          log(s, player, `${p.name} deployed ${c.name}`); deployed.push(cardId)
        }
        break
      }
      case 'activate': {
        // the line that starts with that tag (a Burst line can mention 【Main】 too)
        const line = (db.get(cardId)?.effect ?? '').split('\n').find(l => new RegExp(`^(?:【[^】]+】|/)*【${st.tag}】`).test(l) && !l.startsWith('【Burst】'))
        const more = line ? parseEffect(triggerBody(line)) : null
        if (!more || steps.length > 40) { s.pending = { kind: 'effect', player, cardId, trigger: st.tag, text: line ?? text, next }; return }
        steps.splice(i + 1, 0, ...more)
        break
      }
      case 'token': {
        const tc = MAX_TOKEN_SEARCH(db, st.name, st.ap, st.hp)
        if (!tc) { s.pending = { kind: 'effect', player, cardId, trigger: 'Token', text, next }; return }
        for (let k = 0; k < st.count && p.units.length < MAX_UNITS; k++)
          p.units.push({ uid: `u${s.nextUid++}`, cardId: tc.id, rested: st.rested, damage: 0, deployedTurn: s.turn, apMod: 0 })
        log(s, player, `${p.name} deployed ${st.count} ${st.name} token${st.count === 1 ? '' : 's'}`)
        break
      }
      case 'self': {
        const u = sourceUnit(s, player, cardId)
        if (u) applyToUnit(db, s, player, u.uid, st.action)
        break
      }
      case 'all': {
        const pools = st.side === 'enemy' ? [s.players[other(player)].units] : st.side === 'friendly' ? [p.units] : [p.units, s.players[other(player)].units]
        const hit = pools.flat().filter(u => matches(db, u, st.filter)).map(u => u.uid)
        if (!hit.length) log(s, player, 'No units were affected')
        for (const uid of hit) applyToUnit(db, s, player, uid, st.action)
        break
      }
      case 'allDraw': for (const pl of [player, other(player)]) for (let k = 0; k < st.n && (s.phase as string) !== 'over'; k++) draw(s, pl); s.reveals++; break
      case 'mill': { const got = p.deck.splice(0, st.n); p.trash.push(...got); s.reveals++; log(s, player, `${p.name} put ${got.length} card${got.length === 1 ? '' : 's'} from the deck into the trash`); if (!p.deck.length) lose(s, player, `${p.name}'s deck ran out`); break }
      case 'readyResources': { const n = Math.min(st.n, p.restedResources); p.restedResources -= n; log(s, player, `${p.name} set ${n} resource${n === 1 ? '' : 's'} active`); break }
      case 'cond':
        if (condHolds(db, s, player, cardId, st.cond)) steps.splice(i + 1, 0, ...st.steps)
        break
      case 'mayDiscard':
        if (p.hand.length >= st.n) { s.pending = { kind: 'choose', player, cardId, text, step: st, rest, next, deployed }; return }
        break
      case 'target': {
        if (st.other) { const src = sourceUnit(s, player, cardId); if (src) st.exclude = src.uid }
        const cands = targetsFor(db, s, player, st)
        if (!cands.length) { log(s, player, 'No units could be chosen'); break }
        s.pending = { kind: 'choose', player, cardId, text, step: st, rest, next, deployed }
        return
      }
    }
  }
  finishSteps(db, s, player, next, deployed)
}

// cards deployed by an effect get their own 【Deploy】 next
function finishSteps(db: CardDb, s: GameState, player: PlayerId, next: Continuation, deployed: string[]) {
  if (s.phase === 'over') return
  const [first, ...more] = deployed
  if (first && triggerText(db.get(first), 'Deploy')) {
    s.pending = null
    const text = triggerText(db.get(first), 'Deploy')!
    const steps = parseEffect(triggerBody(text))
    if (!steps) { s.pending = { kind: 'effect', player, cardId: first, trigger: 'Deploy', text, next }; return }
    log(s, player, `${nm(db, first)}: ${triggerBody(text)}`)
    return runSteps(db, s, player, first, text, steps, next, more)
  }
  resume(db, s, next)
}

// ---------- setup ----------
export interface DeckList { name: string; main: string[]; resources: string[] }

export function newGame(db: CardDb, a: DeckList, b: DeckList, seed: number, first: PlayerId = 0): GameState {
  const mk = (d: DeckList): PlayerState => ({
    name: d.name, deck: [...d.main], resourceDeck: [...d.resources], hand: [], shields: [], base: null,
    resources: 0, restedResources: 0, ex: 0, restedEx: 0, units: [], trash: [], redrawDone: false,
  })
  const s: GameState = {
    version: 0, rng: seed | 0, turn: 0, first, active: first, phase: 'setup', players: [mk(a), mk(b)],
    pending: { kind: 'redraw' }, battle: null, reveals: 0, winner: null, endReason: '', nextUid: 1, log: [],
  }
  for (const p of s.players) {
    shuffle(s, p.deck)
    shuffle(s, p.resourceDeck)
    p.hand = p.deck.splice(0, 5) // 6-2-1-5
  }
  log(s, null, s.players[first].name === 'You' ? 'You go first' : `${s.players[first].name} goes first`)
  void db
  return s
}

function startGame(s: GameState) {
  for (const p of s.players) {
    p.shields = p.deck.splice(0, 6) // 6-2-2
    p.base = { cardId: 'EX', damage: 0, rested: false } // 6-2-3
  }
  s.players[other(s.first)].ex = 1 // 6-2-4
  s.pending = null
  s.phase = 'main'
  s.turn = 1
  s.active = s.first
  startTurn(s)
}

function startTurn(s: GameState) {
  const p = s.players[s.active]
  // start phase: set everything active (7-2)
  for (const u of p.units) { if (u.frozen) { u.frozen = false; continue } u.rested = false }
  p.restedResources = 0
  p.restedEx = 0
  if (p.base) p.base.rested = false
  log(s, s.active, `Turn ${s.turn}: ${p.name}`)
  draw(s, s.active)
  if (s.phase === 'over') return
  // resource phase
  const r = p.resourceDeck.shift()
  if (r && p.resources + p.ex < MAX_RESOURCES) p.resources++
}

function endTurn(db: CardDb, s: GameState) {
  const pl = s.active, p = s.players[pl]
  // end phase: Repair (13-1-1), then hand limit (4-8-4)
  for (const u of p.units) {
    const r = unitKeywords(db, u).repair
    if (r > 0 && u.damage > 0) { u.damage = Math.max(0, u.damage - r); log(s, pl, `${nm(db, u.cardId)} recovered ${r} HP`) }
  }
  if (p.hand.length > HAND_LIMIT) { s.pending = { kind: 'discard', player: pl, count: p.hand.length - HAND_LIMIT }; return }
  for (const pp of s.players) for (const u of pp.units) { u.apMod = 0; delete u.kw; delete u.noAttack }
  delete s.usedOnce
  s.active = other(pl)
  s.turn++
  startTurn(s)
}

// ---------- combat ----------
function destroyUnit(db: CardDb, s: GameState, owner: PlayerId, uid: string) {
  const u = s.players[owner].units.find(x => x.uid === uid)
  if (!u) return
  log(s, owner, `${nm(db, u.cardId)} was destroyed`)
  removeUnit(s, owner, uid, 'trash')
}

// damage to the first card of the shield area: Base first, otherwise top shield(s) (8-5-2)
function hitShieldArea(db: CardDb, s: GameState, defender: PlayerId, amount: number, shieldsHit: number): string[] {
  const p = s.players[defender]
  if (p.base) {
    p.base.damage += amount
    const hp = p.base.cardId === 'EX' ? 3 : db.get(p.base.cardId)?.hp ?? 0
    const bname = p.base.cardId === 'EX' ? 'EX Base' : nm(db, p.base.cardId)
    if (p.base.damage >= hp) {
      log(s, defender, `${bname} took ${amount} and was destroyed`)
      if (p.base.cardId !== 'EX') p.trash.push(p.base.cardId)
      p.base = null
    } else log(s, defender, `${bname} took ${amount}`)
    return [] // excess damage doesn't carry over (5-5-6)
  }
  const broken = p.shields.splice(0, Math.min(shieldsHit, p.shields.length))
  if (broken.length) {
    s.reveals++
    log(s, defender, `${broken.length === 1 ? 'A shield was' : `${broken.length} shields were`} destroyed: ${broken.map(c => nm(db, c)).join(', ')}`)
  }
  return broken
}

// shields are revealed, Bursts may be used, then the cards go to the trash (13-2-5)
function handleBroken(db: CardDb, s: GameState, defender: PlayerId, broken: string[], next: Continuation) {
  const p = s.players[defender]
  const withBurst = broken.filter(c => hasTrigger(db.get(c), 'Burst'))
  for (const c of broken) if (!withBurst.includes(c)) p.trash.push(c)
  if (withBurst.length) s.pending = { kind: 'burst', player: defender, cards: withBurst, next }
  else resume(db, s, next)
}

function resume(db: CardDb, s: GameState, next: Continuation) {
  if (s.phase === 'over') return
  s.pending = null
  if (next.kind === 'block') return blockStep(db, s, next.battle)
  if (next.kind === 'battleEnd') { s.battle = null; return }
  if (next.kind === 'endTurn') return endTurn(db, s)
  if (next.kind === 'bursts') { s.pending = { kind: 'burst', player: next.player, cards: next.cards, next: next.next }; return }
}

function blockers(db: CardDb, s: GameState, b: Battle): UnitInPlay[] {
  const attacker = findUnit(s, b.attacker)
  if (!attacker || unitKeywords(db, attacker.unit).highManeuver) return [] // 13-1-6-1
  const def = s.players[other(b.attackerOwner)]
  return def.units.filter(u => !u.rested && unitKeywords(db, u).blocker && !(b.target.kind === 'unit' && b.target.uid === u.uid)) // 8-3-3
}

function blockStep(db: CardDb, s: GameState, b: Battle) {
  s.battle = b
  if (!findUnit(s, b.attacker)) { s.battle = null; return } // attacker left: battle ends (8-2-4)
  if (!b.blocked && blockers(db, s, b).length) { s.pending = { kind: 'block', player: other(b.attackerOwner), battle: b }; return }
  actionStep(db, s, b)
}

function hasActionPlay(db: CardDb, s: GameState, pl: PlayerId): boolean {
  const p = s.players[pl]
  return p.hand.some(c => hasTrigger(db.get(c), 'Action') && canPlay(db, p, c)) ||
    p.units.some(u => hasTrigger(db.get(u.cardId), 'Activate･Action') || (u.pilotId && hasTrigger(db.get(u.pilotId), 'Activate･Action')))
}

// action step: standby player first; skipped for players with nothing they could play (8-4)
function actionStep(db: CardDb, s: GameState, b: Battle, passes = 0) {
  const order: PlayerId[] = [other(b.attackerOwner), b.attackerOwner]
  for (let i = passes; i < 2; i++) {
    if (hasActionPlay(db, s, order[i])) { s.pending = { kind: 'action', player: order[i], passes: i, battle: b }; return }
  }
  damageStep(db, s, b)
}

function damageStep(db: CardDb, s: GameState, b: Battle) {
  s.pending = null
  const att = findUnit(s, b.attacker)
  if (!att) { s.battle = null; return }
  const defender = other(b.attackerOwner)
  const { ap } = unitStats(db, att.unit)
  const kw = unitKeywords(db, att.unit)

  if (b.target.kind === 'player') {
    const p = s.players[defender]
    if (!p.base && p.shields.length === 0) return lose(s, defender, `${nm(db, att.unit.cardId)} dealt battle damage with no shields left`) // 8-5-2-2
    const broken = hitShieldArea(db, s, defender, ap, kw.suppression ? 2 : 1)
    return handleBroken(db, s, defender, broken, { kind: 'battleEnd' })
  }

  const tgt = findUnit(s, b.target.uid)
  if (!tgt) { s.battle = null; return }
  const tStats = unitStats(db, tgt.unit)
  const aName = nm(db, att.unit.cardId), tName = nm(db, tgt.unit.cardId)
  let targetDestroyed = false
  if (kw.firstStrike) {
    // attacker hits first; a destroyed target deals nothing (13-1-5-2)
    tgt.unit.damage += ap
    if (tgt.unit.damage >= tStats.hp) targetDestroyed = true
    else att.unit.damage += tStats.ap
  } else {
    tgt.unit.damage += ap // simultaneous (8-5-3-2)
    att.unit.damage += tStats.ap
    targetDestroyed = tgt.unit.damage >= tStats.hp
  }
  log(s, b.attackerOwner, `${aName} (AP ${ap}) battled ${tName} (AP ${tStats.ap})`)
  const attackerDestroyed = att.unit.damage >= unitStats(db, att.unit).hp
  if (targetDestroyed) destroyUnit(db, s, tgt.owner, tgt.unit.uid)
  if (attackerDestroyed) destroyUnit(db, s, att.owner, att.unit.uid)

  // Breach: only during your turn, even if the attacker was destroyed too (13-1-2)
  if (targetDestroyed && kw.breach > 0 && b.attackerOwner === s.active) {
    const broken = hitShieldArea(db, s, defender, kw.breach, 1)
    return handleBroken(db, s, defender, broken, { kind: 'battleEnd' })
  }
  // 【Destroyed】 triggers for the players to resolve
  if (targetDestroyed && trigger(db, s, tgt.owner, tgt.unit.cardId, 'Destroyed', { kind: 'battleEnd' })) return
  s.battle = null
}

// ---------- actions ----------
export function apply(db: CardDb, prev: GameState, a: Action): GameState {
  const s: GameState = structuredClone(prev)
  if (s.phase === 'over') fail('The game is over')
  const me = s.players[a.player]
  const myTurn = s.active === a.player
  const free = !s.pending && !s.battle && s.phase === 'main'

  const needMain = () => { if (!myTurn || !free) fail("You can't do that right now") }
  const fromHand = (i: number) => { const c = me.hand[i]; if (!c) fail('No such card in hand'); return c }

  switch (a.type) {
    case 'redraw': {
      if (s.phase !== 'setup' || me.redrawDone) fail('Redraw is only at the start')
      if (a.redraw) {
        // whole hand to the bottom, draw 5, shuffle (6-2-1-6)
        me.deck.push(...me.hand)
        me.hand = me.deck.splice(0, 5)
        shuffle(s, me.deck)
        log(s, a.player, `${me.name} redrew`)
      }
      me.redrawDone = true
      if (s.players.every(p => p.redrawDone)) startGame(s)
      break
    }
    case 'deploy': {
      needMain()
      const id = fromHand(a.handIndex), c = db.get(id)
      if (c?.type !== 'unit') fail('Only Units can be deployed')
      if (!canPlay(db, me, id)) fail(level(me) < (c.level ?? 0) ? `Needs Lv.${c.level}` : 'Not enough active resources')
      if (me.units.length >= MAX_UNITS) {
        // full board: trash one of yours; it isn't destroyed (11-4-2)
        if (!a.replaceUid || !me.units.some(u => u.uid === a.replaceUid)) fail('Your board is full: pick a unit to replace')
        const out = me.units.find(u => u.uid === a.replaceUid)!
        log(s, a.player, `${nm(db, out.cardId)} was put in the trash to make room`)
        removeUnit(s, a.player, out.uid, 'trash')
      }
      pay(me, c.cost ?? 0)
      me.hand.splice(a.handIndex, 1)
      me.units.push({ uid: `u${s.nextUid++}`, cardId: id, rested: false, damage: 0, deployedTurn: s.turn, apMod: 0 })
      log(s, a.player, `${me.name} deployed ${c.name}`)
      trigger(db, s, a.player, id, 'Deploy', { kind: 'none' })
      break
    }
    case 'pair': {
      needMain()
      const id = fromHand(a.handIndex), c = db.get(id)
      if (!canPairAsPilot(c)) fail("That card can't be paired")
      const u = me.units.find(x => x.uid === a.unitUid)
      if (!u) fail('No such unit')
      if (u.pilotId) fail('That unit already has a pilot')
      if (!canPlay(db, me, id)) fail('Not enough resources')
      pay(me, c!.cost ?? 0)
      me.hand.splice(a.handIndex, 1)
      u.pilotId = id
      const linked = isLinked(db, u)
      log(s, a.player, `${c!.name} paired with ${nm(db, u.cardId)}${linked ? ' (Link)' : ''}`)
      if (!(linked && trigger(db, s, a.player, u.cardId, 'When Linked', { kind: 'none' })))
        trigger(db, s, a.player, u.cardId, 'When Paired', { kind: 'none' })
      break
    }
    case 'command': {
      const id = fromHand(a.handIndex), c = db.get(id)
      if (c?.type !== 'command') fail('Not a Command card')
      const inAction = s.pending?.kind === 'action' && s.pending.player === a.player
      const tag = inAction ? 'Action' : 'Main'
      if (!inAction) needMain()
      if (!hasTrigger(c, tag)) fail(`This card can't be played as 【${tag}】`)
      if (!canPlay(db, me, id)) fail('Not enough resources')
      pay(me, c.cost ?? 0)
      me.hand.splice(a.handIndex, 1)
      me.trash.push(id)
      log(s, a.player, `${me.name} played ${c.name}`)
      const next: Continuation = inAction && s.pending?.kind === 'action' ? { kind: 'block', battle: { ...s.pending.battle, blocked: true } } : { kind: 'none' }
      const text = triggerText(c, tag) ?? c.effect ?? ''
      s.pending = null
      startEffect(db, s, a.player, id, tag, text, next)
      break
    }
    case 'base': {
      needMain()
      const id = fromHand(a.handIndex), c = db.get(id)
      if (c?.type !== 'base') fail('Not a Base card')
      if (!canPlay(db, me, id)) fail('Not enough resources')
      pay(me, c.cost ?? 0)
      me.hand.splice(a.handIndex, 1)
      if (me.base && me.base.cardId !== 'EX') me.trash.push(me.base.cardId) // old base isn't destroyed (11-5-2)
      me.base = { cardId: id, damage: 0, rested: false }
      log(s, a.player, `${me.name} played ${c.name}`)
      trigger(db, s, a.player, id, 'Deploy', { kind: 'none' })
      break
    }
    case 'activate': {
      const isBase = a.uid === 'base'
      const u = isBase ? undefined : me.units.find(x => x.uid === a.uid)
      if (!isBase && !u) fail('No such unit')
      if (isBase && (!me.base || me.base.cardId === 'EX')) fail('Your Base has no ability')
      const inAction = s.pending?.kind === 'action' && s.pending.player === a.player
      const ids = isBase ? [me.base!.cardId] : [u!.cardId, u!.pilotId].filter(Boolean) as string[]
      const opts = ids.flatMap(id => activations(db, id).map(x => ({ ...x, id })))
        .filter(x => x.tag === 'Activate･Main' ? myTurn && free : inAction || (myTurn && free))
        .filter(x => !x.linkOnly || (u && isLinked(db, u)))
      if (!opts.length) fail("You can't use that ability right now")
      const key = (o: typeof opts[0]) => `${a.uid}:${o.id}:${o.index}`
      const o = opts.find(x => !(x.once && s.usedOnce?.includes(key(x)))) ?? fail('Already used this turn')
      const card = db.get(o.id)!
      const next: Continuation = inAction ? { kind: 'block', battle: { ...(s.pending as Extract<Pending, { kind: 'action' }>).battle, blocked: true } } : { kind: 'none' }
      const steps = o.cost ? parseEffect(o.body) : null
      if (!o.cost || !steps) {
        s.pending = { kind: 'effect', player: a.player, cardId: card.id, trigger: o.tag, text: o.line, next }
        log(s, a.player, `${me.name} activated ${card.name}`)
        break
      }
      // pay the cost
      const c = o.cost
      if (c.kind === 'restSelf') {
        if (isBase) { if (me.base!.rested) fail('Your Base is already rested'); me.base!.rested = true }
        else { if (u!.rested) fail('This unit is already rested'); u!.rested = true }
      } else if (c.kind === 'pay') pay(me, c.n)
      if (o.once) s.usedOnce = [...(s.usedOnce ?? []), key(o)]
      s.pending = null
      log(s, a.player, `${card.name}: ${o.body}`)
      if (c.kind === 'destroySelf' && u) destroyUnit(db, s, a.player, u.uid)
      runSteps(db, s, a.player, card.id, o.line, steps, next, [])
      break
    }
    case 'support': {
      needMain()
      const u = me.units.find(x => x.uid === a.uid), t = me.units.find(x => x.uid === a.targetUid)
      if (!u || !t || u === t) fail('Pick another friendly unit')
      const n = unitKeywords(db, u).support
      if (!n) fail('This unit has no Support')
      if (u.rested) fail('Support needs an active unit')
      u.rested = true
      t.apMod += n
      log(s, a.player, `${nm(db, u.cardId)} gave ${nm(db, t.cardId)} AP+${n} (Support)`)
      break
    }
    case 'attack': {
      needMain()
      const u = me.units.find(x => x.uid === a.uid)
      if (!u) fail('No such unit')
      if (!canAttack(db, s, u)) fail(u.rested ? 'Rested units can\'t attack' : 'Units can\'t attack the turn they\'re deployed')
      validateTarget(s, a.player, a.target)
      u.rested = true
      const b: Battle = { attacker: u.uid, attackerOwner: a.player, target: a.target }
      s.battle = b
      log(s, a.player, `${nm(db, u.cardId)} attacks ${a.target.kind === 'player' ? s.players[other(a.player)].name : nm(db, findUnit(s, a.target.uid)!.unit.cardId)}`)
      const atkCard = [u.cardId, u.pilotId].find(id => id && hasTrigger(db.get(id), 'Attack'))
      if (!(atkCard && trigger(db, s, a.player, atkCard, 'Attack', { kind: 'block', battle: b }))) blockStep(db, s, b)
      break
    }
    case 'block': {
      const p = s.pending
      if (p?.kind !== 'block' || p.player !== a.player) fail('Nothing to block')
      if (a.uid === null) { log(s, a.player, `${me.name} didn't block`); actionStep(db, s, { ...p.battle, blocked: true }); break }
      const blk = blockers(db, s, p.battle).find(u => u.uid === a.uid)
      if (!blk) fail("That unit can't block")
      blk.rested = true
      const b: Battle = { ...p.battle, target: { kind: 'unit', uid: blk.uid }, blocked: true }
      log(s, a.player, `${nm(db, blk.cardId)} blocked`)
      s.battle = b
      actionStep(db, s, b)
      break
    }
    case 'pass': {
      const p = s.pending
      if (p?.kind !== 'action' || p.player !== a.player) fail('Nothing to pass')
      actionStep(db, s, p.battle, p.passes + 1)
      break
    }
    case 'burst': {
      const p = s.pending
      if (p?.kind !== 'burst' || p.player !== a.player) fail('No Burst to answer')
      const [card, ...rest] = p.cards
      const c = db.get(card)
      // after this one: the next revealed shield, or carry on with the battle
      const after: Continuation = rest.length ? { kind: 'bursts', player: a.player, cards: rest, next: p.next } : p.next
      if (!a.use) { me.trash.push(card); log(s, a.player, `${me.name} skipped the Burst on ${nm(db, card)}`); resume(db, s, after); break }
      log(s, a.player, `${me.name} used the Burst on ${nm(db, card)}`)
      if (isSimpleBurst(c)) { me.hand.push(card); resume(db, s, after); break }
      me.trash.push(card)
      s.pending = null
      startEffect(db, s, a.player, card, 'Burst', triggerText(c, 'Burst') ?? '', after)
      break
    }
    case 'choose': {
      const p = s.pending
      if (p?.kind !== 'choose' || p.player !== a.player) fail('Nothing to choose')
      const st = p.step
      let rest = p.rest
      if (st.kind === 'discard' || st.kind === 'mayDiscard') {
        const idx = [...new Set(a.handIndexes ?? [])].sort((x, y) => y - x)
        const skip = st.kind === 'mayDiscard' && idx.length === 0
        if (!skip && (idx.length !== st.n || idx.some(i => !me.hand[i]))) fail(`Pick ${st.n} card${st.n === 1 ? '' : 's'} to discard`)
        for (const i of idx) me.trash.push(...me.hand.splice(i, 1))
        if (!skip) log(s, a.player, `${me.name} discarded ${st.n}`)
        if (st.kind === 'mayDiscard' && !skip) rest = [...st.then, ...rest]
      } else if (st.kind === 'target') {
        const ok = new Set(targetsFor(db, s, a.player, st).map(u => u.uid))
        const picks = [...new Set(a.uids ?? [])]
        const need = Math.min(st.min, ok.size)
        if (picks.length < need || picks.length > st.max || picks.some(u => !ok.has(u))) fail(need === st.max ? `Pick ${st.max}` : `Pick ${need === 0 ? 'up to' : `${need} to`} ${st.max}`)
        for (const uid of picks) for (const act of [st.action, ...(st.more ?? [])]) applyToUnit(db, s, a.player, uid, act)
      } else fail('Nothing to choose')
      s.pending = null
      runSteps(db, s, a.player, p.cardId, p.text, rest, p.next, p.deployed)
      break
    }
    case 'effectDone': {
      const p = s.pending
      if (p?.kind !== 'effect' || p.player !== a.player) fail('No effect to finish')
      resume(db, s, p.next)
      break
    }
    case 'manual': {
      // allowed on your own turn or while you're resolving an effect
      // only while resolving a card's text by hand
      const pend = s.pending
      if (pend?.kind !== 'effect' || pend.player !== a.player) fail('Use these while a card effect is being resolved')
      if (a.op === 'draw') {
        const left = drawAllowance(pend.text) - (pend.drawn ?? 0)
        if ((a.amount ?? 1) > left) fail(left > 0 ? `This card lets you draw ${left} more` : "This card doesn't let you draw")
        pend.drawn = (pend.drawn ?? 0) + (a.amount ?? 1)
      }
      manual(db, s, a.player, a.op, a.uid, a.amount ?? 1)
      break
    }
    case 'discard': {
      const p = s.pending
      if (p?.kind !== 'discard' || p.player !== a.player) fail('Nothing to discard')
      const [c] = me.hand.splice(a.handIndex, 1)
      if (!c) fail('No such card')
      me.trash.push(c)
      if (p.count > 1) s.pending = { ...p, count: p.count - 1 }
      else { s.pending = null; endTurn(db, s) }
      break
    }
    case 'endTurn': {
      needMain()
      endTurn(db, s)
      break
    }
    case 'concede': {
      lose(s, a.player, `${me.name} conceded`)
      break
    }
  }
  s.version++
  return s
}

// targets: the opposing player or a rested enemy unit (8-2-1)
function validateTarget(s: GameState, pl: PlayerId, t: Target) {
  if (t.kind === 'player') return
  const f = findUnit(s, t.uid)
  if (!f || f.owner === pl) fail('Pick an enemy unit')
  if (!f.unit.rested) fail('Only rested units can be attacked')
}

function manual(db: CardDb, s: GameState, pl: PlayerId, op: ManualOp, uid: string | undefined, n: number) {
  const me = s.players[pl]
  if (op === 'draw') { for (let i = 0; i < n; i++) draw(s, pl); log(s, pl, `${me.name} drew ${n} (card effect)`); return }
  const f = uid ? findUnit(s, uid) : null
  if (!f) fail('Pick a unit')
  const u = f.unit, name = nm(db, u.cardId)
  switch (op) {
    case 'damage': u.damage += n; log(s, pl, `${name} took ${n} damage (card effect)`); if (u.damage >= unitStats(db, u).hp) destroyUnit(db, s, f.owner, u.uid); break
    case 'recover': u.damage = Math.max(0, u.damage - n); log(s, pl, `${name} recovered ${n} HP (card effect)`); break
    case 'rest': u.rested = true; log(s, pl, `${name} was rested (card effect)`); break
    case 'setActive': u.rested = false; log(s, pl, `${name} was set active (card effect)`); break
    case 'destroy': destroyUnit(db, s, f.owner, u.uid); break
    case 'toHand': log(s, pl, `${name} returned to hand (card effect)`); removeUnit(s, f.owner, u.uid, 'hand'); break
    case 'apUp': u.apMod += n; log(s, pl, `${name} got AP+${n} this turn (card effect)`); break
    case 'apDown': u.apMod -= n; log(s, pl, `${name} got AP-${n} this turn (card effect)`); break
  }
}

// what the player at `pl` is allowed to see: hidden hands and decks become counts
export function viewFor(s: GameState, pl: PlayerId): GameState {
  const v = structuredClone(s)
  const opp = v.players[other(pl)]
  opp.hand = opp.hand.map(() => '?')
  for (const p of v.players) { p.deck = p.deck.map(() => '?'); p.shields = p.shields.map(() => '?'); p.resourceDeck = p.resourceDeck.map(() => '?') }
  return v
}

export { other }
