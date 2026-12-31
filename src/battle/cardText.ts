import type { Card } from '../lib/types'

export interface Keywords {
  blocker: boolean
  highManeuver: boolean
  firstStrike: boolean
  suppression: boolean
  repair: number
  breach: number
  support: number
}

const NONE: Keywords = { blocker: false, highManeuver: false, firstStrike: false, suppression: false, repair: 0, breach: 0, support: 0 }

// Keywords that always apply: lines that start with the keyword. Conditional ones ("While...", "【During Pair】")
// are left to the players, since the engine can't check every condition.
export function keywords(...cards: (Card | undefined)[]): Keywords {
  const k = { ...NONE }
  for (const c of cards) {
    for (const raw of (c?.effect ?? '').split('\n')) {
      const line = raw.trim()
      if (!line.startsWith('<')) continue
      for (const m of line.matchAll(/<([A-Za-z\- ]+?)(?: (\d+))?>/g)) {
        const n = Number(m[2] ?? 0)
        switch (m[1]) {
          case 'Blocker': k.blocker = true; break
          case 'High-Maneuver': k.highManeuver = true; break
          case 'First Strike': k.firstStrike = true; break
          case 'Suppression': k.suppression = true; break
          case 'Repair': k.repair += n; break
          case 'Breach': k.breach += n; break
          case 'Support': k.support += n; break
        }
      }
    }
  }
  return k
}

// the effect line that starts with a trigger tag, e.g. 【Deploy】 (a line can carry several tags, like 【Main】/【Action】)
const startsWith = (line: string, trigger: string) => {
  const tags = line.match(/^(?:【[^】]+】|\/)+/)?.[0] ?? ''
  return tags.includes(`【${trigger}】`)
}
export function triggerLines(card: Card | undefined, trigger: string): string[] {
  return (card?.effect ?? '').split('\n').filter(l => startsWith(l, trigger))
}
export function triggerText(card: Card | undefined, trigger: string): string | null {
  return (card?.effect ?? '').split('\n').find(l => startsWith(l, trigger)) ?? null
}

export function hasTrigger(card: Card | undefined, trigger: string): boolean {
  return (card?.effect ?? '').split('\n').some(l => startsWith(l, trigger))
}

// Burst text the engine can run itself
export function isSimpleBurst(card: Card | undefined): boolean {
  return /【Burst】Add this card to your hand\./.test(card?.effect ?? '')
}

// pilot name for link checks; Command cards with 【Pilot】[Name] act as that pilot
export function pilotName(card: Card | undefined): string {
  if (!card) return ''
  if (card.type === 'command') return /【Pilot】\[([^\]]+)\]/.exec(card.effect ?? '')?.[1] ?? card.name
  return card.name
}

export function canPairAsPilot(card: Card | undefined): boolean {
  return card?.type === 'pilot' || (card?.type === 'command' && /【Pilot】\[/.test(card.effect ?? ''))
}

// "[Amuro Ray]" matches a pilot whose name contains it; "(Academy) Trait" matches a pilot trait
export function meetsLink(unit: Card | undefined, pilot: Card | undefined): boolean {
  const link = unit?.link
  if (!link || !pilot) return false
  const name = pilotName(pilot)
  const trait = pilot.trait ?? ''
  return link.split(/\s*\/\s*|\s+or\s+/).some(part => {
    const n = /\[([^\]]+)\]/.exec(part)?.[1]
    if (n) return name.includes(n)
    const t = /\(([^)]+)\)/.exec(part)?.[1]
    return t ? trait.includes(`(${t})`) : false
  })
}
