// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import * as pkg from './engine-pkg/gunbrew_engine.js'
import { decodeReplay, encodeReplay, type Replay } from '../lib/replays'
import { engineProblems, Match } from './eng/client'
import { replayFrames } from './replayFrames'
import { aggregate, buildJobs, playGame, summarise, type SimResult } from './sim'
import { starterList } from './starterDeck'
import { nextTip } from './tips'

beforeAll(() => { pkg.initSync({ module: readFileSync(resolve(__dirname, 'engine-pkg/gunbrew_engine_bg.wasm')) }) })

const starter = () => { const { main, resources } = starterList('x'); return { main, resources } }

describe('replays', () => {
  it('survives the round trip through a share code and plays back the same', async () => {
    const m = await Match.create({ engine: 1, seed: 11, decks: [starter(), starter()], names: ['You', 'AI'], actions: [] })
    for (let i = 0; i < 80 && !m.view(0).outcome; i++) {
      const acts = [...m.actions(0), ...m.actions(1)].filter(x => x.act !== 'Concede')
      m.apply(acts[i % acts.length])
    }
    const r: Replay = { id: 'a', date: '2027-01-02T00:00:00Z', mode: 'ai', side: 0, result: 'W', turns: m.view(0).turn, deckNames: ['Mine', 'Theirs'], record: m.record }
    const code = await encodeReplay(r)
    const back = await decodeReplay(` ${code}\n`)
    expect(back.record).toEqual(r.record)
    expect(back.deckNames).toEqual(r.deckNames)
    expect(code.length).toBeLessThan(JSON.stringify(r).length / 3)
    const { frames } = await replayFrames(back.record, 0, n => n, ['You', 'AI'])
    expect(JSON.stringify(frames.at(-1)!.view)).toBe(JSON.stringify(m.view(0)))
  })

  it('refuses a broken code with a plain message', async () => {
    await expect(decodeReplay('hello')).rejects.toThrow(/replay code/)
    await expect(decodeReplay('GB1.abc')).rejects.toThrow(/replay code/)
  })
})

describe('simulator', () => {
  it('adds up results per matchup and overall', () => {
    const res: SimResult[] = [
      { matchup: 0, result: 'W', turns: 8 }, { matchup: 0, result: 'W', turns: 11 }, { matchup: 1, result: 'L', turns: 9 }, { matchup: 1, result: 'D', turns: 20 },
    ]
    const a = aggregate(['Sazabi', 'Blockers', 'Destiny'], res)
    expect(a.rows[0]).toMatchObject({ games: 2, wins: 2, winPct: 100, avgTurns: 9.5 })
    expect(a.rows[1]).toMatchObject({ games: 2, losses: 1, draws: 1, winPct: 0 })
    expect(a.rows[2]).toMatchObject({ games: 0, winPct: 0, avgTurns: 0 })
    expect(a.winPct).toBe(50)
    expect(summarise(a.rows)).toBe('Strong vs Sazabi, struggles vs Blockers.')
  })

  it('alternates who goes first and plays a game to the end', async () => {
    const jobs = buildJobs(starter(), [starter(), starter()], 4, 5)
    expect(jobs).toHaveLength(8)
    expect(jobs.filter(j => j.matchup === 0).map(j => j.meFirst)).toEqual([true, false, true, false])
    expect(await engineProblems(starter())).toEqual([])
    const r = await playGame(jobs[0])
    expect(r.turns).toBeGreaterThan(2)
    expect((await playGame(jobs[0], undefined, 5)).result).toBe('D')
  }, 60_000)
})

describe('coach', () => {
  it('explains the coin toss and opening hand before anything about shields', async () => {
    const m = await Match.create({ engine: 1, seed: 3, decks: [starter(), starter()], names: ['You', 'AI'], actions: [] })
    const tip = () => nextTip({ view: m.view(0), actions: m.actions(0), me: 0 }, new Set())?.id
    expect(tip()).toBe('toss')
    m.apply(m.actions(0).find(a => a.act !== 'Concede')!)
    expect(tip()).toBe('hand')
  })
})
