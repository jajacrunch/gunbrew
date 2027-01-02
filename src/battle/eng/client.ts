// Loads the rules engine (gundam-engine, AGPL-3.0, compiled to WebAssembly) on first use.
import type { Card, DeckEntry } from '../../lib/types'
import type { Action, EngineDeck, MatchRecord, View } from './types'

import type { Cards, Game } from '../engine-pkg/gunbrew_engine.js'
type Pkg = typeof import('../engine-pkg/gunbrew_engine.js')
let loading: Promise<{ pkg: Pkg; cards: Cards }> | null = null

export function loadEngine() {
  loading ??= (async () => {
    const pkg = await import('../engine-pkg/gunbrew_engine.js')
    await pkg.default()
    return { pkg, cards: new pkg.Cards() }
  })()
  return loading
}

// Gunbrew deck → engine deck. Art versions count as their base card; the resource deck is always 10 (6-1-1-2),
// so empty slots are filled with plain Resources.
export function toEngineDeck(entries: DeckEntry[], db: Map<string, Card>): EngineDeck {
  const main: string[] = [], resources: string[] = []
  for (const e of entries) {
    if (e.zone === 'consider' as DeckEntry['zone']) continue
    const c = db.get(e.cardId)
    const isRes = c?.type === 'resource' || e.zone === 'resource' as DeckEntry['zone']
    for (let i = 0; i < e.qty; i++) (isRes ? resources : main).push(isRes ? (/^R-\d+$/.test(e.cardId) ? e.cardId : 'R-001') : e.cardId)
  }
  while (resources.length < 10) resources.push('R-001')
  return { main, resources: resources.slice(0, 10) }
}

/** Problems the engine finds with a deck (empty = ready to battle). */
export async function engineProblems(deck: EngineDeck): Promise<string[]> {
  const { cards } = await loadEngine()
  return JSON.parse(cards.check(JSON.stringify(deck))) as string[]
}

/** A game rebuilt from its record. Every change is an action, so takebacks just replay one fewer. */
export class Match {
  private pkg: Pkg
  private game: Game
  record: MatchRecord
  private constructor(pkg: Pkg, game: Game, record: MatchRecord) { this.pkg = pkg; this.game = game; this.record = record }
  static async create(record: MatchRecord): Promise<Match> {
    const { pkg, cards } = await loadEngine()
    const game = pkg.Game.start(cards, JSON.stringify(record.decks), record.seed)
    for (const a of record.actions) game.apply(JSON.stringify(a))
    return new Match(pkg, game, record)
  }
  view(player: number): View { return JSON.parse(this.game.view(player)) as View }
  actions(player: number): Action[] { return JSON.parse(this.game.actions(player)) as Action[] }
  log(player: number, from = 0): string[] { return JSON.parse(this.game.log(player, from)) as string[] }
  /** Throws if the engine says the move isn't legal. */
  apply(a: Action) {
    this.game.apply(JSON.stringify(a))
    this.record = { ...this.record, actions: [...this.record.actions, a] }
  }
  /** A copy to try moves on (for the AI). */
  fork(): Match { return new Match(this.pkg, this.game.copy(), this.record) }
  free() { this.game.free() }
}
export const sameAction = (a: Action, b: Action) => JSON.stringify(a) === JSON.stringify(b)

