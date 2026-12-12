import { describe, it, expect } from 'vitest'
import { colourSummary, titleCase } from './metaStats'

const d = (rank: number, colours: string[]) => ({ id: String(Math.random()), rank, player: 'p', colours, entries: [] }) as never
const ev = (decks: unknown[]) => ({ id: 'e', sourceUrl: '', name: '', store: null, eventDate: null, decks }) as never

describe('colourSummary', () => {
  it('counts top-8 appearances and wins per colour pair, order-independent', () => {
    const rows = colourSummary([ev([d(1, ['white', 'blue']), d(2, ['blue', 'white']), d(3, ['red'])]), ev([d(1, ['red']), d(2, ['blue', 'white'])])])
    expect(rows.map(r => [r.key, r.decks, r.wins, r.share])).toEqual([['blue-white', 3, 1, 60], ['red', 2, 1, 40]])
  })
  it('empty → []', () => expect(colourSummary([])).toEqual([]))
})
describe('titleCase', () => {
  it('capitalises words', () => expect(titleCase("char's zaku ⅱ")).toBe("Char's Zaku Ⅱ"))
})

describe('archetypeCard', () => {
  it('finds the highest-level unit with that name, case-insensitive', async () => {
    const { archetypeCard } = await import('./metaStats')
    const cs = [{ id: 'a', name: 'ZZ Gundam', type: 'unit', level: 5 }, { id: 'b', name: 'ZZ Gundam', type: 'unit', level: 7 }, { id: 'c', name: 'ZZ Gundam', type: 'pilot', level: 9 }]
    expect(archetypeCard('zz gundam', cs)?.id).toBe('b')
    expect(archetypeCard('nothing', cs)).toBeUndefined()
  })
})
