import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const saved: { id?: string; name: string; entries: unknown[] }[] = []
const col: Record<string, { owned: number; ordered: number }> = {}
vi.mock('../data', () => ({
  store: {
    getCollection: vi.fn(async () => ({ ...col })),
    setCollection: vi.fn(async (id: string, item: { owned: number; ordered: number }) => { col[id] = item }),
    saveDeck: vi.fn(async (d: { id?: string; name: string; entries: unknown[] }) => {
      saved.push(d)
      return { status: 'built', ...d, id: d.id ?? 'new1', shareSlug: 's', ownerId: 'me', visibility: 'friends', updatedAt: '' }
    }),
  },
}))
import { useAutosave, getLastDeck } from './useAutosave'

beforeEach(() => { saved.length = 0; for (const k of Object.keys(col)) delete col[k]; vi.useFakeTimers(); localStorage.clear() })

describe('useAutosave', () => {
  it('creates a new deck once, then updates it; remembers it as the last deck', async () => {
    const onCreated = vi.fn()
    const { result } = renderHook(() => useAutosave(undefined, onCreated))
    act(() => result.current.change({ name: 'CB', visibility: 'friends', entries: [] }))
    act(() => result.current.change({ name: 'CB', visibility: 'friends', entries: [{ cardId: 'A', qty: 1, zone: 'main' }] }))
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    expect(saved).toHaveLength(1) // debounced into one save
    expect(onCreated).toHaveBeenCalledTimes(1)
    act(() => result.current.change({ name: 'CB2', visibility: 'friends', entries: [] }))
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    expect(saved.map(s => s.id)).toEqual([undefined, 'new1'])
    expect(getLastDeck()).toBe('new1')
    expect(result.current.status).toBe('saved')
  })
  it('saves right away when the page is left', async () => {
    const { result, unmount } = renderHook(() => useAutosave('d1', () => {}))
    act(() => result.current.change({ name: 'X', visibility: 'friends', entries: [] }))
    unmount()
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(saved).toEqual([expect.objectContaining({ id: 'd1', name: 'X' })])
  })
  it('does nothing when nothing changed', async () => {
    const { unmount } = renderHook(() => useAutosave('d1', () => {}))
    unmount()
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    expect(saved).toHaveLength(0)
  })
})

describe('My decks count as owned', () => {
  it('saving a My decks deck raises owned counts; Want to build does not', async () => {
    const onOwned = vi.fn()
    const a = renderHook(() => useAutosave('d1', () => {}, onOwned))
    act(() => a.result.current.change({ name: 'Mine', visibility: 'friends', status: 'built', entries: [{ cardId: 'A', qty: 4, zone: 'main' }, { cardId: 'Z', qty: 2, zone: 'consider' }] }))
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    expect(col).toEqual({ A: { owned: 4, ordered: 0 } })
    expect(onOwned).toHaveBeenCalled()
    const b = renderHook(() => useAutosave('d2', () => {}))
    act(() => b.result.current.change({ name: 'Want', visibility: 'friends', status: 'wishlist', entries: [{ cardId: 'B', qty: 4, zone: 'main' }] }))
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    expect(col.B).toBeUndefined()
  })
})
