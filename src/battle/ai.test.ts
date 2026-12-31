import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Card } from '../lib/types'
import { apply, newGame, type CardDb } from './engine'
import { aiAction, type Difficulty } from './ai'

const all = JSON.parse(readFileSync('public/cards.json', 'utf8')) as Card[]
const db: CardDb = new Map(all.map(c => [c.id, c]))
// 50-card two-colour decks from real cards: units, pilots, commands and bases
function deckOf(colours: string[], salt = 0) {
  const pool = all.filter(c => colours.includes(c.colour ?? '') && ['unit', 'pilot', 'command', 'base'].includes(c.type) && (c.level ?? 0) <= 7)
  // a different slice of the pool each game
  const start = (salt * 13) % Math.max(1, pool.length - 13)
  pool.push(...pool.splice(0, start))
  const main: string[] = []
  for (const c of pool) { if (main.length >= 50) break; main.push(c.id, c.id, c.id, c.id) }
  return { name: colours.join('/'), main: main.slice(0, 50), resources: Array(10).fill('R-001') }
}

describe('AI vs AI', () => {
  it.each(Array.from({ length: 60 }, (_, i) => i + 1))('seed %i: every move is legal and the game ends', seed => {
    const levels: Difficulty[] = ['easy', 'normal', 'hard']
    const pairs = [['green', 'white'], ['purple', 'red'], ['blue', 'white'], ['red', 'green'], ['blue', 'purple'], ['white', 'purple']]
    let s = newGame(db, deckOf(pairs[seed % 6], seed), deckOf(pairs[(seed + 3) % 6], seed * 7), seed, (seed % 2) as 0 | 1)
    let steps = 0
    while (s.phase !== 'over' && steps < 3000) {
      const who = s.phase === 'setup' ? (s.players[0].redrawDone ? 1 : 0) : (s.pending && 'player' in s.pending ? s.pending.player : s.active)
      const a = aiAction(db, s, who, levels[(seed + who) % 3])
      expect(a).not.toBeNull()
      s = apply(db, s, a!)
      steps++
    }
    expect(s.phase).toBe('over')
    expect(s.winner).not.toBeNull()
  })
})
