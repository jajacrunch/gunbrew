// Turns common card text into steps the engine can run. Anything it can't read fully returns null,
// and the players resolve that card by hand.

export type Filter = { damaged?: boolean; maxHp?: number; hpEq?: number; maxLv?: number; minLv?: number; maxAp?: number; rested?: boolean; blocker?: boolean }
export type UnitAction =
  | { kind: 'rest' } | { kind: 'setActive' } | { kind: 'destroy' } | { kind: 'toHand' }
  | { kind: 'damage'; n: number } | { kind: 'recover'; n: number } | { kind: 'ap'; n: number }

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
  | { kind: 'target'; side: 'enemy' | 'friendly' | 'any'; min: number; max: number; filter: Filter; action: UnitAction; optional: boolean }

const num = (s: string) => Number(s)

function filterOf(s: string): Filter | null {
  const f: Filter = {}
  let rest = s.trim()
  const take = (re: RegExp, set: (m: RegExpMatchArray) => void) => { const m = rest.match(re); if (m) { set(m); rest = rest.replace(m[0], '').trim() } }
  take(/^with (\d+) or less HP/, m => { f.maxHp = num(m[1]) })
  take(/^with (\d+) HP/, m => { f.hpEq = num(m[1]) })
  take(/^with (\d+) or less AP/, m => { f.maxAp = num(m[1]) })
  take(/^with <Blocker>/, () => { f.blocker = true })
  take(/^that is Lv\.(\d+) or lower/, m => { f.maxLv = num(m[1]) })
  take(/^that is Lv\.(\d+) or higher/, m => { f.minLv = num(m[1]) })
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
  return null
}

// one sentence (or "Choose …. Do X." pair) → step
function parseSentence(s: string, next: string | undefined): { step: Step; used: number } | null {
  let m: RegExpMatchArray | null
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
  m = s.match(/^(You may choose|Choose) (\d+)(?: to (\d+))? (rested |damaged )?(enemy |friendly |of your )?Units?(.*)\.$/)
  if (m && next) {
    const optional = m[1] === 'You may choose'
    const min = num(m[2]), max = m[3] ? num(m[3]) : min
    const side = m[5]?.trim() === 'enemy' ? 'enemy' : m[5] ? 'friendly' : 'any'
    const f = filterOf(m[6])
    const action = actionOf(next)
    if (!f || !action) return null
    if (m[4] === 'rested ') f.rested = true
    if (m[4] === 'damaged ') f.damaged = true
    return { step: { kind: 'target', side, min: optional ? 0 : min, max, filter: f, action, optional }, used: 2 }
  }
  return null
}

// the text after a trigger tag, e.g. "Choose 1 enemy Unit. Rest it." → steps, or null if any part isn't understood
export function parseEffect(body: string): Step[] | null {
  const text = body.replace(/\([^()]*(\([^()]*\)[^()]*)*\)/g, m => (/^\(\(|･AP\d/.test(m) || /\]\(/.test(body) ? m : '')).trim()
  if (!text) return null
  // keep token stat brackets intact while splitting sentences
  // sentences end with ". " or at the end; "Lv.4" doesn't split
  const sentences = text.replace(/\s+/g, ' ').split(/(?<=\.)\s+/).map(x => x.trim()).filter(Boolean)
  if (!sentences.length || sentences.some(x => !x.endsWith('.'))) return null
  const steps: Step[] = []
  for (let i = 0; i < sentences.length;) {
    const r = parseSentence(sentences[i], sentences[i + 1])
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
