import * as cheerio from 'cheerio/slim'
import type { AnyNode } from 'domhandler'

const CARD_ID = /([A-Z]{1,4}\d{0,2}-\d{3})/

export interface ParsedDeck { placing: number; player: string; cards: { cardId: string; qty: number; imageUrl: string }[] }
export interface ParsedEvent { sourceUrl: string; name: string; store: string | null; date: string | null; decks: ParsedDeck[] }

function fullyDecode(s: string): string {
  for (let i = 0; i < 4; i++) {
    try { const d = decodeURIComponent(s); if (d === s) break; s = d } catch { break }
  }
  return s
}

// unwraps /_next/image?url=... and returns the files.bandai-tcg-plus.com url
export function rawImageUrl(src: string): string {
  const s = fullyDecode(src.replace(/&amp;/g, '&'))
  const m = s.match(/https?:\/\/files\.bandai-tcg-plus\.com\/card_image\/[^\s&?"]+/)
  return m ? m[0] : s
}

export function cardIdFromImageUrl(url: string): string | null {
  const s = fullyDecode(url)
  if (!s.includes('card_image')) return null
  const file = s.split('card_image/')[1]?.split(/[?&]/)[0] ?? ''
  const m = file.match(CARD_ID)
  return m ? m[1] : null
}

type Tok = { t: 'text'; v: string } | { t: 'img'; src: string }

export function parseTournament(html: string, sourceUrl: string): ParsedEvent {
  const $ = cheerio.load(html)
  const toks: Tok[] = []
  const walk = (nodes: AnyNode[]) => {
    for (const n of nodes) {
      if (n.type === 'text') { const v = $(n).text().trim(); if (v) toks.push({ t: 'text', v }) }
      else if (n.type === 'tag') {
        if (n.name === 'script' || n.name === 'style' || n.name === 'noscript') continue
        if (n.name === 'img') { const src = $(n).attr('src') ?? ''; if (src) toks.push({ t: 'img', src }) }
        walk(n.children as AnyNode[])
      }
    }
  }
  walk($.root().children().toArray())

  const name = $('h1').first().text().trim() || $('title').text().trim()
  const texts = toks.filter(t => t.t === 'text').map(t => (t as { v: string }).v)
  const store = texts.find(v => /店|ショップ|SHOP/i.test(v) && v.length < 60 && v !== name) ?? null
  const dm = texts.join(' ').match(/(\d{4})[/.\-年](\d{1,2})[/.\-月](\d{1,2})/)
  const date = dm ? `${dm[1]}-${dm[2].padStart(2, '0')}-${dm[3].padStart(2, '0')}` : null

  const decks: ParsedDeck[] = []
  let cur: ParsedDeck | null = null
  let inMain = false
  let pending: { cardId: string; imageUrl: string } | null = null
  for (const tok of toks) {
    if (tok.t === 'text') {
      const player = tok.v.match(/^(.+?)\s*選手$/)
      if (player) {
        cur = { placing: decks.length + 1, player: player[1], cards: [] }
        decks.push(cur); inMain = true; pending = null
        continue
      }
      if (!cur) continue
      if (tok.v.includes('メインデッキ')) { inMain = true; continue }
      if (/リソースデッキ|EXデッキ|トークン/.test(tok.v)) { inMain = false; pending = null; continue }
      const q = tok.v.match(/^[x×]?\s*(\d{1,2})\s*(枚)?$/i)
      if (q && pending && inMain) {
        const qty = Number(q[1])
        const hit = cur.cards.find(c => c.cardId === pending!.cardId)
        if (hit) hit.qty += qty
        else cur.cards.push({ ...pending, qty })
        pending = null
      }
    } else if (cur && inMain) {
      const cardId = cardIdFromImageUrl(tok.src)
      if (cardId) pending = { cardId, imageUrl: rawImageUrl(tok.src) }
    }
  }
  return { sourceUrl, name, store, date, decks: decks.filter(d => d.cards.length > 0) }
}
