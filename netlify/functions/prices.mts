// GET /api/prices: YUYU-TEI prices by card number and rarity.
// GET /api/prices?check=GD01: reads that set page now and shows what was found (for checking the reader).
import type { Config } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { SET_CODES, priceFile, refreshSet } from './lib/priceStore'

const json = (body: unknown, cache = 'no-store') => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', 'cache-control': cache } })

export default async (req: Request) => {
  const check = new URL(req.url).searchParams.get('check')?.toUpperCase()
  if (check) {
    if (!SET_CODES.includes(check)) return json({ error: `Unknown set. Try one of: ${SET_CODES.join(', ')}` })
    // at most one live read per set every 10 minutes
    const saved = await getStore('yuyutei-prices').get(check, { type: 'json' }) as { updated: string } | null
    if (saved && Date.now() - Date.parse(saved.updated) < 10 * 60_000) return json({ set: check, note: 'Checked less than 10 minutes ago' })
    try {
      const n = await refreshSet(check)
      const file = await priceFile()
      const sample = Object.entries(file.prices).filter(([k]) => k.startsWith(check)).slice(0, 8)
      return json({ set: check, cardsFound: n, sample })
    } catch (e) { return json({ set: check, error: (e as Error).message }) }
  }
  return json(await priceFile(), 'public, max-age=1800')
}

export const config: Config = { path: '/api/prices' }
