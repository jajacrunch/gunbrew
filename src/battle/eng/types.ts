// Shapes of the JSON that the engine bridge (engine/wasm) gives and takes.
export type Obj = number
export type Target = { Side: number } | { Unit: Obj }
export type Opt = 'Yes' | 'No' | { Card: Obj } | { Num: number } | { Player: number } | { Mode: number } | { Effect: number } | { Hidden: number }
export type Act =
  | { Play: Obj } | { Pair: [Obj, Obj] } | { PlayFor: [Obj, Obj] } | { Activate: [Obj, number] } | { Attack: [Obj, Target] }
  | 'EndMain' | 'Pass' | { Pick: Opt } | 'Done' | 'Concede'
export interface Action { player: number; act: Act }

export type Why = 'GoFirst' | 'Direction' | 'Redraw' | 'Main' | 'Action' | 'Block' | 'OrderEffects' | 'Burst' | 'May' | 'Target' | 'Look'
  | 'OrderCards' | 'MakeRoom' | 'OnTop' | 'ExForCost' | 'Number' | 'Mode' | 'Replace' | 'Discard' | 'Development'

export interface CardV {
  obj: Obj; number: string; rested: boolean; damage: number; ap: number; hp: number
  keywords: [string, number][]; linked: boolean; new: boolean; pilot: CardV | null; given: string[]; used: number
}
export interface PlayerV {
  player: number; side: number; level: number; deck: number; resourceDeck: number
  hand: { count: number; own: [Obj, string][]; known: string[] }
  resources: CardV[]; battle: CardV[]; trash: CardV[]; removal: CardV[]
}
export interface AskV {
  player: number; why: Why; effect: { card: string; what: string } | null
  options: [Opt, string | null][] | null; min: number; max: number; picked: Opt[]
  effects: { card: string; what: string }[]
}
export interface View {
  viewer: number; turn: number; active: number; step: string; outcome: { winners: number[] } | null
  players: PlayerV[]; areas: { side: number; base: CardV[]; shields: number }[]; limbo: CardV[]
  battles: [Obj, Target, boolean][]; ask: AskV | null
  choices: { turn: number; player: number; why: Why; picked: Opt[]; effect: string | null }[]
}
export interface EngineDeck { main: string[]; resources: string[] }
// everything needed to rebuild a game: same seed + same actions = same game
export interface MatchRecord { engine: 1; seed: number; decks: [EngineDeck, EngineDeck]; names: [string, string]; actions: Action[] }
