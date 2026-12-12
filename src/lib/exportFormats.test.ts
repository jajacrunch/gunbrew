import { describe, it, expect } from 'vitest'
import { EXPORT_FORMATS, exportDeck, whatsappUrl, telegramUrl } from './exportFormats'
import { parseDeckText } from './extras'
import type { Card, DeckEntry } from './types'

const cards = new Map<string, Card>([
  ['GD01-008', { id: 'GD01-008', name: 'Guntank', colour: 'blue', type: 'unit', cost: 1, level: 2, set: 'GD01', imageUrl: '' }],
  ['ST03-008', { id: 'ST03-008', name: 'Zaku Ⅱ', colour: 'green', type: 'unit', cost: 1, level: 2, set: 'ST03', imageUrl: '' }],
])
const entries: DeckEntry[] = [
  { cardId: 'ST03-008', qty: 4, zone: 'main' }, { cardId: 'GD01-008', qty: 2, zone: 'main' }, { cardId: 'R-001', qty: 10, zone: 'resource' },
]
const out = (id: string) => exportDeck(id, { name: 'Test, "deck"', entries }, cards)

describe('exportDeck', () => {
  it('ExBurst / Mobile Suit Arena: "4 x ID", main deck only, sorted', () =>
    expect(out('exburst')).toBe('2 x GD01-008\n4 x ST03-008'))
  it('Limitless: "qty Name ID"', () => expect(out('limitless')).toBe('2 Guntank GD01-008\n4 Zaku Ⅱ ST03-008'))
  it('Egman: "qty ID Name"', () => expect(out('egman')).toBe('2 GD01-008 Guntank\n4 ST03-008 Zaku Ⅱ'))
  it('DeckPlanet: "qty Name [ID]"', () => expect(out('deckplanet')).toBe('2 Guntank [GD01-008]\n4 Zaku Ⅱ [ST03-008]'))
  it('Full list keeps resource deck', () => expect(out('text')).toContain('Resource\n10x R-001'))
  it('CSV quotes names and includes zone', () => {
    const csv = out('csv').split('\n')
    expect(csv[0]).toBe('quantity,card_number,name,deck')
    expect(csv).toContain('10,R-001,,resource')
  })
  it('JSON backup round-trips entries', () => expect(JSON.parse(out('json'))).toEqual({ app: 'gunbrew', version: 1, name: 'Test, "deck"', entries }))
  it('every text format can be imported back (main deck)', () => {
    for (const f of EXPORT_FORMATS.filter(f => f.importable)) {
      const back = parseDeckText(out(f.id)).filter(e => e.zone === 'main')
      expect(back.sort((a, b) => a.cardId.localeCompare(b.cardId)), f.id).toEqual([
        { cardId: 'GD01-008', qty: 2, zone: 'main' }, { cardId: 'ST03-008', qty: 4, zone: 'main' }])
    }
  })
})

describe('share links', () => {
  it('WhatsApp and Telegram encode the message', () => {
    expect(whatsappUrl('a b\nc')).toBe('https://wa.me/?text=a%20b%0Ac')
    expect(telegramUrl('hi there', 'https://x.app/d/abc')).toBe('https://t.me/share/url?url=https%3A%2F%2Fx.app%2Fd%2Fabc&text=hi%20there')
  })
})

describe('parseDeckInput', () => {
  it('reads a Gunbrew backup with its name', async () => {
    const { parseDeckInput } = await import('./exportFormats')
    expect(parseDeckInput(out('json'))).toEqual({ name: 'Test, "deck"', entries })
  })
  it('falls back to text for anything else', async () => {
    const { parseDeckInput } = await import('./exportFormats')
    expect(parseDeckInput('{broken\n4 x GD01-008').entries).toEqual([{ cardId: 'GD01-008', qty: 4, zone: 'main' }])
  })
})

describe('older backups', () => {
  it('still imports backups made before the rename', async () => {
    const { parseDeckInput } = await import('./exportFormats')
    const old = JSON.stringify({ app: 'hangar', version: 1, name: 'Old', entries })
    expect(parseDeckInput(old)).toEqual({ name: 'Old', entries })
  })
})
