import { getStore } from '@netlify/blobs'
import sets from '../../../public/sets.json' with { type: 'json' }
import { parseSetPage, setPageUrl, toPriceFile, type SetPrices } from '../../../src/lib/yuyutei'
import { fetchHtml } from './supabaseMeta'

// main sets and starter decks; promo pages repeat numbers with event versions, so they're left out
export const SET_CODES = (sets as { code: string }[]).map(s => s.code).filter(c => /^(GD|ST|EB)\d+$/.test(c))

const store = () => getStore('yuyutei-prices')
type Saved = { updated: string; prices: SetPrices }

export async function refreshSet(code: string): Promise<number> {
  const prices = parseSetPage(await fetchHtml(setPageUrl(code)))
  const n = Object.keys(prices).length
  // an empty read means the page changed or failed; keep yesterday's prices instead
  if (n) await store().setJSON(code, { updated: new Date().toISOString(), prices } satisfies Saved)
  return n
}

export async function readAll(): Promise<Record<string, Saved>> {
  const s = store()
  const out: Record<string, Saved> = {}
  for (const code of SET_CODES) { const v = await s.get(code, { type: 'json' }) as Saved | null; if (v) out[code] = v }
  return out
}

export const priceFile = async () => toPriceFile(await readAll())

// the sets checked longest ago (never-checked first)
export async function stalest(n: number): Promise<string[]> {
  const all = await readAll()
  return [...SET_CODES].sort((a, b) => (all[a]?.updated ?? '').localeCompare(all[b]?.updated ?? '')).slice(0, n)
}
