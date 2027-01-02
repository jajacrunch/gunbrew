// helpers for the quick match log
import type { Battle, Result } from '../data'

export const QUICK_EVENTS = ['Shop Battle', 'Casual', 'Online'] as const
export type Score = '2-0' | '2-1'

// there's no score field, so it rides along on the opponent note: "Wing Zero (2-1)"
export function joinNote(opponent: string, score: Score | null, result: Result): string {
  const s = score && (result === 'L' ? score.split('-').reverse().join('-') : score)
  return [opponent.trim(), s && `(${s})`].filter(Boolean).join(' ')
}
export const opponentName = (note: string) => note.replace(/\s*\(\d-\d\)$/, '').replace(/^\(\d-\d\)$/, '').trim()

// latest opponents first, one of each
export function recentOpponents(battles: Battle[], max = 6): string[] {
  const seen = new Map<string, string>()
  for (const b of battles) {
    const name = opponentName(b.opponentNote)
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name)
  }
  return [...seen.values()].slice(0, max)
}

// colours recorded the last time you met this deck
export function coloursFor(battles: Battle[], opponent: string) {
  const key = opponent.trim().toLowerCase()
  return (key && battles.find(b => b.opponentColours.length && opponentName(b.opponentNote).toLowerCase() === key)?.opponentColours) || []
}
