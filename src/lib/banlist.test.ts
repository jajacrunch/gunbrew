import { describe, it, expect } from 'vitest'
import { validateDeck } from './rules'
import { isVanillaLv2 } from './banlist'
import type { Card, DeckEntry } from './types'

const unit = (id: string, extra: Partial<Card> = {}): Card =>
  ({ id, name: id, colour: 'green', type: 'unit', cost: 2, level: 3, set: id.slice(0, 4), imageUrl: '', effect: 'x', ap: 3, hp: 3, ...extra })
const vanilla = (id: string) => unit(id, { level: 2, cost: 1, ap: 2, hp: 2, effect: '' })

const cards = new Map<string, Card>()
const filler = Array.from({ length: 13 }, (_, i) => `GD02-${String(i + 1).padStart(3, '0')}`)
for (const id of filler) cards.set(id, unit(id))
for (const id of ['GD01-020', 'ST02-016', 'ST01-010', 'ST05-010', 'GD01-008', 'GD05-015']) cards.set(id, unit(id))
for (const id of ['GD01-035', 'GD05-027', 'GD06-063']) cards.set(id, vanilla(id))
cards.set('T-001', unit('T-001', { type: 'token' }))
cards.set('R-001', { ...unit('R-001'), type: 'resource', colour: null })

// 48 filler + 2 slots for the card under test
const deck = (extra: DeckEntry[]): DeckEntry[] => {
  const used = extra.reduce((n, e) => n + e.qty, 0)
  const out: DeckEntry[] = []
  let left = 50 - used
  for (const id of filler) { const q = Math.min(4, left); if (q > 0) out.push({ cardId: id, qty: q, zone: 'main' }); left -= q }
  return [...out, ...extra]
}
const codes = (e: DeckEntry[]) => validateDeck(e, cards).map(i => i.code)

describe('banlist', () => {
  it('banned card, even 1 copy → BANNED', () => {
    expect(codes(deck([{ cardId: 'GD01-020', qty: 1, zone: 'main' }]))).toEqual(['BANNED'])
  })
  it('restricted card: 2 ok, 3 → RESTRICTED', () => {
    expect(codes(deck([{ cardId: 'ST02-016', qty: 2, zone: 'main' }]))).toEqual([])
    expect(codes(deck([{ cardId: 'ST02-016', qty: 3, zone: 'main' }]))).toEqual(['RESTRICTED'])
  })
  it('banned pair together → BANNED_PAIR; either alone is fine', () => {
    expect(codes(deck([{ cardId: 'ST01-010', qty: 2, zone: 'main' }]))).toEqual([])
    expect(codes(deck([{ cardId: 'ST01-010', qty: 1, zone: 'main' }, { cardId: 'ST05-010', qty: 1, zone: 'main' }]))).toEqual(['BANNED_PAIR'])
    expect(codes(deck([{ cardId: 'GD01-008', qty: 1, zone: 'main' }, { cardId: 'GD05-015', qty: 1, zone: 'main' }]))).toEqual(['BANNED_PAIR'])
  })
  it('vanilla Lv.2 units: 4 of one is fine, two different → BANNED_PAIR', () => {
    expect(codes(deck([{ cardId: 'GD01-035', qty: 4, zone: 'main' }]))).toEqual([])
    expect(codes(deck([{ cardId: 'GD01-035', qty: 2, zone: 'main' }, { cardId: 'GD05-027', qty: 2, zone: 'main' }]))).toEqual(['BANNED_PAIR'])
  })
  it('vanilla group is detected from card stats, so new sets are covered', () => {
    expect(isVanillaLv2(cards.get('GD06-063')!)).toBe(true)
    expect(isVanillaLv2(unit('X', { level: 2, cost: 1, ap: 2, hp: 2, effect: 'Blocker' }))).toBe(false)
  })
  it('banned card in the considering list does not count', () => {
    expect(codes([...deck([]), { cardId: 'GD01-020', qty: 1, zone: 'consider' }])).toEqual([])
  })
  it('tokens or resource cards in the main deck → WRONG_ZONE', () => {
    expect(codes(deck([{ cardId: 'T-001', qty: 1, zone: 'main' }]))).toEqual(['WRONG_ZONE'])
    expect(codes(deck([{ cardId: 'R-001', qty: 1, zone: 'main' }]))).toEqual(['WRONG_ZONE'])
  })
  it('non-resource card in the resource deck → WRONG_ZONE', () => {
    expect(codes([...deck([]), { cardId: 'GD02-001', qty: 1, zone: 'resource' }])).toEqual(['WRONG_ZONE'])
  })
})

describe('banLabel', () => {
  it('labels banned and restricted cards only', async () => {
    const { banLabel } = await import('./banlist')
    expect(banLabel('GD01-020')).toBe('Banned')
    expect(banLabel('ST02-016')).toBe('Max 2')
    expect(banLabel('GD02-001')).toBeNull()
  })
  it('one zone message per card even with alt-art entries', () => {
    const e: DeckEntry[] = [...deck([]), { cardId: 'GD02-001', qty: 1, zone: 'resource' }, { cardId: 'GD02-001', qty: 1, zone: 'resource', art: 'p1' }]
    expect(codes(e)).toEqual(['WRONG_ZONE'])
  })
})
