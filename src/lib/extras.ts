import type { DeckEntry, Zone } from './types'

export const yuyuteiSearchUrl = (cardId: string) =>
  `https://yuyu-tei.jp/sell/gcg/s/search?search_word=${encodeURIComponent(cardId)}`

// wanted: copies you want to own because you added the card to the buy list yourself
// trade: owned copies you're happy to swap
export interface CollectionItem { owned: number; ordered: number; priceYen?: number | null; wanted?: number; trade?: number }
export interface ToBuyRow { cardId: string; need: number; owned: number; ordered: number; toBuy: number }

// need = most copies any single deck uses; a card shared by two decks is only bought once
// My decks each need their own copies; of your Want to build decks, the one needing the most counts
export function toBuyList(built: DeckEntry[][], wish: DeckEntry[][], col: Record<string, CollectionItem>, opts: { includeOrdered?: boolean } = {}): ToBuyRow[] {
  const per = (d: DeckEntry[]) => { const m = new Map<string, number>(); for (const e of d) if (e.zone === 'main') m.set(e.cardId, (m.get(e.cardId) ?? 0) + e.qty); return m }
  const need = new Map<string, number>()
  for (const d of built) for (const [id, n] of per(d)) need.set(id, (need.get(id) ?? 0) + n)
  const most = new Map<string, number>()
  for (const d of wish) for (const [id, n] of per(d)) most.set(id, Math.max(most.get(id) ?? 0, n))
  for (const [id, n] of most) need.set(id, (need.get(id) ?? 0) + n)
  for (const [id, item] of Object.entries(col)) if (item.wanted) need.set(id, Math.max(need.get(id) ?? 0, item.wanted))
  const rows: ToBuyRow[] = []
  for (const [cardId, n] of need) {
    const { owned = 0, ordered = 0 } = col[cardId] ?? {}
    const toBuy = Math.max(0, n - owned - ordered)
    if (toBuy > 0 || (opts.includeOrdered && ordered > 0 && owned < n)) rows.push({ cardId, need: n, owned, ordered, toBuy })
  }
  return opts.includeOrdered ? rows.filter(r => r.toBuy === 0) : rows
}

export interface Record3 { w: number; l: number; d: number; pct: number }
export const matchupKey = (colours: string[]) => (colours.length ? [...colours].sort().join('-') : 'unknown')

export const EVENT_TYPES = ['Shop Battle', 'NTC', 'BCF', 'Gunslinger', 'Casual'] as const

export function eventTypeFromName(name: string): string {
  if (/ニュータイプチャレンジ|newtype challenge|\bNTC\b/i.test(name)) return 'NTC'
  if (/ショップバトル|shop battle/i.test(name)) return 'Shop Battle'
  if (/\bBCF\b|カードフェス|card fest/i.test(name)) return 'BCF'
  if (/gunslinger|ガンスリンガー/i.test(name)) return 'Gunslinger'
  return 'Other'
}

export function winRates(all: { deckName: string; eventType?: string; opponentColours: string[]; result: 'W' | 'L' | 'D' }[], eventType?: string) {
  const battles = eventType ? all.filter(b => b.eventType === eventType) : all
  const byDeck: Record<string, Record3> = {}
  const byMatchup: Record<string, Record3> = {}
  const add = (m: Record<string, Record3>, k: string, r: 'W' | 'L' | 'D') => {
    const x = (m[k] ??= { w: 0, l: 0, d: 0, pct: 0 })
    if (r === 'W') x.w++; else if (r === 'L') x.l++; else x.d++
    x.pct = x.w + x.l ? Math.round((100 * x.w) / (x.w + x.l)) : 0
  }
  for (const b of battles) { add(byDeck, b.deckName, b.result); add(byMatchup, matchupKey(b.opponentColours), b.result) }
  return { byDeck, byMatchup }
}

const ID = /\b([A-Za-z]{1,4}\d{0,2}-\d{3})\b/
const isResourceId = (id: string) => /^(R|RP)-/.test(id)

export function parseDeckText(text: string): DeckEntry[] {
  const out: DeckEntry[] = []
  let section: Zone | null = null
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (/^(main|メイン)/i.test(line)) { section = 'main'; continue }
    if (/^(resource|リソース)/i.test(line)) { section = 'resource'; continue }
    if (/^(consider|maybe|side)/i.test(line)) { section = 'consider'; continue }
    const m = line.match(ID)
    if (!m) continue
    const cardId = m[1].toUpperCase()
    const rest = line.replace(m[0], ' ')
    const qty = Number(rest.match(/(\d{1,2})/)?.[1] ?? 1)
    const zone: Zone = section === 'consider' ? 'consider' : isResourceId(cardId) ? 'resource' : section ?? 'main'
    const hit = out.find(e => e.cardId === cardId && e.zone === zone)
    if (hit) hit.qty += qty
    else out.push({ cardId, qty, zone })
  }
  return out
}

export function deckToText(entries: DeckEntry[]): string {
  const part = (z: Zone) => entries.filter(e => e.zone === z).map(e => `${e.qty}x ${e.cardId}`).join('\n')
  return `Main\n${part('main')}\nResource\n${part('resource')}`
}
