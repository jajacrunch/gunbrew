import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import * as pkg from '../engine-pkg/gunbrew_engine.js'
import { chooseAction } from './ai'
import { engineProblems, Match, prettyLog, REVEALS, sameMove } from './client'
import type { EngineDeck, MatchRecord } from './types'

const cards: { id: string; set: string; type: string; colour: string | null; name: string }[] =
  JSON.parse(readFileSync(resolve(__dirname, '../../../public/cards.json'), 'utf8'))
const byId = new Map(cards.map(c => [c.id, c]))

beforeAll(() => { pkg.initSync({ module: readFileSync(resolve(__dirname, '../engine-pkg/gunbrew_engine_bg.wasm')) }) })

function deck(colours: string[], seed: number): EngineDeck {
  let r = seed
  const rnd = () => (r = (r * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  const pool = cards.filter(c => c.colour && colours.includes(c.colour) && ['unit', 'pilot', 'command', 'base'].includes(c.type) && /^(GD0[1-6]|ST)/.test(c.set))
  const main: string[] = []
  while (main.length < 50) { const c = pool[Math.floor(rnd() * pool.length)]; if (main.filter(x => x === c.id).length < 4) main.push(c.id) }
  return { main, resources: Array(10).fill('R-001') }
}

describe('rules engine in the app', () => {
  it('accepts a legal deck and names cards it does not know yet', async () => {
    expect(await engineProblems(deck(['blue', 'green'], 1))).toEqual([])
    const gd07 = cards.find(c => c.set === 'GD07' && c.type === 'unit')!
    const d = deck(['blue', 'green'], 2); d.main[0] = gd07.id
    expect((await engineProblems(d)).join(' ')).toMatch(/unknown card/)
  })

  it('replays the same actions to the same game (for online play and takebacks)', async () => {
    const rec: MatchRecord = { engine: 1, seed: 42, decks: [deck(['red', 'white'], 3), deck(['purple', 'blue'], 4)], names: ['A', 'B'], actions: [] }
    const a = await Match.create(rec)
    for (let i = 0; i < 60 && !a.view(0).outcome; i++) {
      const acts = [...a.actions(0), ...a.actions(1)].filter(x => x.act !== 'Concede')
      a.apply(acts[i % acts.length])
    }
    const b = await Match.create(a.record)
    expect(JSON.stringify(b.view(0))).toBe(JSON.stringify(a.view(0)))
    expect(JSON.stringify(b.view(1))).toBe(JSON.stringify(a.view(1)))
  })

  it("never shows a player the other player's hand", async () => {
    const m = await Match.create({ engine: 1, seed: 7, decks: [deck(['green', 'red'], 5), deck(['white', 'blue'], 6)], names: ['A', 'B'], actions: [] })
    // answer the coin toss so hands are dealt
    while (m.view(0).players[0].hand.count === 0) { const a = [...m.actions(0), ...m.actions(1)].find(x => x.act !== 'Concede')!; m.apply(a) }
    const v = m.view(0)
    expect(v.players[0].hand.own.length).toBe(5)
    expect(v.players[1].hand.count).toBe(5)
    expect(v.players[1].hand.own).toEqual([])
    expect(v.players[1].hand.known).toEqual([])
  })

  it('AI vs AI games finish with a winner and only legal moves', async () => {
    const pairs = [['blue', 'green'], ['red', 'white'], ['purple', 'blue'], ['green', 'red'], ['white', 'purple'], ['red', 'blue']]
    let finished = 0
    for (let g = 0; g < 6; g++) {
      const m = await Match.create({ engine: 1, seed: g + 1, decks: [deck(pairs[g], g + 10), deck(pairs[(g + 3) % 6], g + 20)], names: ['A', 'B'], actions: [] })
      for (let step = 0; step < 1500 && !m.view(0).outcome; step++) {
        const p = m.actions(0).some(a => a.act !== 'Concede') ? 0 : 1
        const a = chooseAction(m, p, 'normal', () => 0.5)
        expect(a).not.toBeNull()
        m.apply(a!)
      }
      if (m.view(0).outcome) finished++
      m.free()
    }
    expect(finished).toBe(6)
  }, 120_000)

  it('the log reads in plain words', () => {
    const lines = prettyLog(['side 0: Start', 'P2: ST06-004 from Hand to Limbo', 'ST06-004 attacks side 0', 'battle damage: EXB-001 2', 'winners: [0]'],
      n => byId.get(n)?.name ?? n, ['You', 'AI'])
    expect(lines[0]).toBe('— Your turn —')
    expect(lines[1]).toMatch(/^AI played /)
    expect(lines.at(-1)).toBe('You win!')
  })
})

describe('built-in AI decks', () => {
  it('are 50 cards, legal, and playable by the engine', async () => {
    const { AI_DECKS, expand } = await import('../aiDecks')
    const { validateDeck } = await import('../../lib/rules')
    const db = new Map(cards.map(c => [c.id, c])) as unknown as Parameters<typeof validateDeck>[1]
    for (const d of AI_DECKS) {
      const main = expand(d.main)
      expect(main.length, d.name).toBe(50)
      const entries = [...d.main.map(([qty, cardId]) => ({ cardId, qty, zone: 'main' as const })), ...(d.resources ?? [[10, 'R-001']] as [number, string][]).map(([qty, cardId]) => ({ cardId, qty, zone: 'resource' as const }))]
      expect(validateDeck(entries, db).map(i => i.message), d.name).toEqual([])
      const resources = expand(d.resources ?? [[10, 'R-001']])
      expect(await engineProblems({ main, resources }), d.name).toEqual([])
      // colours match the name
      const cols = new Set(main.map(id => byId.get(id)?.colour).filter(Boolean))
      expect([...cols].sort(), d.name).toEqual([...d.colours].sort())
    }
  })

  it('lets you take back playing a card, but not a draw or a search', () => {
    expect(REVEALS.test('P1 reveals GD01-055')).toBe(false)
    expect(REVEALS.test('P1: GD01-055 from Hand to Limbo')).toBe(false)
    expect(REVEALS.test('P1: R-001 from ResourceDeck to Resources')).toBe(false)
    expect(REVEALS.test('P1: GD01-049 from Deck to Hand')).toBe(true)
    expect(REVEALS.test('P2: 1 hidden from Deck to Hand')).toBe(true)
    expect(REVEALS.test('P1 looks at the top 3 cards')).toBe(true)
  })

  it('matches a move even when the database reorders its keys', () => {
    expect(sameMove({ player: 0, act: { Pick: 'Yes' } }, { act: { Pick: 'Yes' }, player: 0 })).toBe(true)
    expect(sameMove({ player: 0, act: 'Pass' }, { player: 1, act: 'Pass' })).toBe(false)
  })
})
