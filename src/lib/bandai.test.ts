import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { cardIdFromImageUrl, parseTournament } from './bandai'

const html = readFileSync('test/fixtures/bandai-tournament.html', 'utf8')
const URL_ = 'https://d.bandai-tcg-plus.com/gcgja/tournament/sanctioned/x/y/single'

describe('cardIdFromImageUrl', () => {
  it.each([
    ['https://files.bandai-tcg-plus.com/card_image/GC-JA/P/GD01-008_P_dummy_JP_sample_260611.png', 'GD01-008'],
    ['https://files.bandai-tcg-plus.com/card_image/GC-JA/GD05/batch_GD05-020+_dummy_JP.png', 'GD05-020'],
    ['https://files.bandai-tcg-plus.com/card_image/GC-JA/GD05/batch_GD05-020%252B_dummy_JP.png', 'GD05-020'],
    ['/_next/image?url=https%3A%2F%2Ffiles.bandai-tcg-plus.com%2Fcard_image%2FGC-JA%2FST03%2FST03-008_dummy_JP.png&w=256', 'ST03-008'],
    ['https://files.bandai-tcg-plus.com/card_image/GC-JA/SC01/EXBP-011_dummy_JP.png', 'EXBP-011'],
  ])('%s → %s', (u, id) => expect(cardIdFromImageUrl(u)).toBe(id))
  it('non-card image → null', () => expect(cardIdFromImageUrl('/_next/static/logo.png')).toBeNull())
})

describe('parseTournament', () => {
  const ev = parseTournament(html, URL_)
  it('reads event header', () => {
    expect(ev.name).toContain('ニュータイプチャレンジ')
    expect(ev.sourceUrl).toBe(URL_)
  })
  it('finds 8 placings in order with players', () => {
    expect(ev.decks.map(d => d.placing)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(ev.decks[0].player).toBe('ひょーが')
  })
  it('each main deck sums to 50 and alt arts merge', () => {
    for (const d of ev.decks) expect(d.cards.reduce((n, c) => n + c.qty, 0)).toBe(50)
    const nu = ev.decks[0].cards.filter(c => c.cardId === 'GD05-020')
    expect(nu).toHaveLength(1)
    expect(nu[0].qty).toBe(2)
  })
  it('image urls are the raw files.bandai-tcg-plus.com url', () => {
    expect(ev.decks[0].cards[0].imageUrl).toMatch(/^https:\/\/files\.bandai-tcg-plus\.com\/card_image\//)
  })
})
