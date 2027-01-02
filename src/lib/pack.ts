import type { Card } from './types'

export const PACK_SIZE = 12

// Rates follow fan openings of real boxes (e.g. 312 Stardust Trails packs, tcgtalk.com):
// 24 packs a box, at least 2 Rares in every pack, about 8 Legend Rares a box (1 pack in 3),
// about 2 alt arts a box. Bandai doesn't publish official rates, so these are close, not exact.
const SLOTS = { C: 7, U: 3, R: 2 } // 12 cards
const LR_CHANCE = { booster: 1 / 3, extra: 1 / 4 } // one Rare slot becomes a Legend Rare
const ALT_CHANCE = 0.09 // one card in the pack is its alt-art version
const ANY_SLOT = { C: 70, U: 22, R: 6.5, LR: 1.5 } // for odd small sets
const HIT_SLOT = { R: 85, LR: 15 }

type Tier = keyof typeof ANY_SLOT
const base = (r?: string) => r?.replace(/\+/g, '')
export const tierOf = (c: Card): Tier | null => { const r = base(c.rarity); return r === 'C' || r === 'U' || r === 'R' || r === 'LR' ? r : null }

// alt arts show as R+, LR+ and so on, and count as hits
export const isShiny = (c: Card) => base(c.rarity) === 'R' || base(c.rarity) === 'LR' || !!c.rarity?.includes('+')
export const isAlt = (c: Card) => !!c.rarity?.includes('+')

const RANK: Record<Tier, number> = { C: 0, U: 1, R: 2, LR: 3 }

export const packPool = (cards: Map<string, Card>, set: string) =>
  [...cards.values()].filter(c => c.set === set && tierOf(c) && c.type !== 'token' && c.type !== 'ex' && c.type !== 'resource')

export function openPack(pool: Card[], rng: () => number = Math.random, kind: 'booster' | 'extra' = 'booster'): Card[] {
  if (!pool.length) return []
  const pulled: Card[] = []
  const from = (t: Tier) => pool.filter(c => tierOf(c) === t)
  const take = (list: Card[]) => {
    // no repeats until the set runs short
    const fresh = list.filter(c => !pulled.includes(c))
    const src = fresh.length ? fresh : list
    pulled.push(src[Math.floor(rng() * src.length)])
  }
  const has = (t: Tier) => from(t).length > 0
  if (has('C') && has('U') && has('R')) {
    // a normal booster: 7 Commons, 3 Uncommons, 2 Rares, and sometimes a Legend Rare in a Rare slot
    for (let i = 0; i < SLOTS.C; i++) take(from('C'))
    for (let i = 0; i < SLOTS.U; i++) take(from('U'))
    take(from('R'))
    take(has('LR') && rng() < LR_CHANCE[kind] ? from('LR') : from('R'))
  } else {
    // small or odd sets (starters): weighted slots, one guaranteed hit
    const pull = (weights: Partial<Record<Tier, number>>) => {
      const tiers = (Object.keys(weights) as Tier[]).filter(has)
      let roll = rng() * tiers.reduce((n, t) => n + weights[t]!, 0)
      const tier = tiers.find(t => (roll -= weights[t]!) < 0) ?? tiers[tiers.length - 1]
      take(tier ? from(tier) : pool)
    }
    pull(HIT_SLOT)
    while (pulled.length < PACK_SIZE) pull(ANY_SLOT)
  }
  // now and then one card comes as its alt art (same card, special picture)
  const out = pulled.map(c => ({ ...c }))
  if (rng() < ALT_CHANCE) {
    const withArt = out.filter(c => c.arts?.length)
    const pick = withArt[Math.floor(rng() * withArt.length)]
    const art = pick?.arts?.[0]
    if (pick && art) Object.assign(pick, { imageUrl: art.imageUrl, rarity: art.rarity ?? `${pick.rarity}+` })
  }
  // best cards last, for the suspense; an alt art beats its plain rarity
  const score = (c: Card) => RANK[tierOf(c)!] * 2 + (isAlt(c) ? 1 : 0)
  return out.sort((a, b) => score(a) - score(b))
}
