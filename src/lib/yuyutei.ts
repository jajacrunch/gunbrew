// Reads YUYU-TEI set pages ("シングルカード販売") into prices by card number and rarity.
// Works on the page text, not its layout: each card shows "GD01-006 R デルタプラス" and then "320 円".

export interface PriceEntry { yen: number; name: string }
// number -> rarity -> one entry per listed version (alt arts can have several with the same rarity)
export type SetPrices = Record<string, Record<string, PriceEntry[]>>
export interface PriceFile { updated: string | null; sets: Record<string, string>; prices: Record<string, Record<string, { yen: number; versions: number }>> }

const RARITY = '(LR\\+\\+|LR\\+|LR|R\\+|R|U\\+|U|C\\+|C|P\\+|P)'
const LABEL = new RegExp(`\\b([A-Z]{1,3}\\d{0,2}-\\d{3})\\s+${RARITY}\\s+([^<>"\\n]{1,80})`, 'g')
const PRICE = /([\d,]{1,9})\s*円/g

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')

export function parseSetPage(html: string): SetPrices {
  // drop scripts and styles so numbers in them aren't read as prices
  const text = decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' '))
  const hits = [...text.matchAll(LABEL)].map(m => ({ at: m.index!, end: m.index! + m[0].length, num: m[1], rarity: m[2], name: m[3].trim() }))
  const out: SetPrices = {}
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i]
    const segment = text.slice(h.end, hits[i + 1]?.at ?? text.length)
    // a sale shows the old price struck through next to the new one; keep the lower
    const yen = [...segment.matchAll(PRICE)].map(m => Number(m[1].replace(/,/g, ''))).filter(n => n > 0 && n < 10_000_000)
    if (!yen.length) continue // sold out or the same label repeated before its price
    const price = Math.min(...yen)
    const versions = ((out[h.num] ??= {})[h.rarity] ??= [])
    const same = versions.find(v => v.name === h.name)
    if (same) same.yen = Math.min(same.yen, price)
    else versions.push({ yen: price, name: h.name })
  }
  return out
}

// merge set pages into what the app reads: cheapest price per number + rarity, and how many versions share it
export function toPriceFile(sets: Record<string, { updated: string; prices: SetPrices }>): PriceFile {
  const prices: PriceFile['prices'] = {}
  const when: Record<string, string> = {}
  let latest: string | null = null
  for (const [code, s] of Object.entries(sets)) {
    when[code] = s.updated
    if (!latest || s.updated > latest) latest = s.updated
    for (const [num, byRarity] of Object.entries(s.prices)) for (const [r, list] of Object.entries(byRarity)) {
      const cur = (prices[num] ??= {})[r]
      const yen = Math.min(...list.map(v => v.yen))
      prices[num][r] = cur ? { yen: Math.min(cur.yen, yen), versions: Math.max(cur.versions, list.length) } : { yen, versions: list.length }
    }
  }
  return { updated: latest, sets: when, prices }
}

export const setPageUrl = (code: string) => `https://yuyu-tei.jp/sell/gcg/s/${code.toLowerCase()}`
