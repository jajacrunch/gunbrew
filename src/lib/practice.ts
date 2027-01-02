import type { Card, DeckEntry } from './types'

export const MAX_RESOURCES = 10

export interface Held { uid: number; cardId: string }
export interface Practice {
  deck: Held[]; hand: Held[]; board: Held[]; trash: Held[]
  turn: number; resources: number; spent: number; ex: number
  redrawn: boolean; second: boolean
}

export function shuffle<T>(list: T[], rng: () => number = Math.random): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

export function startPractice(entries: DeckEntry[], second = false, rng: () => number = Math.random): Practice {
  const ids = entries.filter(e => e.zone === 'main').flatMap(e => Array<string>(e.qty).fill(e.cardId))
  const pile = shuffle(ids.map((cardId, uid) => ({ uid, cardId })), rng)
  return { deck: pile.slice(5), hand: pile.slice(0, 5), board: [], trash: [], turn: 0, resources: 0, spent: 0, ex: second ? 1 : 0, redrawn: false, second }
}

// the EX resource belongs to whoever goes second; only changes before the first turn
export const goingSecond = (s: Practice, second: boolean): Practice => (s.turn ? s : { ...s, second, ex: second ? 1 : 0 })

// once, before turn 1: hand goes back, shuffle, draw 5
export function redraw(s: Practice, rng: () => number = Math.random): Practice {
  if (s.redrawn || s.turn) return s
  const pile = shuffle([...s.deck, ...s.hand], rng)
  return { ...s, deck: pile.slice(5), hand: pile.slice(0, 5), redrawn: true }
}

export function nextTurn(s: Practice): Practice {
  // the player going first skips the draw on their very first turn
  const draws = s.turn === 0 && !s.second ? 0 : 1
  return { ...s, turn: s.turn + 1, resources: Math.min(MAX_RESOURCES, s.resources + 1), spent: 0, hand: [...s.hand, ...s.deck.slice(0, draws)], deck: s.deck.slice(draws) }
}

export const level = (s: Practice) => s.resources + s.ex
export const available = (s: Practice) => s.resources - s.spent + s.ex

// needs the turn started, enough level, and enough active resources
export const canPlay = (s: Practice, c: Card | undefined) => s.turn > 0 && level(s) >= (c?.level ?? 0) && available(s) >= (c?.cost ?? 0)

export function play(s: Practice, uid: number, c: Card | undefined): Practice {
  const held = s.hand.find(h => h.uid === uid)
  if (!held) return s
  // normal resources rest first; the EX resource is used up only if they aren't enough
  const cost = c?.cost ?? 0
  const rest = Math.min(cost, s.resources - s.spent)
  const ex = Math.max(0, s.ex - (cost - rest))
  const next = { ...s, hand: s.hand.filter(h => h.uid !== uid), spent: s.spent + rest, ex }
  return c?.type === 'command' ? { ...next, trash: [...s.trash, held] } : { ...next, board: [...s.board, held] }
}
