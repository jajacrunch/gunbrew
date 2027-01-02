// What the guided game's coach says, and when. Everything is read from the engine's view and legal moves.
import type { Action, View } from './eng/types'

export interface Tip { id: string; title: string; text: string; when: (s: TipState) => boolean }
export interface TipState { view: View; actions: Action[]; me: number }

const has = (s: TipState, key: 'Play' | 'Pair' | 'Attack') => s.actions.some(a => typeof a.act === 'object' && key in a.act)
const why = (s: TipState) => (s.actions.some(a => a.act !== 'Concede') ? s.view.ask?.why : undefined)
const main = (s: TipState) => why(s) === 'Main'
const side = (s: TipState, i: number) => s.view.areas.find(a => a.side === s.view.players[i].side)
// (nothing is dealt before turn 1, so an empty shield area doesn't count yet)
const hit = (s: TipState, i: number) => { const a = side(s, i); const b = a?.base[0]; return s.view.turn > 0 && !!a && (a.shields < 6 || !!b?.damage) }

// first match wins, so the order here is the order of urgency
export const TIPS: Tip[] = [
  { id: 'win', title: 'You won!', text: "That's the whole game: break their defences, then land one more hit. Next, try it with your own deck.",
    when: s => !!s.view.outcome?.winners.includes(s.me) },
  { id: 'lose', title: 'Good first game', text: 'They got the last hit this time. Keep a blocker back and attack their rested units, then try again.',
    when: s => !!s.view.outcome && !s.view.outcome.winners.includes(s.me) },
  { id: 'toss', title: 'Coin toss', text: 'The winner picks who starts. Going second gives you an EX Resource: one extra resource you can use once.',
    when: s => why(s) === 'GoFirst' },
  { id: 'hand', title: 'Your opening hand', text: 'Cheap units are what you want early. If you have none, tap Redraw once. Otherwise keep it.',
    when: s => why(s) === 'Redraw' },
  { id: 'block', title: 'Block the attack?', text: 'A <Blocker> unit can rest to take the hit instead. Tap a glowing unit to block, or No block to let it through.',
    when: s => why(s) === 'Block' },
  { id: 'burst', title: 'Burst!', text: 'A broken shield with 【Burst】 gets a free effect. Usually you want to say yes.',
    when: s => why(s) === 'Burst' },
  { id: 'respond', title: 'Your chance to respond', text: 'You can play an 【Action】 card or ability now. Not sure? Tap Continue.',
    when: s => why(s) === 'Action' },
  { id: 'resources', title: 'Level and resources', text: 'The yellow number is your level. It grows by 1 each turn. A card needs that level, and you rest that many diamonds to pay its cost.',
    when: main },
  { id: 'deploy', title: 'Deploy a unit', text: 'Glowing cards can be played. Drag a unit up onto the table, or tap it and choose Deploy.',
    when: s => main(s) && has(s, 'Play') && s.view.players[s.me].battle.length === 0 },
  { id: 'pilot', title: 'Pair a pilot', text: 'Drag a pilot onto one of your units. It adds AP and HP, and the right match makes a Link unit that can attack right away.',
    when: s => main(s) && has(s, 'Pair') },
  { id: 'attack', title: 'Attack!', text: 'Tap a glowing unit, then Attack. Hit the player or a rested enemy unit. Your attacker rests afterwards, so it can be hit back.',
    when: s => main(s) && has(s, 'Attack') },
  { id: 'shields', title: 'Shields and base', text: 'Hits on a player strike the base first, then break shields one at a time. With neither left, the next hit wins.',
    when: s => !s.view.outcome && (hit(s, s.me) || hit(s, 1 - s.me)) },
  { id: 'end', title: 'End your turn', text: 'Nothing else you want to do? Tap End turn. Your units stand up again on your next turn.',
    when: s => main(s) && s.view.turn > 1 && !has(s, 'Play') && !has(s, 'Attack') },
  { id: 'firstEnd', title: 'Then end your turn', text: "New units usually can't attack until your next turn. When you're done, tap End turn.",
    when: s => main(s) && s.view.players[s.me].battle.length > 0 && !has(s, 'Attack') },
]

/** True once a bubble's moment is over (not just pushed aside by a more urgent one). */
export const passed = (id: string, s: TipState) => !TIPS.find(t => t.id === id)?.when(s)

export const nextTip = (s: TipState, seen: Set<string>) => TIPS.find(t => !seen.has(t.id) && t.when(s))
