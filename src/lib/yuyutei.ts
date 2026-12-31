// YUYU-TEI prices. Their site blocks servers, so your own browser reads the set pages (via the bookmark) and hands them to Gunbrew.

export interface YytListing { rarity: string; name: string; priceYen: number; stock: 'in' | 'out' | number | null; parallel: boolean }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1)))
  return ENT[e.toLowerCase()] ?? m
})

// each piece of text on the page becomes a line
export function htmlToLines(html: string): string[] {
  return decode(html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, '\n'))
    .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

const HEAD = /^([A-Z]{1,5}\d{0,2}-\d{3}) ([A-Z]{1,4}\+{0,3}) (.+)$/
const PRICE = /^([\d,]+) ?円$/

// cards on a set page: a "GD01-006 R Name" line, then the prices (on sale: old then new) and stock
export function parseYytHtml(html: string): Map<string, YytListing[]> {
  const lines = htmlToLines(html)
  const out = new Map<string, YytListing[]>()
  for (let i = 0; i < lines.length; i++) {
    const h = HEAD.exec(lines[i])
    if (!h) continue
    const [, id, rarity, name] = h
    let price: number | null = null
    let stock: YytListing['stock'] = null
    for (let j = i + 1; j < lines.length && j < i + 14 && !HEAD.test(lines[j]); j++) {
      const p = PRICE.exec(lines[j])
      if (p) price = Number(p[1].replace(/,/g, ''))
      const n = /在庫\s*[:：]?\s*(\d+)/.exec(lines[j])
      if (n) stock = Number(n[1])
      else if (/売り?切れ?|SOLD ?OUT|在庫\s*[:：]?\s*(なし|×|✕)/i.test(lines[j])) stock = 'out'
    }
    if (price === null) continue
    const list = out.get(id) ?? []
    if (!list.some(l => l.rarity === rarity && l.name === name)) list.push({ rarity, name, priceYen: price, stock, parallel: /パラレル/.test(name) })
    out.set(id, list)
  }
  return out
}

export const inStock = (l: YytListing) => l.stock !== 'out' && l.stock !== 0
// shop/event/winner promos are named like 0ガンダム(ショップバトル2025...) on YUYU-TEI
export const isPromo = (l: YytListing) => /ショップ|プロモ|大会|イベント|優勝|入賞|参加|配布|チャンピオン/.test(l.name) || l.rarity === 'P'

// cheapest normal (not parallel, not promo) copy that's in stock
export function cheapest(listings: YytListing[]): number | null {
  const ok = listings.filter(l => !l.parallel && !isPromo(l) && inStock(l))
  return ok.length ? Math.min(...ok.map(l => l.priceYen)) : null
}

export const yytSearchUrl = (cardId: string) => `https://yuyu-tei.jp/sell/gcg/s/search?search_word=${encodeURIComponent(cardId)}`

// The bookmark: run on yuyu-tei.jp, it opens Gunbrew, gets the list of sets from it,
// fetches each set page with your browser and passes the page to Gunbrew. Nothing else.
export function yytBookmarklet(gunbrewOrigin: string): string {
  const src = `(()=>{const G='${gunbrewOrigin}';if(!/(^|\\.)yuyu-tei\\.jp$/.test(location.hostname)){alert('Open yuyu-tei.jp first, then tap this bookmark.');return}
const w=window.open(G+'/yyt','gunbrew-yyt');let go=false;
addEventListener('message',async e=>{if(e.origin!==G||!e.data||e.data.type!=='gunbrew-sets'||go)return;go=true;
for(const s of e.data.sets){let st=0,h='';try{const r=await fetch('/sell/gcg/s/'+encodeURIComponent(s),{credentials:'include'});st=r.status;if(r.ok)h=await r.text()}catch(x){}
w.postMessage({type:'gunbrew-page',set:s,status:st,html:h},G)}
w.postMessage({type:'gunbrew-done'},G)})})()`
  return 'javascript:' + encodeURIComponent(src.replace(/\n/g, ''))
}
