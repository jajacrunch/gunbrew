import { describe, expect, it } from 'vitest'
import { coloursFor, joinNote, opponentName, recentOpponents } from './quickLog'
import type { Battle } from '../data'

const b = (opponentNote: string, opponentColours: Battle['opponentColours'] = []): Battle =>
  ({ id: opponentNote, deckId: 'd', deckName: 'D', eventType: 'Casual', opponentNote, opponentColours, result: 'W', playedOn: '2027-01-02' })

describe('quick log', () => {
  it('keeps the score with the note from your side', () => {
    expect(joinNote(' Wing Zero ', '2-1', 'W')).toBe('Wing Zero (2-1)')
    expect(joinNote('Wing Zero', '2-1', 'L')).toBe('Wing Zero (1-2)')
    expect(joinNote('', '2-0', 'L')).toBe('(0-2)')
    expect(joinNote('Zeon', null, 'W')).toBe('Zeon')
    expect(opponentName('Wing Zero (2-1)')).toBe('Wing Zero')
    expect(opponentName('(0-2)')).toBe('')
  })
  it('suggests each recent opponent once and remembers colours', () => {
    const list = [b('Wing (2-1)'), b('wing', ['red']), b('Zeon'), b('')]
    expect(recentOpponents(list)).toEqual(['Wing', 'Zeon'])
    expect(coloursFor(list, 'WING')).toEqual(['red'])
    expect(coloursFor(list, '')).toEqual([])
  })
})
