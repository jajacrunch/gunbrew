// Turns common card text into steps the engine can run. Anything it can't read fully returns null,
// and the players resolve that card by hand.

export type Filter = { trait?: string; link?: boolean; damaged?: boolean; maxHp?: number; hpEq?: number; maxLv?: number; minLv?: number; maxAp?: number; rested?: boolean; active?: boolean; blocker?: boolean }
export type UnitAction =
  | { kind: 'rest' } | { kind: 'setActive' } | { kind: 'destroy' } | { kind: 'toHand' }
  | { kind: 'damage'; n: number } | { kind: 'recover'; n: number } | { kind: 'ap'; n: number }
  | { kind: 'keyword'; kw: string } // e.g. "Breach 2", "High-Maneuver" until end of turn
  | { kind: 'noAttack' } | { kind: 'freeze' }

// checked when the effect runs; false skips the rest of that sentence
export type Cond =
  | { kind: 'selfDamaged' } | { kind: 'attackingPlayer' } | { kind: 'attackingUnit' }
  | { kind: 'selfApAtLeast'; n: number }
  | { kind: 'otherRested'; n: number; friendly: boolean }
  | { kind: 'otherTrait'; trait: string }
  | { kind: 'enemyHandAtLeast'; n: number }
  | { kind: 'friendlyBlocker' }
  | { kind: 'enemyUnitsAtLeast'; n: number }
  | { kind: 'myTurn' } | { kind: 'oppTurn' }
  | { kind: 'otherUnitsAtLeast'; n: number; trait?: string }
  | { kind: 'haveInPlay'; trait?: string; what: 'unit' | 'link' | 'pilot' }
  | { kind: 'restedAtLeast'; n: number }

export type Step =
  | { kind: 'draw'; n: number }
  | { kind: 'discard'; n: number }
  | { kind: 'shieldsToHand'; n: number }
  | { kind: 'placeEx'; n: number; rested: boolean }
  | { kind: 'placeResource'; n: number; rested: boolean }
  | { kind: 'deploySelf' }
  | { kind: 'toHandSelf' }
  | { kind: 'activate'; tag: 'Main' | 'Action' }
  | { kind: 'token'; name: string; ap: number; hp: number; blocker: boolean; rested: boolean; count: number }
  | { kind: 'target'; side: 'enemy' | 'friendly' | 'any'; min: number; max: number; filter: Filter; action: UnitAction; more?: UnitAction[]; optional: boolean; other?: boolean; exclude?: string }
  | { kind: 'self'; action: UnitAction }
  | { kind: 'all'; side: 'enemy' | 'friendly' | 'any'; filter: Filter; action: UnitAction }
  | { kind: 'allDraw'; n: number }
  | { kind: 'mill'; n: number }
  | { kind: 'readyResources'; n: number }
  | { kind: 'cond'; cond: Cond; steps: Step[] }
  | { kind: 'mayDiscard'; n: number; then: Step[] } // "You may discard 1. If you do, draw 1."

const num = (s: string) => Number(s)

function filterOf(s: string): Filter | null {
  const f: Filter = {}
  let rest = s.trim()
  const rules: [RegExp, (m: RegExpMatchArray) => void][] = [
    [/^with (\d+) or less HP/, m => { f.maxHp = num(m[1]) }],
    [/^with (\d+) HP/, m => { f.hpEq = num(m[1]) }],
    [/^with (\d+) or less AP/, m => { f.maxAp = num(m[1]) }],
    [/^with <Blocker>/, () => { f.blocker = true }],
    [/^that (?:is|are) Lv\.(\d+) or lower/, m => { f.maxLv = num(m[1]) }],
    [/^that (?:is|are) Lv\.(\d+) or higher/, m => { f.minLv = num(m[1]) }],
  ]
  for (let moved = true; moved && rest;) {
    moved = false
    for (const [re, set] of rules) {
      const m = rest.match(re)
      if (m) { set(m); rest = rest.slice(m[0].length).trim(); moved = true }
    }
  }
  return rest === '' ? f : null
}

