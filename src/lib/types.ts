export type Colour = 'blue' | 'green' | 'red' | 'white' | 'purple'
export type CardType = 'unit' | 'pilot' | 'command' | 'base' | 'resource' | 'token' | 'ex'
export const COLOURS: Colour[] = ['blue', 'green', 'red', 'white', 'purple']
export const CARD_TYPES: CardType[] = ['unit', 'pilot', 'command', 'base', 'resource']

export interface Card {
  id: string
  name: string
  colour: Colour | null
  type: CardType
  cost: number | null
  level: number | null
  set: string
  imageUrl: string
  effect?: string
  ap?: number | null
  hp?: number | null
  trait?: string
  series?: string
  rarity?: string
  // Link condition, e.g. "[Amuro Ray]" or "(G Generation) Trait"
  link?: string
  // alternate art versions (LR+, R+ and so on); same card for deck rules
  arts?: CardArt[]
}
export interface CardArt { id: string; rarity: string; imageUrl: string }

export type Zone = 'main' | 'resource' | 'consider'
export interface DeckEntry { cardId: string; qty: number; zone: Zone; art?: string }

export type Visibility = 'public' | 'friends' | 'private'
export type DeckStatus = 'built' | 'wishlist'
export interface DeckVersionData { id: string; label: string; at: string; entries: DeckEntry[] }
export interface Deck {
  id: string
  ownerId: string
  name: string
  status: DeckStatus
  notes: string
  versions: DeckVersionData[]
  visibility: Visibility
  shareSlug: string
  entries: DeckEntry[]
  updatedAt: string
}

export interface RuleIssue {
  code: 'MAIN_SIZE' | 'RESOURCE_SIZE' | 'COPY_LIMIT' | 'COLOUR_LIMIT' | 'BANNED' | 'RESTRICTED' | 'BANNED_PAIR' | 'WRONG_ZONE'
  message: string
  cardId?: string
}

export const MAIN_SIZE = 50
export const RESOURCE_SIZE = 10
export const COPY_LIMIT = 4
export const MAX_COLOURS = 2
