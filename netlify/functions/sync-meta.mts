// Nightly: finds new BANDAI TCG+ GCG JA sanctioned events and stores their top decks.
import type { Config } from '@netlify/functions'
import { parseTournament } from '../../src/lib/bandai'
import { findEventUrls, upsertEvent } from './lib/metaStore'
import { cardColours, fetchHtml, serviceDb } from './lib/supabaseMeta'

const LIST_URL = process.env.META_LIST_URL ?? 'https://d.bandai-tcg-plus.com/gcgja/tournament/sanctioned'
const MAX_PER_RUN = 20

export default async () => {
  const db = serviceDb()
  const urls = findEventUrls(await fetchHtml(LIST_URL)).slice(0, MAX_PER_RUN)
  const results: Record<string, string> = {}
  for (const url of urls) {
    try {
      if (await db.findEventByUrl(url)) { results[url] = 'skipped'; continue }
      const ev = parseTournament(await fetchHtml(url), url)
      results[url] = `${await upsertEvent(db, ev, cardColours)} (${ev.decks.length} decks)`
      await new Promise(r => setTimeout(r, 1000)) // be polite
    } catch (e) { results[url] = `error: ${(e as Error).message}` }
  }
  console.log(JSON.stringify({ found: urls.length, results }))
  return new Response(JSON.stringify(results), { headers: { 'content-type': 'application/json' } })
}

export const config: Config = { schedule: '@daily' }
