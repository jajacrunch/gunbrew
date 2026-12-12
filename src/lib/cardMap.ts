import type { Card, CardType, Colour } from './types'

interface RawPrint { setCode?: string; isAltArt?: boolean; imageUrl?: string }
export interface RawCard { cardNumber: string; name: string; type: string; color: string; cost?: number | null; lv?: number | null; ap?: number | null; hp?: number | null; effect?: string; trait?: string; prints?: RawPrint[] }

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
  const colour = r.color && r.color !== '-' ? (r.color.toLowerCase() as Colour) : null
  return {
    id: r.cardNumber, name: r.name, colour, type: mapType(r.type),
    cost: r.cost ?? null, level: r.lv ?? null,
    set: print?.setCode ?? r.cardNumber.split('-')[0],
    imageUrl: print?.imageUrl ?? '',
    effect: r.effect && r.effect !== '-' ? r.effect : '',
    ap: r.ap ?? null, hp: r.hp ?? null,
    trait: r.trait && r.trait !== '-' ? r.trait : '',
  }
}
