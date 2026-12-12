// POST {url}: lets a signed-in user add a BANDAI TCG+ event page by link.
import type { Config } from '@netlify/functions'
import { createClient } from '@supabase/supabase-js'
import { parseTournament } from '../../src/lib/bandai'
import { isBandaiEventUrl, upsertEvent } from './lib/metaStore'
import { cardColours, fetchHtml, serviceDb } from './lib/supabaseMeta'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../../src/config'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  // must be signed in
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '')
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY ?? SUPABASE_PUBLISHABLE_KEY
  if (!token || !url || !anon) return json({ error: 'Sign in first' }, 401)
  const { data: user } = await createClient(url, anon).auth.getUser(token)
  if (!user?.user) return json({ error: 'Sign in first' }, 401)

  const body = await req.json().catch(() => ({})) as { url?: string }
  const eventUrl = (body.url ?? '').trim().replace(/\/$/, '')
  if (!isBandaiEventUrl(eventUrl)) return json({ error: 'Paste a BANDAI TCG+ Gundam (JA) tournament results link ending in /single' }, 400)
  try {
    const ev = parseTournament(await fetchHtml(eventUrl), eventUrl)
    const result = await upsertEvent(serviceDb(), ev, cardColours)
    return json({ result, decks: ev.decks.length, name: ev.name })
  } catch (e) {
    return json({ error: (e as Error).message }, 502)
  }
}

export const config: Config = { path: '/api/import-event' }
