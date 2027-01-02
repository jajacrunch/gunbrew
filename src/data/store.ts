import type { Colour, Deck, DeckEntry, DeckStatus, DeckVersionData, Visibility } from '../lib/types'
import type { CollectionItem } from '../lib/extras'
import type { PriceEntry, PriceTarget } from '../lib/prices'

export interface Profile { id: string; username: string; createdAt?: string }
export type Result = 'W' | 'L' | 'D'
export interface Battle { id: string; deckId: string | null; deckName: string; deckVersion?: string | null; eventType: string; opponentColours: Colour[]; opponentNote: string; result: Result; playedOn: string }
export interface MetaDeck { id: string; rank: number; player: string; colours: Colour[]; entries: DeckEntry[] }
export interface MetaEvent { id: string; sourceUrl: string; name: string; store: string | null; eventDate: string | null; decks: MetaDeck[] }
export interface DeckDraft { id?: string; name: string; visibility: Visibility; entries: DeckEntry[]; status?: DeckStatus; notes?: string; versions?: DeckVersionData[] }
export interface LeagueGame { id: string; winner: string; loser: string; playedAt: string; source: 'online' | 'manual'; roomId: string | null }
export interface League { id: string; name: string; owner: string; seasonStart: string; seasonEnd: string; createdAt: string; members: { userId: string; username: string }[]; games: LeagueGame[] }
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

  // friends leagues
  listLeagues(): Promise<League[]>
  createLeague(name: string, memberIds: string[], seasonEnd: string): Promise<string>
  addLeagueMember(leagueId: string, userId: string): Promise<void>
  recordGame(leagueId: string, winner: string, loser: string, source: LeagueGame['source'], roomId?: string): Promise<boolean> // false: already in
  deleteLeagueGame(gameId: string): Promise<void>

  // online battles
  createRoom(deck: Room['hostDeck'], settings: RoomSettings): Promise<Room>
  joinRoom(code: string, deck: Room['hostDeck']): Promise<Room>
  getRoom(id: string): Promise<Room | null>
  myRooms(): Promise<Room[]>
  wonRooms(): Promise<Room[]> // recent finished games I won
  roomMove(id: string, expectedVersion: number, state: unknown, status: 'playing' | 'over'): Promise<boolean>
  roomTakeback(id: string, req: TakebackRequest | null): Promise<void>
  deleteRoom(id: string): Promise<void>
  // live changes to a room, plus whether the other player has the game open
  watchRoom(id: string, onRoom: (r: Room) => void, onPresence: (othersOnline: number) => void, onEmote?: (e: { text: string; uid: string }) => void): () => void
  // a quick reaction to the other player; nothing is saved
  roomEmote?(id: string, text: string): void
}

export interface RoomSettings { takebacks: boolean }
export interface TakebackRequest { by: 0 | 1; version: number; prev: unknown; text: string }
export interface Room {
  id: string; code: string; host: string; guest: string | null; hostName: string; guestName: string | null
  hostDeck: { name: string; main: string[]; resources: string[] }; guestDeck: { name: string; main: string[]; resources: string[] } | null
  settings: RoomSettings; state: unknown; version: number; takeback: TakebackRequest | null
  status: 'waiting' | 'playing' | 'over'; updatedAt: string
}

export class NeedsCloudError extends Error {
  constructor() { super('Sign in to use this. It needs the online version.') }
}
