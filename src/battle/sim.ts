// Matchup simulator: AI-vs-AI games and the maths on their results. No DOM, so it runs in a worker too.
import { chooseAction } from './eng/ai'
import { Match } from './eng/client'
import type { Action, EngineDeck } from './eng/types'

export const STEP_CAP = 1500

export interface SimJob { matchup: number; seed: number; meFirst: boolean; mine: EngineDeck; theirs: EngineDeck }
export interface SimResult { matchup: number; result: 'W' | 'L' | 'D'; turns: number }

const pickIs = (a: Action, v: string) => typeof a.act === 'object' && 'Pick' in a.act && a.act.Pick === v

/** One game, your deck in seat 0. `pause` lets the main-thread fallback breathe between moves. */
export async function playGame(job: SimJob, pause?: () => Promise<void> | void, cap = STEP_CAP): Promise<SimResult> {
  let r = job.seed % 2147483647
  const rand = () => (r = (r * 48271) % 2147483647) / 2147483647
  const out = (result: SimResult['result'], turns: number): SimResult => ({ matchup: job.matchup, result, turns })
  let m: Match | null = null
  let turns = 0
  try {
    m = await Match.create({ engine: 1, seed: job.seed, decks: [job.mine, job.theirs], names: ['A', 'B'], actions: [] })
    for (let step = 0; step < cap; step++) {
      const v = m.view(0)
      turns = v.turn
      if (v.outcome) {
        const w = v.outcome.winners
        return out(w.length !== 1 ? 'D' : w[0] === 0 ? 'W' : 'L', turns)
      }
      const who = v.ask?.player
      if (who == null) break
      // whoever wins the toss is made to pick the order we want, so first turns alternate
      const a = v.ask!.why === 'GoFirst'
        ? m.actions(who).find(x => pickIs(x, (who === 0) === job.meFirst ? 'Yes' : 'No')) ?? null
        : chooseAction(m, who, 'normal', rand)
      if (!a) break
      m.apply(a)
      await pause?.()
    }
    return out('D', turns)
  } catch {
    return out('D', turns) // a game the engine can't finish counts as a draw
  } finally {
    m?.free()
  }
}

/** Every game to play, one per matchup in turn so all rows fill together. */
export function buildJobs(mine: EngineDeck, foes: EngineDeck[], games: number, seed: number): SimJob[] {
  const jobs: SimJob[] = []
  for (let g = 0; g < games; g++) foes.forEach((theirs, matchup) => {
    jobs.push({ matchup, mine, theirs, meFirst: g % 2 === 0, seed: 1 + ((seed + g * 101 + matchup * 7919) % 2147483000) })
  })
  return jobs
}

export interface Row { name: string; games: number; wins: number; losses: number; draws: number; winPct: number; avgTurns: number }

const pct = (wins: number, games: number) => (games ? Math.round((wins / games) * 100) : 0)

export function aggregate(names: string[], results: SimResult[]): { rows: Row[]; games: number; winPct: number } {
  const rows = names.map((name, i) => {
    const mine = results.filter(r => r.matchup === i)
    const count = (x: SimResult['result']) => mine.filter(r => r.result === x).length
    return { name, games: mine.length, wins: count('W'), losses: count('L'), draws: count('D'), winPct: pct(count('W'), mine.length),
      avgTurns: mine.length ? Math.round((mine.reduce((n, r) => n + r.turns, 0) / mine.length) * 10) / 10 : 0 }
  })
  return { rows, games: results.length, winPct: pct(results.filter(r => r.result === 'W').length, results.length) }
}

/** One or two plain sentences about the best and worst matchups. */
export function summarise(rows: Row[]): string {
  const played = rows.filter(r => r.games > 0).sort((a, b) => b.winPct - a.winPct)
  if (!played.length) return ''
  const best = played[0], worst = played[played.length - 1]
  const parts: string[] = []
  if (best.winPct >= 55) parts.push(`strong vs ${best.name}`)
  if (worst !== best && worst.winPct <= 45) parts.push(`struggles vs ${worst.name}`)
  // nothing stands out upwards: still say where the deck does best
  if (parts.length === 1 && best.winPct < 55 && worst !== best) parts.push(`best into ${best.name}`)
  const text = parts.length ? parts.join(', ')
    : played.every(r => r.winPct >= 45 && r.winPct <= 55) ? 'close to even against everything'
      : `best into ${best.name}, weakest into ${worst.name}`
  return text[0].toUpperCase() + text.slice(1) + '.'
}
