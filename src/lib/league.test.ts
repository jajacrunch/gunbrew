import { describe, it, expect, vi } from 'vitest'
import { recordLeagueWin, seasonOver, standings, syncLeagueWins } from './league'
import type { League, Room } from '../data/store'

const members = [{ userId: 'a', username: 'ann' }, { userId: 'b', username: 'bo' }, { userId: 'c', username: 'cy' }]
const game = (winner: string, loser: string, roomId: string | null = null) => ({ id: `${winner}${loser}${roomId}`, winner, loser, playedAt: '2027-01-01T00:00:00Z', source: 'manual' as const, roomId })
const league = (p: Partial<League> = {}): League => ({ id: 'l', name: 'L', owner: 'a', seasonStart: '2027-01-01', seasonEnd: '2999-01-01', createdAt: '2027-01-01T00:00:00Z', members, games: [], ...p })

describe('standings', () => {
  it('gives 3 points a win and sorts by points then win %', () => {
    const t = standings(members, [game('a', 'b'), game('a', 'c'), game('b', 'a'), game('c', 'b')])
    expect(t.map(r => [r.userId, r.p, r.w, r.l, r.points, r.pct, r.leader])).toEqual([
      ['a', 3, 2, 1, 6, 67, true], ['c', 2, 1, 1, 3, 50, false], ['b', 3, 1, 2, 3, 33, false],
    ])
  })
  it('has no champion before a game, and shares it on a tie', () => {
    expect(standings(members, []).some(r => r.leader)).toBe(false)
    expect(standings(members, [game('a', 'c'), game('b', 'c')]).filter(r => r.leader).map(r => r.userId)).toEqual(['a', 'b'])
  })
  it('ends the season after the end date', () => {
    expect([seasonOver({ seasonEnd: '2027-03-01' }, '2027-03-01'), seasonOver({ seasonEnd: '2027-03-01' }, '2027-03-02')]).toEqual([false, true])
  })
})

describe('recording online wins', () => {
  it('records once in each running league with both players', async () => {
    const recordGame = vi.fn(async () => true)
    const listLeagues = async () => [league(), league({ id: 'done', seasonEnd: '2000-01-01' }), league({ id: 'had', games: [game('a', 'b', 'r1')] }), league({ id: 'solo', members: members.slice(0, 1) })]
    await recordLeagueWin({ listLeagues, recordGame }, 'r1', 'a', 'b')
    expect(recordGame.mock.calls).toEqual([['l', 'a', 'b', 'online', 'r1']])
  })
  it('catches up on finished games, but not ones from before the league', async () => {
    const recordGame = vi.fn(async () => true)
    const room = (id: string, updatedAt: string) => ({ id, host: 'b', guest: 'a', updatedAt }) as Room
    const wonRooms = async () => [room('new', '2027-01-02T00:00:00Z'), room('old', '2026-12-01T00:00:00Z')]
    expect(await syncLeagueWins({ listLeagues: async () => [], recordGame, wonRooms }, 'a', [league()])).toBe(true)
    expect(recordGame.mock.calls).toEqual([['l', 'a', 'b', 'online', 'new']])
  })
})
