import * as cheerio from 'cheerio'

// one listing on YUYU-TEI's sell page: a version (rarity) of a card with its price and stock
export interface YytListing { rarity: string; name: string; priceYen: number; stock: 'in' | 'out' | number | null; parallel: boolean }

export const yytCardId = (s: string) => (/^[A-Z]{1,5}\d{0,2}-\d{3}$/.test(s) ? s : null)

// reads listings for one card number from a search page; works on the page text so small layout changes don't break it
export function parseYyt(html: string, cardId: string): YytListing[] {
  const $ = cheerio.load(html.replace(/></g, '> <')) // keep words in separate tags apart
  $('script, style, noscript').remove()
  const text = $('body').text().replace(/\s+/g, ' ')
  const id = cardId.replace(/[-+]/g, m => `\\${m}`)
  const re = new RegExp(`${id} ([A-Z]{1,4}\\+{0,2}) ([^円]{1,160}?) ([\\d,]+) ?円(?: ?在庫 ?[:：] ?(\\d+ ?点|◯|○|×|✕))?`, 'g')
  const out = new Map<string, YytListing>()
  for (const m of text.matchAll(re)) {
    const name = m[2].split(cardId)[0].trim()
    const s = m[4]
    const stock: YytListing['stock'] = !s ? null : /^\d/.test(s) ? Number.parseInt(s, 10) : /[×✕]/.test(s) ? 'out' : 'in'
    const l: YytListing = { rarity: m[1], name, priceYen: Number(m[3].replace(/,/g, '')), stock, parallel: /パラレル/.test(name) }
    const k = `${l.rarity}|${l.name}`
    const cur = out.get(k)
    if (!cur || (cur.stock === null && l.stock !== null)) out.set(k, l) // prefer the search result (has stock) over promo boxes
  }
  return [...out.values()]
}

export const inStock = (l: YytListing) => l.stock === 'in' || (typeof l.stock === 'number' && l.stock > 0)
