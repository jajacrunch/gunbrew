import { describe, it, expect, vi } from 'vitest'

// a database that hasn't had the "wanted" column added yet
const upserts: Record<string, unknown>[] = []
const missing = { data: null, error: { message: 'column collection.wanted does not exist' } }
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    from: () => ({
      select: async (cols: string) => (cols.includes('wanted') ? missing : { data: [{ card_id: 'A', owned: 2, ordered: 0, price_yen: 100 }], error: null }),
      upsert: async (row: Record<string, unknown>) => ('wanted' in row ? missing : (upserts.push(row), { data: null, error: null })),
      delete: () => ({ eq: () => ({ eq: async () => ({ data: null, error: null }) }) }),
    }),
  }),
}))

describe('collection before the buy-list database update', () => {
  it('still loads and saves owned counts and prices', async () => {
    const { createCloudStore } = await import('./cloudStore')
    const s = createCloudStore('https://x.supabase.co', 'key')
    expect(await s.getCollection()).toEqual({ A: { owned: 2, ordered: 0, priceYen: 100, wanted: 0 } })
    await s.setCollection('A', { owned: 3, ordered: 0, priceYen: 100 })
    expect(upserts).toEqual([{ user_id: 'u1', card_id: 'A', owned: 3, ordered: 0, price_yen: 100 }])
  })
  it('says what to do when adding to the buy list', async () => {
    const { createCloudStore } = await import('./cloudStore')
    await expect(createCloudStore('https://x.supabase.co', 'key').setCollection('A', { owned: 0, ordered: 0, wanted: 2 })).rejects.toThrow(/database update/)
  })
})
