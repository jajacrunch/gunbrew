import type { Card, CardType, Colour } from './types'

interface RawPrint { cardId?: string; setCode?: string; isAltArt?: boolean; imageUrl?: string; rarity?: string }
export interface RawCard { cardNumber: string; name: string; type: string; color: string; cost?: number | null; lv?: number | null; ap?: number | null; hp?: number | null; effect?: string; trait?: string; sourceTitle?: string; link?: string | null; prints?: RawPrint[] }

function mapType(t: string): CardType {
  const s = t.toUpperCase()
  if (s.startsWith('EX')) return 'ex'
  if (s.includes('TOKEN')) return 'token'
  if (s === 'UNIT') return 'unit'
  if (s === 'PILOT') return 'pilot'
  if (s === 'COMMAND') return 'command'
  if (s === 'BASE') return 'base'
  return 'resource'
}

export function mapDeckodexCard(r: RawCard): Card {
  const print = r.prints?.find(p => !p.isAltArt) ?? r.prints?.[0]
  const seen = new Set<string>()
  const arts = (r.prints ?? []).filter(p => p.isAltArt && p.cardId && p.imageUrl && !seen.has(p.cardId) && seen.add(p.cardId))
    .map(p => ({ id: p.cardId!, rarity: p.rarity ?? '', imageUrl: p.imageUrl! }))
  const colour = r.color && r.color !== '-' ? (r.color.toLowerCase() as Colour) : null
  return {
    id: r.cardNumber, name: r.name, colour, type: mapType(r.type),
    cost: r.cost ?? null, level: r.lv ?? null,
    set: print?.setCode ?? r.cardNumber.split('-')[0],
    imageUrl: print?.imageUrl ?? '',
    effect: r.effect && r.effect !== '-' ? r.effect : '',
    ap: r.ap ?? null, hp: r.hp ?? null,
    trait: r.trait && r.trait !== '-' ? r.trait : '',
    series: r.sourceTitle && r.sourceTitle !== '-' ? r.sourceTitle : '',
    rarity: print?.rarity ?? '',
    ...(r.link && r.link !== '-' ? { link: r.link } : {}),
    ...(arts.length ? { arts } : {}),
  }
}

export interface CardSet { code: string; name: string; group: 'booster' | 'starter' | 'extra' | 'other'; count: number }
interface RawSet { code: string; name: string; type: string; releaseDate?: string }

// sets that have searchable cards, newest first within each group
export function buildSetList(cards: Card[], raw: RawSet[]): CardSet[] {
  const meta = new Map(raw.map(r => [r.code, r]))
  const counts = new Map<string, number>()
  for (const c of cards) if (c.type !== 'token' && c.type !== 'ex') counts.set(c.set, (counts.get(c.set) ?? 0) + 1)
  const groupOf = (code: string, type?: string): CardSet['group'] =>
    type === 'booster' || type === 'starter' || type === 'extra' ? type : /^GD\d/.test(code) ? 'booster' : /^ST\d/.test(code) ? 'starter' : 'other'
  const named = (code: string) => meta.get(code)?.name ?? (/^(R|RP)$/.test(code) ? 'Resources' : code)
  return [...counts].map(([code, count]) => ({ code, name: named(code), group: groupOf(code, meta.get(code)?.type), count }))
    .sort((a, b) => ['booster', 'starter', 'extra', 'other'].indexOf(a.group) - ['booster', 'starter', 'extra', 'other'].indexOf(b.group) || b.code.localeCompare(a.code, undefined, { numeric: true }))
}
