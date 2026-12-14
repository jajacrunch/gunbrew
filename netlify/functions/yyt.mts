// GET /api/yyt?card=GD05-017 → YUYU-TEI sell prices for each version of a card (cached 6h at the edge)
import type { Config } from '@netlify/functions'
import { parseYyt, yytCardId } from '../../src/lib/yuyutei'
// YUYU-TEI turns away obvious bots, so ask like a normal browser would
async function fetchPage(url: string): Promise<string> {
  const res = await fetch(url, { headers: {
    'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'accept-language': 'ja,en;q=0.8', referer: 'https://yuyu-tei.jp/',
  } })
  if (!res.ok) throw new Error(`YUYU-TEI answered ${res.status}`)
  return res.text()
}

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
    return json({ card, url, listings: parseYyt(await fetchPage(url), card), fetchedAt: new Date().toISOString() }, 200, true)
  } catch (e) {
    return json({ error: (e as Error).message, url }, 502)
  }
}

export const config: Config = { path: '/api/yyt' }
