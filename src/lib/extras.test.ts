import { describe, it, expect } from 'vitest'
import { yuyuteiSearchUrl, toBuyList, winRates, parseDeckText, deckToText, matchupKey } from './extras'
import type { DeckEntry } from './types'

describe('yuyuteiSearchUrl', () => {
  it('builds the verified gcg search url', () =>
    expect(yuyuteiSearchUrl('GD05-027')).toBe('https://yuyu-tei.jp/sell/gcg/s/search?search_word=GD05-027'))
})

describe('toBuyList', () => {
  it('single cards added to the buy list count until you own them', () => {
    expect(toBuyList([], [], { S: { owned: 1, ordered: 0, wanted: 3 } })).toEqual([{ cardId: 'S', need: 3, owned: 1, ordered: 0, toBuy: 2 }])
    expect(toBuyList([], [], { S: { owned: 3, ordered: 0, wanted: 3 } })).toEqual([])
    // a deck that already needs more covers it
    expect(toBuyList([], [[{ cardId: 'S', qty: 4, zone: 'main' }]], { S: { owned: 0, ordered: 0, wanted: 2 } })[0].toBuy).toBe(4)
  })
  it('two built decks need two sets; a Want to build deck on top needs a third', () => {
    const d = [{ cardId: 'N', qty: 4, zone: 'main' as const }]
    expect(toBuyList([d, d], [d], { N: { owned: 9, ordered: 0 } })).toEqual([{ cardId: 'N', need: 12, owned: 9, ordered: 0, toBuy: 3 }])
  })
  const d1: DeckEntry[] = [{ cardId: 'A', qty: 4, zone: 'main' }, { cardId: 'B', qty: 2, zone: 'main' }]
  const d2: DeckEntry[] = [{ cardId: 'A', qty: 3, zone: 'main' }, { cardId: 'C', qty: 1, zone: 'main' }, { cardId: 'R', qty: 10, zone: 'resource' }]
  it('takes max needed across decks (not summed), minus owned and ordered, main deck only', () => {
    const col = { A: { owned: 1, ordered: 1 }, C: { owned: 1, ordered: 0 } }
    expect(toBuyList([], [d1, d2], col)).toEqual([
      { cardId: 'A', need: 4, owned: 1, ordered: 1, toBuy: 2 },
      { cardId: 'B', need: 2, owned: 0, ordered: 0, toBuy: 2 },
    ])
  })
  it('lists cards that are only ordered with toBuy 0 when includeOrdered', () => {
    const col = { A: { owned: 1, ordered: 3 }, B: { owned: 2, ordered: 0 } }
    expect(toBuyList([], [d1], col, { includeOrdered: true })).toEqual([{ cardId: 'A', need: 4, owned: 1, ordered: 3, toBuy: 0 }])
  })
})

describe('winRates', () => {
  const b = (deckName: string, opp: string[], result: 'W' | 'L' | 'D') => ({ deckName, opponentColours: opp, result })
  it('per deck and per matchup, draws excluded from pct', () => {
    const r = winRates([b('Nu', ['white', 'blue'], 'W'), b('Nu', ['blue', 'white'], 'L'), b('Nu', ['red'], 'W'), b('CB', ['red'], 'D')])
    expect(r.byDeck.Nu).toEqual({ w: 2, l: 1, d: 0, pct: 67 })
    expect(r.byDeck.CB).toEqual({ w: 0, l: 0, d: 1, pct: 0 })
    expect(r.byMatchup['blue-white']).toEqual({ w: 1, l: 1, d: 0, pct: 50 })
  })
  it('matchupKey sorts and handles unknown', () => {
    expect(matchupKey(['white', 'blue'])).toBe('blue-white')
    expect(matchupKey([])).toBe('unknown')
  })
})

describe('parseDeckText', () => {
  it('reads common formats and merges duplicates', () => {
    const t = `Main
4x GD01-008
GD05-027 x4
3 ST03-008
2 GD01-008
Resource
10 R-001`
    expect(parseDeckText(t)).toEqual([
      { cardId: 'GD01-008', qty: 6, zone: 'main' },
      { cardId: 'GD05-027', qty: 4, zone: 'main' },
      { cardId: 'ST03-008', qty: 3, zone: 'main' },
      { cardId: 'R-001', qty: 10, zone: 'resource' },
    ])
  })
  it('puts R-/RP- cards in resource even without a header, ignores junk', () => {
    expect(parseDeckText('1 RP-083\nhello\n4 gd05-017')).toEqual([
      { cardId: 'RP-083', qty: 1, zone: 'resource' }, { cardId: 'GD05-017', qty: 4, zone: 'main' }])
  })
  it('round-trips with deckToText', () => {
    const e: DeckEntry[] = [{ cardId: 'GD01-008', qty: 4, zone: 'main' }, { cardId: 'R-001', qty: 10, zone: 'resource' }]
    expect(parseDeckText(deckToText(e))).toEqual(e)
  })
})

describe('event types', () => {
  it('eventTypeFromName tags Bandai event names', async () => {
    const { eventTypeFromName } = await import('./extras')
    expect(eventTypeFromName('ニュータイプチャレンジ 2026 MISSION5（11月開催）')).toBe('NTC')
    expect(eventTypeFromName('ショップバトル 12月')).toBe('Shop Battle')
    expect(eventTypeFromName('Something else')).toBe('Other')
  })
  it('winRates can be limited to one event type', async () => {
    const { winRates } = await import('./extras')
    const r = winRates([
      { deckName: 'Nu', eventType: 'Shop Battle', opponentColours: ['red'], result: 'W' },
      { deckName: 'Nu', eventType: 'NTC', opponentColours: ['red'], result: 'L' },
    ], 'NTC')
    expect(r.byDeck.Nu).toEqual({ w: 0, l: 1, d: 0, pct: 0 })
  })
})
