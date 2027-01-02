import { describe, expect, it } from 'vitest'
import { decodeDeck, encodeDeck, importLink } from './deckCode'
import { parseDeckInput } from './exportFormats'
import type { DeckEntry } from './types'

const entries: DeckEntry[] = [
  { cardId: 'GD01-001', qty: 4, zone: 'main' },
  { cardId: 'ST02-016', qty: 3, zone: 'main', art: 'ST02-016_p1' },
  { cardId: 'R-001', qty: 10, zone: 'resource' },
]

describe('deck code', () => {
  it('round trips name, zones and alt art', () => {
    const name = "Char's ~ Zaku / 赤 (v2)"
    expect(decodeDeck(encodeDeck(name, entries))).toEqual({ name, entries })
  })
  it('reads a whole link, also through the normal import parser', () => {
    const link = importLink('https://x.test', 'Wing', entries)
    expect(decodeDeck(link)?.entries).toEqual(entries)
    expect(parseDeckInput(link)).toEqual({ name: 'Wing', entries })
  })
  it('drops considering cards', () => {
    const code = encodeDeck('A', [...entries, { cardId: 'GD01-002', qty: 1, zone: 'consider' }])
    expect(decodeDeck(code)?.entries).toEqual(entries)
  })
  it('rejects junk', () => {
    for (const bad of ['', 'https://example.com', '2~a~GD01-001.4~', '1~a~nope~', '1~a~~', '1~%~GD01-001.4~']) expect(decodeDeck(bad)).toBeNull()
  })
})
