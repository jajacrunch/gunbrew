import { describe, it, expect } from 'vitest'
import { groupEvents } from './events'

const b = (id: string, playedOn: string, eventType: string, deckName: string, result: 'W' | 'L' | 'D') =>
  ({ id, playedOn, eventType, deckName, result, deckId: null, opponentColours: [], opponentNote: '' })

describe('groupEvents', () => {
  // store order: newest first
  const list = [
    b('4', '2026-12-12', 'NTC', 'Nu', 'L'), b('3', '2026-12-12', 'NTC', 'Nu', 'W'), b('2', '2026-12-12', 'NTC', 'Nu', 'W'),
    b('5', '2026-12-12', 'Casual', 'Nu', 'W'),
    b('1', '2026-12-05', 'Shop Battle', 'CB', 'D'),
  ]
  const ev = groupEvents(list)
  it('one event per day + event type + deck, newest first', () => {
    expect(ev.map(e => [e.date, e.eventType, e.deckName])).toEqual([
      ['2026-12-12', 'NTC', 'Nu'], ['2026-12-12', 'Casual', 'Nu'], ['2026-12-05', 'Shop Battle', 'CB']])
  })
  it('rounds in play order with record', () => {
    expect(ev[0].rounds.map(r => r.id)).toEqual(['2', '3', '4'])
    expect(ev[0].record).toBe('2-1')
    expect(ev[2].record).toBe('0-0-1')
  })
})
