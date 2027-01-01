import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { it } from 'vitest'
import * as pkg from '../engine-pkg/gunbrew_engine.js'
import { AI_DECKS, expand } from '../aiDecks'
import { chooseAction, type Difficulty } from './ai'
import { Match } from './client'

const deckOf = (i: number) => { const d = AI_DECKS[i % AI_DECKS.length]; return { main: expand(d.main), resources: expand(d.resources ?? [[10, 'R-001']]) } }
let worst = 0
async function game(a: Difficulty, b: Difficulty, seed: number) {
  let r = seed * 7919
  const rand = () => (r = (r * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  const m = await Match.create({ engine: 1, seed, decks: [deckOf(seed), deckOf(seed + 3)], names: ['A', 'B'], actions: [] })
  const lv = [a, b]
  for (let step = 0; step < 2500 && !m.view(0).outcome; step++) {
    const p = m.view(0).ask?.player ?? 0
    const t = performance.now(); const x = chooseAction(m, p, lv[p], rand); const dt = performance.now() - t; if (lv[p] === 'hard') { worst = Math.max(worst, dt) }
    if (!x) break
    m.apply(x)
  }
  return m.view(0).outcome?.winners ?? []
}
it.skipIf(!process.env.BENCH)('difficulty ladder', async () => {
  pkg.initSync({ module: readFileSync(resolve(__dirname, '../engine-pkg/gunbrew_engine_bg.wasm')) })
  const pairs: [Difficulty, Difficulty][] = (process.env.BENCH ?? 'normal:easy').split(',').map(s => s.split(':') as [Difficulty, Difficulty])
  const n = Number(process.env.GAMES ?? 8)
  for (const [x, y] of pairs) {
    let wx = 0; const t0 = Date.now()
    for (let g = 0; g < n; g++) {
      const swap = g % 2 === 1
      const w = await game(swap ? y : x, swap ? x : y, g + 1)
      if (w.includes(swap ? 1 : 0)) wx++
    }
    process.stderr.write(`\n${x} vs ${y}: ${wx}/${n} wins for ${x} (${((Date.now() - t0) / n / 1000).toFixed(1)}s per game, slowest hard move ${Math.round(worst)}ms)\n`); worst = 0
  }
}, 900_000)