/** Engine log → readable lines: names instead of numbers and seats, plain wording, bookkeeping lines dropped. */
export function prettyLog(lines: string[], names: (n: string) => string, players: [string, string]): string[] {
  const card = (n: string) => (/^EXB-/.test(n) ? 'EX Base' : /^EXR-/.test(n) ? 'EX Resource' : names(n))
  const list = (l: string) => l.split(', ').map(x => card(x.trim())).join(', ')
  const who = (p: string) => (p === 'P1' ? players[0] : p === 'P2' ? players[1] : p)
  const side = (n: string) => players[Number(n)] ?? `Side ${n}`
  const verb = (w: string, you: string, other: string) => (w === 'You' ? `${w} ${you}` : `${w} ${other}`)
  const onlyResources = (l: string) => l.split(', ').every(x => /^(R|RP|EXR)-/.test(x.trim()))
  const out: string[] = []
  for (const raw of lines) {
    let m: RegExpMatchArray | null
    const add = (t: string) => out.push(t)
    if ((m = raw.match(/^side (\d+): (\w+)$/))) { if (m[2] === 'Start') add(`— ${side(m[1])}${m[1] === '0' && players[0] === 'You' ? 'r' : "'s"} turn —`); continue }
    if (/ shuffles$| pays \d|^set active: |from Deck to Shields|from Outside to (Base|Resources)|from Resources to Outside|from ResourceDeck to Resources|from Hand to Deck| reveals /.test(raw)) continue
    if ((m = raw.match(/^rested: (.+)$/))) { if (!onlyResources(m[1])) add(`${list(m[1])} rested`); continue }
    if ((m = raw.match(/^(P\d) (redraws|keeps)$/))) { const w = who(m[1]); add(m[2] === 'redraws' ? verb(w, 'redrew', 'redrew') : verb(w, 'kept your hand', 'kept their hand')); continue }
    if ((m = raw.match(/^(P\d): (\d+) hidden from Deck to Hand$/))) { add(`${who(m[1])} drew ${m[2]}`); continue }
    if ((m = raw.match(/^(P\d): (.+) from Deck to Hand$/))) { add(`${who(m[1])} drew ${list(m[2])}`); continue }
    if ((m = raw.match(/^(P\d): (.+) from Hand to Limbo$/))) { add(`${who(m[1])} played ${list(m[2])}`); continue }
    if ((m = raw.match(/^(P\d): (.+) from (?:Limbo|Hand|Outside) to Battle$/))) { add(`${list(m[2])} deployed`); continue }
    if ((m = raw.match(/^(P\d): (.+) from (?:Limbo|Hand) to Base$/))) { add(`${list(m[2])} deployed as Base`); continue }
    if ((m = raw.match(/^(P\d): (.+) from Limbo to Trash$/))) continue
    if ((m = raw.match(/^(P\d): (.+) from Battle to Trash$/)) || (m = raw.match(/^(P\d): (.+) from Base to (Trash|Outside)$/))) continue
    if ((m = raw.match(/^(P\d): (.+) from Hand to Trash$/))) { add(`${who(m[1])} discarded ${list(m[2])}`); continue }
    if ((m = raw.match(/^(P\d): (.+) from Deck to Trash$/))) { add(`${list(m[2])} went from the deck to the trash`); continue }
    if ((m = raw.match(/^(P\d): (\d+) hidden from Shields to Hand$/))) { add(`${who(m[1])} added ${m[2]} shield${m[2] === '1' ? '' : 's'} to hand`); continue }
    if ((m = raw.match(/^(P\d): (.+) from Shields to Hand$/))) { add(`${who(m[1])} added ${list(m[2])} from shields to hand`); continue }
    if ((m = raw.match(/^(P\d): (.+) from Shields to Limbo$/))) { add(`Shield flipped: ${list(m[2])}`); continue }
    if ((m = raw.match(/^(P\d): (.+) from Trash to Hand$/))) { add(`${who(m[1])} returned ${list(m[2])} from the trash to hand`); continue }
    if ((m = raw.match(/^(P\d): (.+) from (?:Battle|Limbo) to Hand$/))) { add(`${list(m[2])} returned to hand`); continue }
    if ((m = raw.match(/^(P\d): (.+) from \w+ to Removal$/))) { add(`${list(m[2])} exiled`); continue }
    if ((m = raw.match(/^(P\d): (\d+) hidden from Deck to Deck$/))) continue
    if ((m = raw.match(/^(.+) attacks side (\d+)$/))) { add(`${card(m[1])} attacks ${side(m[2])}`); continue }
    if ((m = raw.match(/^(.+) attacks (.+)$/))) { add(`${card(m[1])} attacks ${card(m[2])}`); continue }
    if ((m = raw.match(/^(battle|effect) damage: (.+)$/))) {
      add(m[2].split(', ').map(x => { const [n, d] = x.trim().split(' '); return `${card(n)} takes ${d}` }).join(', ') + (m[1] === 'effect' ? ' (effect)' : '')); continue
    }
    if ((m = raw.match(/^destroyed: (.+)$/))) { add(`Destroyed: ${list(m[1])}`); continue }
    if ((m = raw.match(/^recovers (\d+): (.+)$/))) { add(`${list(m[2])} recovered ${m[1]} HP`); continue }
    if ((m = raw.match(/^(P\d): (?:effect \d+ of )?(.+?)(?:, from (.+?),?)? comes$/))) {
      const kw = m[2].match(/^<([^>]+)> of (.+)$/)
      add(kw ? `${card(kw[2])}: <${kw[1]}>` : `${card(m[2])}${m[3] ? ` (from ${card(m[3])})` : ''}: effect`); continue
    }
    if ((m = raw.match(/^(P\d) uses the effect of (.+)$/))) { add(`${who(m[1])} used ${card(m[2])}'s ability`); continue }
    if ((m = raw.match(/^(P\d) blocks with (.+)$/))) { add(`${who(m[1])} blocked with ${card(m[2])}`); continue }
    if ((m = raw.match(/^(P\d) passes$/))) continue
    if ((m = raw.match(/^(P\d) looks at (\d+) cards$/))) { add(`${who(m[1])} looked at ${m[2]} cards`); continue }
    if ((m = raw.match(/^(P\d) looks at (.+)$/))) { add(`${who(m[1])} looked at ${list(m[2])}`); continue }
    if ((m = raw.match(/^(P\d) puts (\d+) on top and (\d+) at the bottom of the deck$/))) { add(`${who(m[1])} put ${m[2]} on top and ${m[3]} at the bottom of the deck`); continue }
    if ((m = raw.match(/^side (\d+) receives (\d+) battle damage$/))) { add(`${side(m[1])} took ${m[2]} battle damage`); continue }
    if ((m = raw.match(/^side (\d+) is defeated$/))) { add(`${side(m[1])} ${m[1] === '0' && players[0] === 'You' ? 'lost' : 'lost'}`); continue }
    if ((m = raw.match(/^winners: \[(\d+)\]$/))) { add(`${side(m[1])} ${players[Number(m[1])] === 'You' ? 'win' : 'wins'}!`); continue }
    if ((m = raw.match(/^(P\d) concedes?$/))) { add(`${who(m[1])} conceded`); continue }
    add(raw.replace(/\b(?:[A-Z]{1,4}\d{0,2}-\d{3}[a-z]?(?:_p\d+)?)\b/g, n => card(n)).replace(/\bP1\b/g, players[0]).replace(/\bP2\b/g, players[1]))
  }
  return out
}

/** Cards worth a spotlight, from raw log lines: what a player played, and Bursts flipping from shields. */
export function spotlightEvents(lines: string[], from: number): { id: number; player: number; number: string; burst: boolean }[] {
  const out: { id: number; player: number; number: string; burst: boolean }[] = []
  for (let i = from; i < lines.length; i++) {
    const m = lines[i].match(/^P(\d): ([A-Z]{1,4}\d{0,2}-\d{3}\S*) from (Hand|Shields) to Limbo$/)
    if (m) out.push({ id: i, player: Number(m[1]) - 1, number: m[2], burst: m[3] === 'Shields' })
  }
  return out
}

// log lines that show hidden cards (draws, searches, shields): a move that caused one can't be taken back.
// Playing a card from your hand also says "reveals", but that card goes face up anyway, so it doesn't count.
export const REVEALS = /from Deck|hidden|\blooks?\b|\bLooks?\b|shuffl|Shields to Hand|from Shield|Burst/

// the same move? the database stores keys in its own order, so compare with keys sorted
const canon = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : v))
export const sameMove = (a: unknown, b: unknown) => canon(a) === canon(b)
