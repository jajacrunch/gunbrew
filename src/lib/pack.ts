import type { Card } from './types'

export const PACK_SIZE = 12

// weights are approximate, just for fun (not Bandai's real pull rates)
const ANY_SLOT = { C: 70, U: 22, R: 6.5, LR: 1.5 }
const HIT_SLOT = { R: 85, LR: 15 }

type Tier = keyof typeof ANY_SLOT
export const tierOf = (c: Card): Tier | null =>
  c.rarity === 'C' || c.rarity === 'C+' ? 'C' : c.rarity === 'U' || c.rarity === 'R' || c.rarity === 'LR' ? c.rarity : null

export const isShiny = (c: Card) => c.rarity === 'R' || c.rarity === 'LR'

const RANK: Record<Tier, number> = { C: 0, U: 1, R: 2, LR: 3 }

export const packPool = (cards: Map<string, Card>, set: string) =>
  [...cards.values()].filter(c => c.set === set && tierOf(c) && c.type !== 'token' && c.type !== 'ex' && c.type !== 'resource')

export function openPack(pool: Card[], rng: () => number = Math.random): Card[] {
  const pulled: Card[] = []
  const pull = (weights: Partial<Record<Tier, number>>) => {
    // no repeats until the set runs short; rarities a set doesn't have are skipped
    const fresh = pool.filter(c => !pulled.includes(c))
    const from = [fresh, pool].find(list => list.some(c => weights[tierOf(c)!])) ?? pool
    const tiers = (Object.keys(weights) as Tier[]).filter(t => from.some(c => tierOf(c) === t))
    let roll = rng() * tiers.reduce((n, t) => n + weights[t]!, 0)
    const tier = tiers.find(t => (roll -= weights[t]!) < 0) ?? tiers[tiers.length - 1]
    const list = tier ? from.filter(c => tierOf(c) === tier) : from
    pulled.push(list[Math.floor(rng() * list.length)])
  }
  if (!pool.length) return []
  pull(HIT_SLOT) // the guaranteed rare or better
  while (pulled.length < PACK_SIZE) pull(ANY_SLOT)
  // best cards last, for the suspense
  return pulled.sort((a, b) => RANK[tierOf(a)!] - RANK[tierOf(b)!])
}
