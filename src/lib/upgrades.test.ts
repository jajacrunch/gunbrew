import { describe, it, expect } from 'vitest'
import type { MetaEvent } from '../data/store'
import type { Card, DeckEntry } from './types'
import { builtDeckName, rankBuildable } from './buildable'
import { ownLabel, ownedCounts } from './ownership'
import { cardList, listText, setTrade, setWant, tradeQty, wantQty } from './lists'
import { available, canPlay, goingSecond, level, nextTurn, play, redraw, startPractice } from './practice'

const main = (cardId: string, qty: number): DeckEntry => ({ cardId, qty, zone: 'main' })
const card = (p: Partial<Card>) => ({ id: 'A', name: 'A', type: 'unit', level: 1, cost: 1, ...p }) as Card
const have = (owned: number, priceYen?: number) => ({ owned, ordered: 0, priceYen })
const events: MetaEvent[] = [{ id: 'e', sourceUrl: '', name: 'Cup', store: null, eventDate: null, decks: [
  { id: 'low', rank: 1, player: 'p', colours: ['blue'], entries: [main('A', 4), main('B', 4)] },
  { id: 'high', rank: 2, player: 'q', colours: ['red'], entries: [main('A', 2), main('C', 2), { cardId: 'R-001', qty: 10, zone: 'resource' }] },
] }]

describe('what can I build', () => {
  it('ranks by share owned, capping copies at what the deck needs', () => {
    const r = rankBuildable(events, { A: have(9), C: have(1, 100) })
    expect(r.map(x => [x.deck.id, x.owned, x.need])).toEqual([['high', 3, 4], ['low', 4, 8]])
  })
  it('prices the rest only when every missing card has a price', () => {
    const r = rankBuildable(events, { A: have(4), C: have(0, 100) })
    expect(r.find(x => x.deck.id === 'high')!.priceYen).toBe(200)
    expect(r.find(x => x.deck.id === 'low')!.priceYen).toBeNull()
  })
  it('names decks within the 60 character limit', () => {
    expect(builtDeckName(['blue', 'green'], 'Cup', 1)).toBe('Blue/Green from Cup (#1)')
    const long = builtDeckName(['purple', 'white'], 'x'.repeat(90), 8)
    expect(long).toHaveLength(60)
    expect(long.endsWith('… (#8)')).toBe(true)
  })
})

describe('owned labels', () => {
  it('says nothing until some card is owned', () => {
    expect(ownedCounts({ A: have(0) })).toBeUndefined()
    expect(ownedCounts({ A: have(3) }, new Map([['A', 2]]))!.spare.get('A')).toBe(1)
  })
  it('labels shortfalls', () => {
    expect(ownLabel(3, 3, 3)).toBeNull()
    expect(ownLabel(3, 0, 0)).toBe('Unowned')
    expect(ownLabel(3, 1, 1)).toBe('Own 1/3')
    expect(ownLabel(3, 0, 4)).toBe('Own 0/3')
  })
})

describe('want and trade lists', () => {
  it('counts wants on top of what you have', () => {
    const i = setWant({ owned: 2, ordered: 1 }, 2)
    expect(i.wanted).toBe(5)
    expect(wantQty(i)).toBe(2)
    expect(setWant(i, 0).wanted).toBe(0)
  })
  it('only trades copies you own', () => {
    expect(setTrade({ owned: 2, ordered: 0 }, 5).trade).toBe(2)
    expect(tradeQty({ owned: 1, ordered: 0, trade: 3 })).toBe(1)
  })
  it('lists and formats them', () => {
    const col = { B: { owned: 2, ordered: 0, trade: 1 }, A: { owned: 0, ordered: 0, wanted: 3 } }
    expect(cardList(col, 'trade')).toEqual([{ cardId: 'B', qty: 1 }])
    expect(listText('Cards I want', cardList(col, 'want'), new Map([['A', card({})]]))).toBe('Cards I want\n3x A A')
  })
})

describe('practice', () => {
  const deck = [main('A', 20)]
  it('draws 5, redraws only once and only before turn 1', () => {
    const s = startPractice(deck)
    expect([s.hand.length, s.deck.length]).toEqual([5, 15])
    const r = redraw(s)
    expect([r.hand.length, r.deck.length, r.redrawn]).toEqual([5, 15, true])
    expect(redraw(r)).toBe(r)
    const t = nextTurn(s)
    expect(redraw(t)).toBe(t)
  })
  it('adds a card and a resource each turn (none drawn turn 1 going first), capped at 10', () => {
    let s = startPractice(deck)
    s = nextTurn(s)
    expect([s.turn, s.resources, s.hand.length]).toEqual([1, 1, 5])
    s = nextTurn(s)
    expect(s.hand.length).toBe(6)
    expect(nextTurn(goingSecond(startPractice(deck), true)).hand.length).toBe(6)
    for (let i = 0; i < 12; i++) s = nextTurn(s)
    expect(s.resources).toBe(10)
  })
  it('gives the second player one EX resource, used up only when needed', () => {
    let s = nextTurn(goingSecond(startPractice(deck), true))
    expect([level(s), available(s)]).toEqual([2, 2])
    const two = card({ level: 2, cost: 2 })
    expect(canPlay(s, two)).toBe(true)
    s = play(s, s.hand[0].uid, two)
    expect([s.ex, available(s), s.board.length]).toEqual([0, 0, 1])
    expect(canPlay(s, card({}))).toBe(false)
  })
  it('sends commands to the trash and allows an override', () => {
    const s = nextTurn(startPractice(deck))
    const big = card({ type: 'command', level: 7, cost: 7 })
    expect(canPlay(s, big)).toBe(false)
    const p = play(s, s.hand[0].uid, big)
    expect([p.trash.length, p.board.length, available(p)]).toEqual([1, 0, 0])
  })
})
