import type { Colour, Deck, DeckEntry, DeckStatus, DeckVersionData, Visibility } from '../lib/types'
import type { CollectionItem } from '../lib/extras'
import type { PriceEntry, PriceTarget } from '../lib/prices'

export interface Profile { id: string; username: string; createdAt?: string }
export type Result = 'W' | 'L' | 'D'
export interface Battle { id: string; deckId: string | null; deckName: string; deckVersion?: string | null; eventType: string; opponentColours: Colour[]; opponentNote: string; result: Result; playedOn: string }
export interface MetaDeck { id: string; rank: number; player: string; colours: Colour[]; entries: DeckEntry[] }
export interface MetaEvent { id: string; sourceUrl: string; name: string; store: string | null; eventDate: string | null; decks: MetaDeck[] }
export interface DeckDraft { id?: string; name: string; visibility: Visibility; entries: DeckEntry[]; status?: DeckStatus; notes?: string; versions?: DeckVersionData[] }
export interface Social { following: Profile[]; followers: Profile[]; friends: Profile[] }

export interface Store {
  mode: 'local' | 'cloud'
  me(): Promise<Profile | null>
  needsUsername(): Promise<boolean>
  setUsername(name: string): Promise<void>
  signIn(usernameOrEmail: string, password: string): Promise<void>
  signUp(email: string, username: string, password: string): Promise<void>
  resetPassword(email: string): Promise<void>
  updatePassword(password: string): Promise<void>
  signOut(): Promise<void>
  onAuthChange(cb: (event: string) => void): () => void

  listDecks(ownerId?: string): Promise<Deck[]>
  getDeck(id: string): Promise<Deck | null>
  getDeckBySlug(slug: string): Promise<Deck | null>
  saveDeck(d: DeckDraft): Promise<Deck>
  deleteDeck(id: string): Promise<void>

  getCollection(): Promise<Record<string, CollectionItem>>
  setCollection(cardId: string, item: CollectionItem): Promise<void>

  listPrices(): Promise<PriceEntry[]>
  savePrice(p: Omit<PriceEntry, 'id'> & { id?: string }): Promise<PriceEntry>
  deletePrice(id: string): Promise<void>
  renameShop(ids: string[], shop: string, at?: { lat: number; lng: number } | null): Promise<void>
  listPriceTargets(): Promise<PriceTarget[]>
  setPriceTarget(t: PriceTarget): Promise<void> // maxYen 0 clears it

  listBattles(): Promise<Battle[]>
  addBattle(b: Omit<Battle, 'id'>): Promise<Battle>
  deleteBattle(id: string): Promise<void>

  listMeta(): Promise<MetaEvent[]>
  importEvent(url: string): Promise<string>

  findProfile(username: string): Promise<Profile | null>
  follow(id: string): Promise<void>
  unfollow(id: string): Promise<void>
  social(): Promise<Social>
}

export class NeedsCloudError extends Error {
  constructor() { super('Sign in to use this. It needs the online version.') }
}
