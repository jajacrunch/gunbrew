// Plays a saved record through once and keeps the board at every step worth looking at.
import { Match, prettyLog, spotlightEvents } from './eng/client'
import type { MatchRecord, View } from './eng/types'

export interface Frame { view: View; lines: string[]; raw: number } // lines new at this step; raw = engine log length

export async function replayFrames(record: MatchRecord, side: 0 | 1, names: (n: string) => string, players: [string, string]) {
  const m = await Match.create({ ...record, actions: [] })
  try {
    const frames: Frame[] = [{ view: m.view(side), lines: ['Start of the game'], raw: m.log(side).length }]
    let seen = frames[0].raw
    record.actions.forEach((a, i) => {
      m.apply(a)
      const all = m.log(side)
      const lines = prettyLog(all.slice(seen), names, players)
      // passes and other silent moves fold into the next step
      if (!lines.length && i < record.actions.length - 1) return
      seen = all.length
      frames.push({ view: m.view(side), lines: lines.length ? lines : ['End of the game'], raw: seen })
    })
    const raw = m.log(side)
    return { frames, log: raw, spots: spotlightEvents(raw, 0) }
  } finally { m.free() }
}
