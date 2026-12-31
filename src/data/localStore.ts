// Single-user store in browser storage, used when Supabase isn't configured.
import type { Deck } from '../lib/types'
import type { CollectionItem } from '../lib/extras'
import type { PriceEntry, PriceTarget } from '../lib/prices'
import { NeedsCloudError, type Battle, type Store, type YytRow } from './store'

const KEY = 'gcg:v1'
const ME = { id: 'local', username: 'me' }
interface State { decks: Deck[]; collection: Record<string, CollectionItem>; battles: Battle[]; prices?: PriceEntry[]; priceTargets?: PriceTarget[]; yyt?: YytRow[] }

const rid = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('')
const now = () => new Date().toISOString()

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as State
  } catch { /* corrupt or blocked storage → start fresh */ }
  return { decks: [], collection: {}, battles: [] }
}

export function createLocalStore(): Store {
  let state = load()
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* storage full/blocked */ } }
  save()
  const cloud = async (): Promise<never> => { throw new NeedsCloudError() }

  return {
    mode: 'local',
    me: async () => ME,
    needsUsername: async () => false,
    setUsername: cloud, signIn: cloud, signUp: cloud, resetPassword: cloud, updatePassword: cloud, signOut: async () => {},
    onAuthChange: () => () => {},

    listDecks: async (ownerId) => (ownerId && ownerId !== ME.id ? [] : [...state.decks].map(d => ({ ...d, status: d.status ?? 'built' })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))),
    getDeck: async id => { const d = state.decks.find(d => d.id === id); return d ? { ...d, status: d.status ?? 'built', notes: d.notes ?? '', versions: d.versions ?? [] } : null },
    getDeckBySlug: async slug => state.decks.find(d => d.shareSlug === slug) ?? null,
    async saveDeck(draft) {
      const existing = draft.id ? state.decks.find(d => d.id === draft.id) : undefined
      const deck: Deck = existing
        ? { ...existing, name: draft.name, visibility: draft.visibility, entries: draft.entries, status: draft.status ?? existing.status ?? 'built', notes: draft.notes ?? existing.notes ?? '', versions: draft.versions ?? existing.versions ?? [], updatedAt: now() }
        : { id: rid(), ownerId: ME.id, shareSlug: rid(), name: draft.name, visibility: draft.visibility, entries: draft.entries, status: draft.status ?? 'built', notes: draft.notes ?? '', versions: draft.versions ?? [], updatedAt: now() }
      state = { ...state, decks: [deck, ...state.decks.filter(d => d.id !== deck.id)] }
      save()
      return deck
    },
    async deleteDeck(id) { state = { ...state, decks: state.decks.filter(d => d.id !== id) }; save() },

    getCollection: async () => ({ ...state.collection }),
    async setCollection(cardId, item) {
      const collection = { ...state.collection }
      if (item.owned === 0 && item.ordered === 0 && item.priceYen == null && !item.wanted) delete collection[cardId]
      else collection[cardId] = item
      state = { ...state, collection }; save()
    },

    listPrices: async () => [...(state.prices ?? [])],
    async savePrice(p) {
      const x: PriceEntry = { ...p, id: p.id ?? rid() }
      state = { ...state, prices: [...(state.prices ?? []).filter(e => e.id !== x.id), x] }; save(); return x
    },
    async deletePrice(id) { state = { ...state, prices: (state.prices ?? []).filter(e => e.id !== id) }; save() },
    async renameShop(ids, shop, at) { state = { ...state, prices: (state.prices ?? []).map(e => (ids.includes(e.id) ? { ...e, shop, ...(at ?? {}) } : e)) }; save() },
    listPriceTargets: async () => [...(state.priceTargets ?? [])],
    async setPriceTarget(t) {
      const rest = (state.priceTargets ?? []).filter(x => !(x.cardId === t.cardId && x.art === t.art))
      state = { ...state, priceTargets: t.maxYen > 0 ? [...rest, t] : rest }; save()
    },

    listYyt: async () => state.yyt ?? [],
    saveYyt: async rows => {
      const by = new Map((state.yyt ?? []).map(r => [r.cardId, r]))
      for (const r of rows) by.set(r.cardId, { ...r, fetchedAt: now() })
      state.yyt = [...by.values()]; save()
      return rows.length
    },
    createRoom: cloud, joinRoom: cloud, getRoom: cloud, myRooms: async () => [], roomMove: cloud, roomTakeback: cloud, deleteRoom: cloud,
    watchRoom: () => () => {},
    listBattles: async () => [...state.battles].sort((a, b) => b.playedOn.localeCompare(a.playedOn)),
    async addBattle(b) { const x = { ...b, id: rid() }; state = { ...state, battles: [x, ...state.battles] }; save(); return x },
    async deleteBattle(id) { state = { ...state, battles: state.battles.filter(b => b.id !== id) }; save() },

    listMeta: async () => [],
    importEvent: cloud,
    findProfile: cloud, follow: cloud, unfollow: cloud,
    social: async () => ({ following: [], followers: [], friends: [] }),
  }
}
