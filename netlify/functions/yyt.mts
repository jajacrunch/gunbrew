// YUYU-TEI prices. YUYU-TEI blocks servers, so the phone fetches the page (Gunbrew Shortcut) and posts it here.
// POST /api/yyt  body: the YUYU-TEI search page → saves every card on it
// GET  /api/yyt?card=GD05-017 → the saved prices for that card
import type { Config } from '@netlify/functions'
import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL } from '../../src/config'
import { parseYytPage, yytCardId, yytSearchUrl, type YytListing } from '../../src/lib/yuyutei'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
})

function db() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set on Netlify')
  return createClient(process.env.SUPABASE_URL ?? SUPABASE_URL, key, { auth: { persistSession: false } })
}

export default async (req: Request) => {
  try {
    if (req.method === 'POST') {
      const html = await req.text()
      if (html.length > 3_000_000) return json({ error: 'Page too big' }, 413)
      const cards = parseYytPage(html)
      if (!cards.size) return json({ error: 'No YUYU-TEI prices found on that page' }, 422)
      const now = new Date().toISOString()
      const rows = [...cards].slice(0, 200).map(([card_id, listings]) => ({ card_id, listings, fetched_at: now }))
      const { error } = await db().from('yyt_prices').upsert(rows)
      if (error) throw new Error(error.message)
      return json({ saved: rows.map(r => r.card_id) })
    }
    const card = yytCardId(new URL(req.url).searchParams.get('card') ?? '')
    if (!card) return json({ error: 'card number needed, e.g. GD05-017' }, 400)
    const { data, error } = await db().from('yyt_prices').select('listings, fetched_at').eq('card_id', card).maybeSingle()
    if (error) throw new Error(error.message)
    return json({ card, url: yytSearchUrl(card), listings: (data?.listings ?? []) as YytListing[], fetchedAt: data?.fetched_at ?? null })
  } catch (e) {
    return json({ error: (e as Error).message }, 502)
  }
}

export const config: Config = { path: '/api/yyt' }
