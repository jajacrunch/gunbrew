// Game state for one GCG match. Plain JSON so it can be synced online and snapshotted for takebacks.
export type PlayerId = 0 | 1

export interface UnitInPlay {
  uid: string
  cardId: string
  pilotId?: string
  rested: boolean
  damage: number
  deployedTurn: number
  apMod: number // until end of turn
  kw?: string[] // keywords gained until end of turn, e.g. 'Breach 2'
  noAttack?: boolean // can't attack this turn
  frozen?: boolean // stays rested through its owner's next start phase
}

export interface BaseInPlay { cardId: string; damage: number; rested: boolean } // cardId 'EX' = EX Base

export interface PlayerState {
  name: string
  deck: string[]
  resourceDeck: string[]
  hand: string[]
  shields: string[] // index 0 = top
  base: BaseInPlay | null
  resources: number
  restedResources: number
  ex: number
  restedEx: number
  units: UnitInPlay[]
  trash: string[]
  redrawDone: boolean
}

export type Target = { kind: 'player' } | { kind: 'unit'; uid: string }

export interface Battle { attacker: string; attackerOwner: PlayerId; target: Target; blocked?: boolean }

export type Pending =
  | { kind: 'redraw' }
  | { kind: 'block'; player: PlayerId; battle: Battle }
  | { kind: 'action'; player: PlayerId; passes: number; battle: Battle }
  | { kind: 'burst'; player: PlayerId; cards: string[]; next: Continuation }
  | { kind: 'effect'; player: PlayerId; cardId: string; trigger: string; text: string; next: Continuation; drawn?: number }
  | { kind: 'discard'; player: PlayerId; count: number }
  | { kind: 'choose'; player: PlayerId; cardId: string; text: string; step: import('./effects').Step; rest: import('./effects').Step[]; next: Continuation; deployed: string[] }

// what happens after a prompt is answered
export type Continuation =
  | { kind: 'none' }
  | { kind: 'block'; battle: Battle }
  | { kind: 'battleEnd' }
  | { kind: 'endTurn' }
  | { kind: 'bursts'; player: PlayerId; cards: string[]; next: Continuation }

export interface LogEntry { turn: number; player: PlayerId | null; text: string }

export interface GameState {
  version: number
  rng: number
  turn: number
  first: PlayerId
  active: PlayerId
  phase: 'setup' | 'main' | 'over'
  players: [PlayerState, PlayerState]
  pending: Pending | null
  battle: Battle | null
  reveals: number // goes up whenever hidden cards are shown; takebacks can't cross it
  winner: PlayerId | null
  endReason: string
  nextUid: number
  log: LogEntry[]
  takebacks?: [number, number]
  usedOnce?: string[] // 【Once per Turn】 abilities used this turn, as 'uid:line' // used per player, online
}

export type Action =
  | { type: 'redraw'; player: PlayerId; redraw: boolean }
  | { type: 'deploy'; player: PlayerId; handIndex: number; replaceUid?: string }
  | { type: 'pair'; player: PlayerId; handIndex: number; unitUid: string }
  | { type: 'command'; player: PlayerId; handIndex: number }
  | { type: 'base'; player: PlayerId; handIndex: number }
  | { type: 'activate'; player: PlayerId; uid: string } // uid 'base' = your Base
  | { type: 'support'; player: PlayerId; uid: string; targetUid: string }
  | { type: 'attack'; player: PlayerId; uid: string; target: Target }
  | { type: 'block'; player: PlayerId; uid: string | null }
  | { type: 'pass'; player: PlayerId }
  | { type: 'burst'; player: PlayerId; use: boolean }
  | { type: 'effectDone'; player: PlayerId }
  | { type: 'choose'; player: PlayerId; uids?: string[]; handIndexes?: number[] }
  | { type: 'manual'; player: PlayerId; op: ManualOp; uid?: string; amount?: number }
  | { type: 'discard'; player: PlayerId; handIndex: number }
  | { type: 'endTurn'; player: PlayerId }
  | { type: 'concede'; player: PlayerId }

// tools for card text the engine doesn't run itself; every use is logged for both players
export type ManualOp = 'draw' | 'damage' | 'recover' | 'rest' | 'setActive' | 'destroy' | 'toHand' | 'apUp' | 'apDown'

export class IllegalMove extends Error {}
