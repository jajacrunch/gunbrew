import { describe, it, expect } from 'vitest'
import { roomNeedsMe, shouldAskToPing, shouldPing } from './turnAlert'
import type { Room } from '../data/store'

const room = (p: Partial<Room>) => ({ host: 'h', guest: 'g', status: 'playing', version: 3, takeback: null, state: { waiting: 1 }, ...p }) as Room

describe('turn alerts', () => {
  it('pings only when it becomes my move while hidden and allowed', () => {
    expect(shouldPing(false, true, true, 'granted')).toBe(true)
    expect(shouldPing(true, true, true, 'granted')).toBe(false) // already knew
    expect(shouldPing(null, true, true, 'granted')).toBe(false) // just loaded
    expect(shouldPing(false, true, false, 'granted')).toBe(false) // looking at it
    expect(shouldPing(false, true, true, 'denied')).toBe(false)
  })
  it('asks once, only in a live game', () => {
    expect(shouldAskToPing(true, 'default', false)).toBe(true)
    expect([shouldAskToPing(false, 'default', false), shouldAskToPing(true, 'default', true), shouldAskToPing(true, 'granted', false), shouldAskToPing(true, 'unsupported', false)]).toEqual([false, false, false, false])
  })
  it('knows which room is waiting on me', () => {
    expect([roomNeedsMe(room({}), 'g'), roomNeedsMe(room({}), 'h')]).toEqual([true, false])
    expect(roomNeedsMe(room({ takeback: { by: 1, version: 3, prev: 0, text: '' } }), 'h')).toBe(true)
    expect(roomNeedsMe(room({ takeback: { by: 1, version: 2, prev: 0, text: '' } }), 'h')).toBe(false)
    expect(roomNeedsMe(room({ status: 'over' }), 'g')).toBe(false)
  })
})
