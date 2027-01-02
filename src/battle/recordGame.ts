import { saveReplay, type Replay } from '../lib/replays'
import type { View } from './eng/types'

export const PLAYED_KEY = 'gcg:played'
export const hasPlayed = () => { try { return localStorage.getItem(PLAYED_KEY) === '1' } catch { return true } }
export const markPlayed = () => { try { localStorage.setItem(PLAYED_KEY, '1') } catch { /* private mode */ } }

/** Save a finished game as a replay. */
export function recordGame({ view, ...r }: Omit<Replay, 'date' | 'result' | 'turns'> & { view: View }) {
  const w = view.outcome?.winners
  if (!w) return
  markPlayed()
  saveReplay({ ...r, date: new Date().toISOString(), turns: view.turn, result: w.length !== 1 ? 'D' : w[0] === r.side ? 'W' : 'L' })
}
