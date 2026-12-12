import { describe, it, expect, beforeEach } from 'vitest'
import { createLocalStore } from './localStore'

beforeEach(() => localStorage.clear())

describe('localStore', () => {
  it('starts empty: no decks, cards or battles', async () => {
    const s = createLocalStore()
    expect(await s.listDecks()).toEqual([])
    expect(await s.getCollection()).toEqual({})
    expect(await s.listBattles()).toEqual([])
  })
  it('saves, updates and finds decks by slug', async () => {
    const s = createLocalStore()
    const d = await s.saveDeck({ name: 'CB', visibility: 'private', entries: [{ cardId: 'GD01-001', qty: 4, zone: 'main' }] })
    expect(d.shareSlug).toMatch(/^[a-z0-9]{10}$/)
    const u = await s.saveDeck({ ...d, name: 'CB Green-Red' })
    expect(u.id).toBe(d.id)
    expect((await s.getDeckBySlug(d.shareSlug))?.name).toBe('CB Green-Red')
    expect(await s.listDecks()).toHaveLength(1)
  })
  it('collection and battles persist across instances', async () => {
    await createLocalStore().setCollection('ST03-008', { owned: 4, ordered: 0 })
    const b = await createLocalStore().addBattle({ deckId: null, deckName: 'Nu', eventType: 'Shop Battle', opponentColours: ['red'], opponentNote: '', result: 'W', playedOn: '2026-12-12' })
    const s = createLocalStore()
    expect((await s.getCollection())['ST03-008'].owned).toBe(4)
    expect((await s.listBattles()).map(x => x.id)).toEqual([b.id])
    await s.deleteBattle(b.id)
    expect(await s.listBattles()).toEqual([])
  })
  it('social features throw a helpful error', async () => {
    await expect(createLocalStore().follow('x')).rejects.toThrow(/online/)
  })
  it('survives corrupt storage', async () => {
    localStorage.setItem('gcg:v1', '{not json')
    expect(await createLocalStore().listDecks()).toEqual([])
  })
})

describe('localStore prices', () => {
  it('keeps a price even when nothing is owned or ordered', async () => {
    await createLocalStore().setCollection('GD05-027', { owned: 0, ordered: 0, priceYen: 30 })
    expect((await createLocalStore().getCollection())['GD05-027']).toEqual({ owned: 0, ordered: 0, priceYen: 30 })
  })
})

describe('deck status', () => {
  it('defaults to built, keeps wishlist, and survives updates', async () => {
    const s = createLocalStore()
    const a = await s.saveDeck({ name: 'Mine', visibility: 'friends', entries: [] })
    const b = await s.saveDeck({ name: 'Want', visibility: 'friends', entries: [], status: 'wishlist' })
    await s.saveDeck({ id: b.id, name: 'Want 2', visibility: 'friends', entries: [] })
    expect(a.status).toBe('built')
    expect((await s.getDeck(b.id))?.status).toBe('wishlist')
  })
})
