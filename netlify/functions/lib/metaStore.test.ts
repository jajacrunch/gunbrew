import { describe, it, expect } from 'vitest'
import { upsertEvent, isBandaiEventUrl, findEventUrls, type MetaDb } from './metaStore'
import type { ParsedEvent } from '../../../src/lib/bandai'

function memDb() {
  const events: { id: string; source_url: string }[] = []
  const decks: { event_id: string; rank: number; player: string; colours: string[]; entries: unknown[] }[] = []
  const db: MetaDb = {
    async findEventByUrl(url) { return events.find(e => e.source_url === url)?.id ?? null },
    async insertEvent(ev) { const id = `e${events.length + 1}`; events.push({ id, source_url: ev.sourceUrl }); return id },
    async insertDecks(eventId, ds) { for (const d of ds) decks.push({ event_id: eventId, ...d }) },
  }
  return { db, events, decks }
}

const ev: ParsedEvent = {
  sourceUrl: 'https://d.bandai-tcg-plus.com/gcgja/tournament/sanctioned/A1/B2/single', name: 'Test', store: null, date: null,
  decks: [{ placing: 1, player: 'p1', cards: [
    { cardId: 'GD05-027', qty: 4, imageUrl: 'u' }, { cardId: 'ST01-001', qty: 4, imageUrl: 'u' }, { cardId: 'ZZ99-999', qty: 2, imageUrl: 'u' },
  ] }],
}
const colours = new Map([['GD05-027', 'green'], ['ST01-001', 'blue']])

describe('upsertEvent', () => {
  it('inserts once, then skips the same url', async () => {
    const m = memDb()
    expect(await upsertEvent(m.db, ev, colours)).toBe('inserted')
    expect(await upsertEvent(m.db, ev, colours)).toBe('skipped')
    expect(m.events).toHaveLength(1)
    expect(m.decks).toHaveLength(1)
  })
  it('derives colours and keeps unknown cards', async () => {
    const m = memDb()
    await upsertEvent(m.db, ev, colours)
    expect(m.decks[0].colours.sort()).toEqual(['blue', 'green'])
    expect(m.decks[0].entries).toContainEqual({ cardId: 'ZZ99-999', qty: 2, zone: 'main' })
  })
  it('event with no decks → empty, nothing written', async () => {
    const m = memDb()
    expect(await upsertEvent(m.db, { ...ev, decks: [] }, colours)).toBe('empty')
    expect(m.events).toHaveLength(0)
  })
})

describe('urls', () => {
  it('accepts only bandai gcg ja sanctioned single pages', () => {
    expect(isBandaiEventUrl(ev.sourceUrl)).toBe(true)
    expect(isBandaiEventUrl('https://evil.com/gcgja/tournament/sanctioned/A/B/single')).toBe(false)
    expect(isBandaiEventUrl('http://localhost:8888/x')).toBe(false)
  })
  it('finds event links in a list page, deduped and absolute', () => {
    const html = '<a href="/gcgja/tournament/sanctioned/A1/B2/single">x</a><a href="/gcgja/tournament/sanctioned/A1/B2/single">y</a><a href="/gcgja/tournament/sanctioned/C3/D4">z</a>'
    expect(findEventUrls(html)).toEqual([
      'https://d.bandai-tcg-plus.com/gcgja/tournament/sanctioned/A1/B2/single',
      'https://d.bandai-tcg-plus.com/gcgja/tournament/sanctioned/C3/D4/single',
    ])
  })
})
