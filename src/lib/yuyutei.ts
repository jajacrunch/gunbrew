import * as cheerio from 'cheerio'

// one listing on YUYU-TEI's sell page: a version (rarity) of a card with its price and stock
export interface YytListing { rarity: string; name: string; priceYen: number; stock: 'in' | 'out' | number | null; parallel: boolean }

export const yytCardId = (s: string) => (/^[A-Z]{1,5}\d{0,2}-\d{3}$/.test(s) ? s : null)

// reads every card's listings on a YUYU-TEI sell page; works on the page text so small layout changes don't break it.
// Only search results count (they show stock); promo boxes repeat cards without stock and are skipped.
export function parseYytPage(html: string): Map<string, YytListing[]> {
  const $ = cheerio.load(html.replace(/></g, '> <')) // keep words in separate tags apart
  $('script, style, noscript').remove()
  const text = $('body').text().replace(/\s+/g, ' ')
  const re = /([A-Z]{1,5}\d{0,2}-\d{3}) ([A-Z]{1,4}\+{0,2}) ([^円]{1,160}?) ([\d,]+) ?円 ?在庫 ?[:：] ?(\d+ ?点|◯|○|×|✕)/g
  const out = new Map<string, Map<string, YytListing>>()
  for (const m of text.matchAll(re)) {
    const [, id, rarity, rawName, price, s] = m
    const name = rawName.split(id)[0].trim()
    const stock: YytListing['stock'] = /^\d/.test(s) ? Number.parseInt(s, 10) : /[×✕]/.test(s) ? 'out' : 'in'
    const l: YytListing = { rarity, name, priceYen: Number(price.replace(/,/g, '')), stock, parallel: /パラレル/.test(name) }
    if (!out.has(id)) out.set(id, new Map())
    const k = `${rarity}|${name}`
    if (!out.get(id)!.has(k)) out.get(id)!.set(k, l)
  }
  return new Map([...out].map(([id, m]) => [id, [...m.values()]]))
}

export function parseYyt(html: string, cardId: string): YytListing[] {
  return parseYytPage(html).get(cardId) ?? []
}

export const yytSearchUrl = (cardId: string) => `https://yuyu-tei.jp/sell/gcg/s/search?search_word=${encodeURIComponent(cardId)}`

export const inStock = (l: YytListing) => l.stock === 'in' || (typeof l.stock === 'number' && l.stock > 0)

// shop/event/winner promos are named like 0ガンダム(ショップバトル2025...) on YUYU-TEI
export const isPromo = (l: YytListing) => /ショップ|プロモ|大会|イベント|優勝|入賞|参加|配布|チャンピオン|PR/.test(l.name)

// the listings that match the version on screen
export function yytFor(listings: YytListing[], v: { art: string | null; rarity: string; listed: boolean; print: string }): YytListing[] {
  const promoView = !!v.print || (!!v.art && !v.listed)
  if (promoView) {
    const promos = listings.filter(isPromo)
    return promos.length ? promos : listings
  }
  const pick = listings.filter(l => !isPromo(l) && l.parallel === !!v.art && (!v.rarity || l.rarity === v.rarity))
  return pick.length ? pick : listings.filter(l => !isPromo(l) && l.parallel === !!v.art)
}