function actionOf(s: string): UnitAction | null {
  const t = s.trim()
  if (/^Rest (it|them)\.$/.test(t)) return { kind: 'rest' }
  if (/^Set (it|them) as active\.$/.test(t)) return { kind: 'setActive' }
  if (/^Destroy (it|them)\.$/.test(t)) return { kind: 'destroy' }
  if (/^Return (it|them) to (its|their) owner's hands?\.$/.test(t)) return { kind: 'toHand' }
  let m = t.match(/^Deal (\d+) damage to (it|them)\.$/)
  if (m) return { kind: 'damage', n: num(m[1]) }
  m = t.match(/^(It|They) recovers? (\d+) HP\.$/)
  if (m) return { kind: 'recover', n: num(m[2]) }
  m = t.match(/^(It|They) gets? AP([+-])(\d+) during this (turn|battle)\.$/)
  if (m) return { kind: 'ap', n: (m[2] === '-' ? -1 : 1) * num(m[3]) }
  m = t.match(/^(It|They) gains? <([A-Za-z\- ]+?(?: \d+)?)> during this (turn|battle)\.$/)
  if (m && KWS.test(m[2])) return { kind: 'keyword', kw: m[2] }
  if (/^(It|They) can't attack during this turn\.$/.test(t)) return { kind: 'noAttack' }
  if (/^(It|They) won't be set as active during the start phase of your opponent's next turn\.$/.test(t)) return { kind: 'freeze' }
  return null
}

const KWS = /^(Blocker|High-Maneuver|First Strike|Suppression|Repair \d+|Breach \d+)$/

// "This Unit gets AP+2 during this turn." and friends
function selfAction(t: string): UnitAction | null {
  let m = t.match(/^This Unit gets AP([+-])(\d+)(?: during this (?:turn|battle))?\.$/)
  if (m) return { kind: 'ap', n: (m[1] === '-' ? -1 : 1) * num(m[2]) }
  m = t.match(/^This Unit gains <([A-Za-z\- ]+?(?: \d+)?)>(?: during this (?:turn|battle))?\.$/)
  if (m && KWS.test(m[1])) return { kind: 'keyword', kw: m[1] }
  if (/^Set this Unit as active\.$/.test(t)) return { kind: 'setActive' }
  if (/^Rest this Unit\.$/.test(t)) return { kind: 'rest' }
  m = t.match(/^This Unit recovers (\d+) HP\.$/)
  if (m) return { kind: 'recover', n: num(m[1]) }
  return null
}

function condOf(t: string): Cond | null {
  let m: RegExpMatchArray | null
  if (/^this Unit is damaged$/.test(t)) return { kind: 'selfDamaged' }
  if (/^you are attacking the enemy player$/.test(t) || /^this Unit is attacking the enemy player$/.test(t)) return { kind: 'attackingPlayer' }
  if (/^(?:this Unit|it) is attacking an enemy Unit$/.test(t)) return { kind: 'attackingUnit' }
  if ((m = t.match(/^this Unit has (\d+) or more AP$/))) return { kind: 'selfApAtLeast', n: num(m[1]) }
  if ((m = t.match(/^(?:there are )?(\d+) or more other rested (friendly )?Units are in play$/)) || (m = t.match(/^there are (\d+) or more other rested (friendly )?Units in play$/)))
    return { kind: 'otherRested', n: num(m[1]), friendly: !!m[2] }
  if ((m = t.match(/^you have another \(([^)]+)\) Unit in play$/)) || (m = t.match(/^another friendly \(([^)]+)\) Unit is in play$/))) return { kind: 'otherTrait', trait: m[1] }
  if ((m = t.match(/^an enemy player has (\d+) or more cards in their hand$/))) return { kind: 'enemyHandAtLeast', n: num(m[1]) }
  if (/^a friendly Unit with <Blocker> is in play$/.test(t)) return { kind: 'friendlyBlocker' }
  if ((m = t.match(/^(\d+) or more enemy Units are in play$/))) return { kind: 'enemyUnitsAtLeast', n: num(m[1]) }
  if (/^it is your turn$/.test(t)) return { kind: 'myTurn' }
  if (/^it is your opponent's turn$/.test(t)) return { kind: 'oppTurn' }
  if (/^you are attacking an enemy Unit$/.test(t)) return { kind: 'attackingUnit' }
  if ((m = t.match(/^you have (\d+) or more other (?:\(([^)]+)\) )?Units in play$/))) return { kind: 'otherUnitsAtLeast', n: num(m[1]), ...(m[2] ? { trait: m[2] } : {}) }
  if ((m = t.match(/^you have an? (?:\(([^)]+)\) )?(Unit|Link Unit|Pilot) in play$/)) || (m = t.match(/^an? friendly (?:\(([^)]+)\) )?(Unit|Link Unit|Pilot) is in play$/)))
    return { kind: 'haveInPlay', ...(m[1] ? { trait: m[1] } : {}), what: m[2] === 'Pilot' ? 'pilot' : m[2] === 'Link Unit' ? 'link' : 'unit' }
  if ((m = t.match(/^there are (\d+) or more rested Units in play$/))) return { kind: 'restedAtLeast', n: num(m[1]) }
  return null
}

