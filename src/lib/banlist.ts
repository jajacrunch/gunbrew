import type { Card } from './types'

// Official list: gundam-gcg.com/en/news/01_279.html (Sep 25, 2026). Update when Bandai revises it.
export const BANLIST_DATE = '2026-09-25'
export const BANNED = new Set(['GD01-020'])
export const RESTRICTED: Record<string, number> = { 'ST02-016': 2 }
export const BANNED_PAIRS: [string, string][] = [
  ['ST01-010', 'ST05-010'],
  ['GD01-008', 'GD05-015'],
]

// Lv.2, cost 1, 2 AP, 2 HP units with no effect: any two different ones are a banned pair
export function isVanillaLv2(c: Card): boolean {
  return c.type === 'unit' && c.level === 2 && c.cost === 1 && c.ap === 2 && c.hp === 2 && !(c.effect ?? '').trim()
}

// short tag for card pictures
export function banLabel(cardId: string): string | null {
  if (BANNED.has(cardId)) return 'Banned'
  const max = RESTRICTED[cardId]
  return max !== undefined ? `Max ${max}` : null
}
