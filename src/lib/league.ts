import type { League, LeagueGame, Store } from '../data/store'
import { localDate } from './prices'

export interface Standing { userId: string; username: string; p: number; w: number; l: number; points: number; pct: number; leader: boolean }

export const WIN_POINTS = 3

// most points first, then win %, then name; everyone level at the top shares the badge
export function standings(members: League['members'], games: LeagueGame[]): Standing[] {
  const rows = members.map(m => {
    const w = games.filter(g => g.winner === m.userId).length, l = games.filter(g => g.loser === m.userId).length
    return { ...m, p: w + l, w, l, points: w * WIN_POINTS, pct: w + l ? Math.round((100 * w) / (w + l)) : 0, leader: false }
  }).sort((a, b) => b.points - a.points || b.pct - a.pct || a.username.localeCompare(b.username))
  const top = rows[0]
  return rows.map(r => ({ ...r, leader: !!top && top.w > 0 && r.points === top.points && r.pct === top.pct }))
}

export const seasonOver = (l: Pick<League, 'seasonEnd'>, today = localDate()) => today > l.seasonEnd

// the winner's phone adds a finished online game to every running league both players are in
export async function recordLeagueWin(s: Pick<Store, 'listLeagues' | 'recordGame'>, roomId: string, winner: string, loser: string) {
  for (const l of await s.listLeagues()) {
    const both = [winner, loser].every(id => l.members.some(m => m.userId === id))
    if (!both || seasonOver(l) || l.games.some(g => g.roomId === roomId)) continue
    await s.recordGame(l.id, winner, loser, 'online', roomId).catch(() => {}) // picked up again from the League page
  }
}

// catch-up for games that ended while the winner wasn't in the room
export async function syncLeagueWins(s: Pick<Store, 'listLeagues' | 'recordGame' | 'wonRooms'>, meId: string, leagues: League[]): Promise<boolean> {
  if (!leagues.length) return false
  let added = false
  for (const r of await s.wonRooms()) {
    const loser = r.host === meId ? r.guest : r.host
    if (!loser) continue
    for (const l of leagues) {
      const both = [meId, loser].every(id => l.members.some(m => m.userId === id))
      if (!both || seasonOver(l) || Date.parse(r.updatedAt) < Date.parse(l.createdAt) || l.games.some(g => g.roomId === r.id)) continue
      added = (await s.recordGame(l.id, meId, loser, 'online', r.id).catch(() => false)) || added
    }
  }
  return added
}
