import { describe, it, expect, beforeEach } from 'vitest'
import { createLocalStore } from './localStore'
import { SEED_DECK_NAME } from './seed'

beforeEach(() => localStorage.clear())

describe('localStore', () => {
  it('seeds the starter deck and collection on first run only', async () => {
    const s = createLocalStore()
    const decks = await s.listDecks()
    expect(decks.map(d => d.name)).toEqual([SEED_DECK_NAME])
    expect((await s.getCollection())['GD05-017']).toEqual({ owned: 1, ordered: 3 })
    await s.deleteDeck(decks[0].id)
    expect(await createLocalStore().listDecks()).toEqual([])
  })
  it('saves, updates and finds decks by slug', async () => {
    const s = createLocalStore()
    const d = await s.saveDeck({ name: 'CB', visibility: 'private', entries: [{ cardId: 'GD01-001', qty: 4, zone: 'main' }] })
    expect(d.shareSlug).toMatch(/^[a-z0-9]{10}$/)
    const u = await s.saveDeck({ ...d, name: 'CB Green-Red' })
    expect(u.id).toBe(d.id)
    expect((await s.getDeckBySlug(d.shareSlug))?.name).toBe('CB Green-Red')
    expect(await s.listDecks()).toHaveLength(2)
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
    expect(await createLocalStore().listDecks()).toHaveLength(1)
  })
})