// one sentence (or "Choose …. Do X." pair) → step
function parseSentence(s: string, next: string | undefined, after: string[] = []): { step: Step; used: number } | null {
  let m: RegExpMatchArray | null
  // "If this Unit is damaged, draw 1." / "If X and Y, …" — the rest of the sentence is parsed as its own sentence
  if (/^During your turn, if /.test(s)) s = s.replace(/^During your turn, if /, 'If it is your turn and ')
  if ((m = s.match(/^If (.+?), (.+)$/)) && !/^you do$/.test(m[1])) {
    const parts = m[1].split(/ and (?=it |this Unit |you |there |an |a )/)
    const conds = parts.map(condOf)
    if (conds.some(c => !c)) return null
    const body = m[2][0].toUpperCase() + m[2].slice(1)
    const inner = parseSentence(body, next, after)
    if (!inner) return null
    let step: Step = inner.step
    for (const c of conds.reverse()) step = { kind: 'cond', cond: c!, steps: [step] }
    return { step, used: inner.used }
  }
  const self = selfAction(s)
  if (self) return { step: { kind: 'self', action: self }, used: 1 }
  if ((m = s.match(/^(You may discard|Discard) (\d+)\.$/)) && next && /^If you do, /.test(next)) {
    const thenBody = next.replace(/^If you do, /, '')
    const inner = parseSentence(thenBody[0].toUpperCase() + thenBody.slice(1), after[0], after.slice(1))
    if (!inner) return null
    return { step: { kind: 'mayDiscard', n: num(m[2]), then: [inner.step] }, used: 1 + inner.used }
  }
  if ((m = s.match(/^All players draw (\d+)\.$/))) return { step: { kind: 'allDraw', n: num(m[1]) }, used: 1 }
  if (/^Place the top card of your deck into your trash\.$/.test(s)) return { step: { kind: 'mill', n: 1 }, used: 1 }
  if ((m = s.match(/^Place the top (\d+) cards of your deck into your trash\.$/))) return { step: { kind: 'mill', n: num(m[1]) }, used: 1 }
  if ((m = s.match(/^Choose (\d+) of your Resources\. Set (?:it|them) as active\.$/)) || ((m = s.match(/^Choose (\d+) of your Resources\.$/)) && next && /^Set (it|them) as active\.$/.test(next)))
    return { step: { kind: 'readyResources', n: num(m[1]) }, used: s.includes('Set') ? 1 : 2 }
  // "Deal 2 damage to all enemy Units that are Lv.3 or lower." / "Rest all enemy Units with 2 or less HP."
  if ((m = s.match(/^Deal (\d+) damage to all (enemy |friendly )?Units(.*)\.$/))) {
    const f = filterOf(m[3]); if (!f) return null
    return { step: { kind: 'all', side: m[2] ? (m[2].trim() as 'enemy' | 'friendly') : 'any', filter: f, action: { kind: 'damage', n: num(m[1]) } }, used: 1 }
  }
  if ((m = s.match(/^All (friendly |enemy )?Units(.*?) recover (\d+) HP\.$/))) {
    const f = filterOf(m[2]); if (!f) return null
    return { step: { kind: 'all', side: m[1] ? (m[1].trim() as 'enemy' | 'friendly') : 'any', filter: f, action: { kind: 'recover', n: num(m[3]) } }, used: 1 }
  }
  if ((m = s.match(/^(Rest|Destroy) all (enemy |friendly )?Units(.*)\.$/))) {
    const f = filterOf(m[3]); if (!f) return null
    return { step: { kind: 'all', side: m[2] ? (m[2].trim() as 'enemy' | 'friendly') : 'any', filter: f, action: { kind: m[1] === 'Rest' ? 'rest' : 'destroy' } }, used: 1 }
  }
  if ((m = s.match(/^Draw (\d+)\.$/))) return { step: { kind: 'draw', n: num(m[1]) }, used: 1 }
  if ((m = s.match(/^Then, discard (\d+)\.$/)) || (m = s.match(/^Discard (\d+)\.$/))) return { step: { kind: 'discard', n: num(m[1]) }, used: 1 }
  if ((m = s.match(/^Add (\d+) of your Shields to your hand\.$/))) return { step: { kind: 'shieldsToHand', n: num(m[1]) }, used: 1 }
  if ((m = s.match(/^Place (\d+) (rested )?EX Resources?\.$/))) return { step: { kind: 'placeEx', n: num(m[1]), rested: !!m[2] }, used: 1 }
  if ((m = s.match(/^Place (\d+) (rested )?Resources?\.$/))) return { step: { kind: 'placeResource', n: num(m[1]), rested: !!m[2] }, used: 1 }
  if (/^Add this card to your hand\.$/.test(s)) return { step: { kind: 'toHandSelf' }, used: 1 }
  if (/^Deploy this card\.$/.test(s)) return { step: { kind: 'deploySelf' }, used: 1 }
  if ((m = s.match(/^Activate this card's 【(Main|Action)】\.$/))) return { step: { kind: 'activate', tag: m[1] as 'Main' | 'Action' }, used: 1 }
  if ((m = s.match(/^Deploy (\d+) (rested )?\[([^\]]+)\]\((.*)\)\s*Unit tokens?\.$/))) {
    // [Zaku Ⅱ]((Zeon)･AP1･HP1･<Blocker>) — stats live inside the brackets
    const stats = m[4]
    const ap = stats.match(/AP(\d+)/), hp = stats.match(/HP(\d+)/)
    if (!ap || !hp) return null
    return { step: { kind: 'token', name: m[3], ap: num(ap[1]), hp: num(hp[1]), blocker: /<Blocker>/.test(stats), rested: !!m[2], count: num(m[1]) }, used: 1 }
  }
  // Choose 1 enemy Unit with 3 or less HP. Rest it.
  m = s.match(/^(You may choose|Choose) (\d+)(?: to (\d+))? (other )?(rested |damaged |active )?(enemy |friendly |of your )?(other )?(rested |damaged |active )?(\([^)]+\) )?(Link )?Units?(.*)\.$/)
  if (m && next) {
    const optional = m[1] === 'You may choose'
    const min = num(m[2]), max = m[3] ? num(m[3]) : min
    const side = m[6]?.trim() === 'enemy' ? 'enemy' : m[6] ? 'friendly' : 'any'
    const f = filterOf(m[11])
    const action = actionOf(next)
    if (f && m[9]) f.trait = m[9].trim().slice(1, -1)
    if (f && m[10]) f.link = true
    if (!f || !action) return null
    const st = (m[5] ?? m[8] ?? '').trim()
    if (st === 'rested') f.rested = true
    if (st === 'damaged') f.damaged = true
    if (st === 'active') f.active = true
    // follow-up sentences about the same unit: "Rest it. It won't be set as active …"
    const more: UnitAction[] = []
    let used = 2
    while (after[used - 2] && actionOf(after[used - 2])) { more.push(actionOf(after[used - 2])!); used++ }
    return { step: { kind: 'target', side, min: optional ? 0 : min, max, filter: f, action, ...(more.length ? { more } : {}), optional, ...(m[4] || m[7] ? { other: true } : {}) }, used }
  }
  return null
}

// the text after a trigger tag, e.g. "Choose 1 enemy Unit. Rest it." → steps, or null if any part isn't understood
export function parseEffect(body: string): Step[] | null {
  // drop reminder text like "(Rest this Unit to …)", keep trait names like "(Zeon)" and token stats
  const text = body.replace(/\([^()]*(\([^()]*\)[^()]*)*\)/g, m => (/^\(\(|･AP\d/.test(m) || /\]\(/.test(body) || !/[.。]/.test(m) ? m : '')).replace(/\s+/g, ' ').trim()
  if (!text) return null
  // keep token stat brackets intact while splitting sentences
  // sentences end with ". " or at the end; "Lv.4" doesn't split
  const sentences = text.replace(/\s+/g, ' ').split(/(?<=\.)\s+/).map(x => x.trim()).filter(Boolean)
  if (!sentences.length || sentences.some(x => !x.endsWith('.'))) return null
  const steps: Step[] = []
  for (let i = 0; i < sentences.length;) {
    const r = parseSentence(sentences[i], sentences[i + 1], sentences.slice(i + 2))
    if (!r) return null
    steps.push(r.step)
    i += r.used
  }
  return steps
}

// body of a trigger line without its tags: "【Deploy】Draw 1." → "Draw 1."
export function triggerBody(line: string): string {
  return line.replace(/^(?:【[^】]+】|\/)+/, '').trim()
}

export function describeTarget(step: Extract<Step, { kind: 'target' }>): string {
  const who = step.side === 'enemy' ? 'enemy ' : step.side === 'friendly' ? 'of your ' : ''
  const n = step.min === step.max ? `${step.max}` : `up to ${step.max}`
  return `Choose ${n} ${who}${step.max > 1 ? 'units' : 'unit'}`
}

// how many cards a card's text lets you draw, e.g. "Discard 1. If you do, draw 2." → 2; used to cap the manual Draw button
export function drawAllowance(text: string): number {
  let n = 0
  for (const m of text.matchAll(/\bdraw (\d+)/gi)) n += Number(m[1])
  return n
}
