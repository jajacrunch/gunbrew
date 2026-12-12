import { describe, it, expect } from 'vitest'
import { diffEntries, newVersion, moveZone } from './versions'
import type { DeckEntry } from './types'

const e = (cardId: string, qty: number, zone: DeckEntry['zone'] = 'main'): DeckEntry => ({ cardId, qty, zone })

describe('diffEntries', () => {
  it('lists added, removed and changed counts; ignores considering', () => {
    const before = [e('A', 4), e('B', 2), e('C', 1), e('X', 2, 'consider')]
    const after = [e('A', 4), e('B', 3), e('D', 2), e('Y', 1, 'consider')]
    expect(diffEntries(before, after)).toEqual([
      { cardId: 'B', zone: 'main', from: 2, to: 3 },
      { cardId: 'C', zone: 'main', from: 1, to: 0 },
      { cardId: 'D', zone: 'main', from: 0, to: 2 },
    ])
  })
  it('no changes → []', () => expect(diffEntries([e('A', 4)], [e('A', 4)])).toEqual([]))
})

describe('newVersion', () => {
  it('numbers versions and copies the list', () => {
    const v1 = newVersion([], [e('A', 4)], '2026-12-12T10:00:00Z')
    const v2 = newVersion([v1], [e('A', 3)], '2026-12-13T10:00:00Z', 'after NTC')
    expect([v1.label, v2.label]).toEqual(['v1', 'v2 after NTC'])
    expect(v2.entries).toEqual([e('A', 3)])
  })
})

describe('moveZone', () => {
  it('moves all copies between deck and considering, merging', () => {
    expect(moveZone([e('A', 2), e('A', 1, 'consider')], 'A', 'main', 'consider')).toEqual([e('A', 3, 'consider')])
    expect(moveZone([e('A', 2, 'consider')], 'A', 'consider', 'main')).toEqual([e('A', 2)])
  })
})
