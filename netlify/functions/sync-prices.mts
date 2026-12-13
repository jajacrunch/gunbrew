// Hourly: refreshes YUYU-TEI prices for the 4 sets checked longest ago, so every set is a few hours fresh at most.
import type { Config } from '@netlify/functions'
import { refreshSet, stalest } from './lib/priceStore'

export default async () => {
  const results: Record<string, string> = {}
  for (const code of await stalest(4)) {
    try { results[code] = `${await refreshSet(code)} cards` } catch (e) { results[code] = `error: ${(e as Error).message}` }
    await new Promise(r => setTimeout(r, 1500)) // be polite
  }
  console.log(JSON.stringify(results))
  return new Response(JSON.stringify(results), { headers: { 'content-type': 'application/json' } })
}

export const config: Config = { schedule: '@hourly' }
