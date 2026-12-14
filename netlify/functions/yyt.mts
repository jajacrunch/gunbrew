// GET /api/yyt?card=GD05-017 → YUYU-TEI sell prices for each version of a card (cached 6h at the edge)
import type { Config } from '@netlify/functions'
import { parseYyt, yytCardId } from '../../src/lib/yuyutei'
import { fetchHtml } from './lib/supabaseMeta'

const json = (body: unknown, status = 200, cache = false) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json',
    ...(cache ? { 'cache-control': 'public, max-age=600', 'netlify-cdn-cache-control': 'public, s-maxage=21600, stale-while-revalidate=86400', 'netlify-vary': 'query=card' } : {}),
  },
})

export default async (req: Request) => {
  const card = yytCardId(new URL(req.url).searchParams.get('card') ?? '')
  if (!card) return json({ error: 'card number needed, e.g. GD05-017' }, 400)
  const url = `https://yuyu-tei.jp/sell/gcg/s/search?search_word=${encodeURIComponent(card)}`
  try {
    return json({ card, url, listings: parseYyt(await fetchHtml(url), card), fetchedAt: new Date().toISOString() }, 200, true)
  } catch (e) {
    return json({ error: (e as Error).message, url }, 502)
  }
}

export const config: Config = { path: '/api/yyt' }
