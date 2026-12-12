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
}

export type Zone = 'main' | 'resource'
export interface DeckEntry { cardId: string; qty: number; zone: Zone }

export type Visibility = 'public' | 'friends' | 'private'
export type DeckStatus = 'built' | 'wishlist'
export interface Deck {
  id: string
  ownerId: string
  name: string
  status: DeckStatus
  visibility: Visibility
  shareSlug: string
  entries: DeckEntry[]
  updatedAt: string
}

export interface RuleIssue {
  code: 'MAIN_SIZE' | 'RESOURCE_SIZE' | 'COPY_LIMIT' | 'COLOUR_LIMIT'
  message: string
  cardId?: string
}

export const MAIN_SIZE = 50
export const RESOURCE_SIZE = 10
export const COPY_LIMIT = 4
export const MAX_COLOURS = 2
