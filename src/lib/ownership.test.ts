import { describe, it, expect } from 'vitest'
import { takenBy, spareView, fromView, ownAdded, missingFor, withOwnedDelta } from './ownership'
import type { DeckEntry } from './types'

const e = (cardId: string, qty: number, zone: DeckEntry['zone'] = 'main'): DeckEntry => ({ cardId, qty, zone })

describe('ownership', () => {
  const decks = [
    { id: 'a', status: 'built' as const, entries: [e('N', 4), e('X', 2, 'consider')] },
    { id: 'b', status: 'built' as const, entries: [e('N', 2)] },
    { id: 'w', status: 'wishlist' as const, entries: [e('N', 4)] },
  ]
  it('My decks hold their cards; Want to build and Considering do not', () => {
    expect(takenBy(decks)).toEqual(new Map([['N', 6]]))
    expect(takenBy(decks, 'a')).toEqual(new Map([['N', 2]]))
  })
  it('a second copy of a built deck needs its own cards', () => {
    const spare = new Map(Object.entries(spareView({ N: { owned: 6, ordered: 0 } }, takenBy(decks))).map(([k, v]) => [k, v.owned]))
    expect(missingFor(decks[2].entries, spare)).toEqual(new Map([['N', 4]]))
  })
  it('changes on the spare view map back to the real collection', () => {
    const col = { N: { owned: 2, ordered: 0 } }
    const view = spareView(col, new Map([['N', 4]]))
    expect(view.N.owned).toBe(0)
    expect(fromView({ N: { owned: 0, ordered: 3 } }, view, col)).toEqual({ N: { owned: 2, ordered: 3 } })
    expect(fromView({ N: { owned: 4, ordered: 0 } }, view, col)).toEqual({ N: { owned: 6, ordered: 0 } })
  })
  it('adding to a built deck owns the new copies but keeps missing ones missing', () => {
    expect(ownAdded([], [e('N', 4)], new Map())).toEqual(new Map([['N', 4]]))
    // 4 in deck, 1 marked missing (3 spare), add a 5th: still 1 missing
    expect(ownAdded([e('N', 4)], [e('N', 5)], new Map([['N', 3]]))).toEqual(new Map([['N', 1]]))
    expect(ownAdded([e('N', 4)], [e('N', 2)], new Map([['N', 4]]))).toEqual(new Map())
    expect(ownAdded([], [e('N', 2, 'consider')], new Map())).toEqual(new Map())
  })
  it('owned changes keep price and take arrivals off the ordered count', () => {
    expect(withOwnedDelta({ N: { owned: 1, ordered: 3, priceYen: 50 } }, new Map([['N', 2]]))).toEqual({ N: { owned: 3, ordered: 1, priceYen: 50 } })
    expect(withOwnedDelta({ N: { owned: 0, ordered: 0 } }, new Map([['N', -1]]))).toEqual({ N: { owned: 0, ordered: 0 } })
  })
})
