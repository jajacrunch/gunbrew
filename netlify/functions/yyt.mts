// YUYU-TEI prices. YUYU-TEI blocks servers, so the phone fetches the page (Gunbrew Shortcut) and posts it here.
// POST /api/yyt  body: the YUYU-TEI search page → saves every card on it
// GET  /api/yyt?card=GD05-017 → the saved prices for that card
import type { Config } from '@netlify/functions'
import { createClient } from '@supabase/supabase-js'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../../src/config'
import { parseYytPage, yytCardId, yytSearchUrl, type YytListing } from '../../src/lib/yuyutei'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
})

// the public key is enough: prices are readable by anyone, and saving goes through save_yyt_prices
function db() {
  return createClient(process.env.SUPABASE_URL ?? SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
}

// the Shortcut may send the page as a raw file, a form or JSON: take whichever it is
async function pageFrom(req: Request): Promise<string> {
  const type = req.headers.get('content-type') ?? ''
  if (type.includes('multipart/form-data') || type.includes('application/x-www-form-urlencoded')) {
    const form = await req.formData()
    for (const v of form.values()) {
      const text = typeof v === 'string' ? v : await v.text()
      if (text.includes('円')) return text
    }
    return ''
  }
  const text = await req.text()
  if (type.includes('application/json')) {
    try {
      const body = JSON.parse(text) as unknown
      const vals = typeof body === 'string' ? [body] : Object.values(body as Record<string, unknown>)
      return (vals.find(v => typeof v === 'string' && v.includes('円')) as string | undefined) ?? ''
    } catch { return text }
  }
  return text
}

export default async (req: Request) => {
  try {
    if (req.method === 'POST') {
      const html = await pageFrom(req)
      if (html.length > 3_000_000) return json({ error: 'Page too big' }, 413)
      const cards = parseYytPage(html)
      if (!cards.size) return json({ error: 'No YUYU-TEI prices found on that page' }, 422)
      const now = new Date().toISOString()
      const rows = [...cards].slice(0, 200).map(([card_id, listings]) => ({ card_id, listings, fetched_at: now }))
      const { error } = await db().rpc('save_yyt_prices', { rows: rows.map(({ card_id, listings }) => ({ card_id, listings })) })
      if (error) throw new Error(error.message.includes('save_yyt_prices') ? 'Run the YUYU-TEI save SQL in Supabase first' : error.message)
      return json({ saved: rows.map(r => r.card_id) })
    }
    const card = yytCardId(new URL(req.url).searchParams.get('card') ?? '')
    if (!card) return json({ error: 'This is Gunbrew\'s YUYU-TEI link. The Shortcut should send the YUYU-TEI page here with POST (see the setup steps in Gunbrew).' }, 400)
    const { data, error } = await db().from('yyt_prices').select('listings, fetched_at').eq('card_id', card).maybeSingle()
    if (error) throw new Error(error.message.includes('yyt_prices') ? 'Run the YUYU-TEI table SQL in Supabase first' : error.message)
    return json({ card, url: yytSearchUrl(card), listings: (data?.listings ?? []) as YytListing[], fetchedAt: data?.fetched_at ?? null })
  } catch (e) {
    return json({ error: (e as Error).message }, 502)
  }
}

export const config: Config = { path: '/api/yyt' }
