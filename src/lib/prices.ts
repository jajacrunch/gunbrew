import type { Card } from './types'

// one price you saw for one version of a card at one shop
export interface PriceEntry { id: string; cardId: string; art: string | null; shop: string; priceYen: number; seenOn: string; note: string; lat?: number | null; lng?: number | null }
// the most you'll pay for one version
export interface PriceTarget { cardId: string; art: string | null; maxYen: number }

export interface CardVersion { art: string | null; label: string; rarity: string; imageUrl: string }

// Normal first, then each alt art as AA (numbered when two share a rarity, e.g. AA 1, AA 2)
// alt arts the card list is missing but the image server has (found by checking gaps, e.g. _p1 when only _p2 is listed)
export const artNumber = (art: string) => Number(art.match(/_p(\d+)$/)?.[1] ?? 0)
// where a version the card list is missing might be: the usual image server first, then Bandai's
export function artImageCandidates(card: Card, art: string): string[] {
  return [card.imageUrl.replace(/[^/]+$/, `${art}.webp`), `https://www.gundam-gcg.com/en/images/cards/card/${art}.webp`]
}
const foundUrls = new Map<string, string>()
export const rememberArtImage = (art: string, url: string) => { foundUrls.set(art, url) }
export function artImage(card: Card, art: string): string {
  return foundUrls.get(art) ?? artImageCandidates(card, art)[0]
}
export function missingArtIds(card: Card, ahead = 3): string[] {
  const have = new Set((card.arts ?? []).map(a => artNumber(a.id)))
  const top = Math.max(1, ...have)
  const out: string[] = []
  for (let k = 1; k <= top + ahead; k++) if (!have.has(k)) out.push(`${card.id}_p${k}`)
  return out
}

export function cardVersions(card: Card, extra: string[] = []): CardVersion[] {
  const listed = new Set((card.arts ?? []).map(a => a.id))
  const arts = [...(card.arts ?? []), ...extra.filter(id => !listed.has(id)).map(id => ({ id, rarity: '', imageUrl: artImage(card, id) }))]
    .sort((a, b) => artNumber(a.id) - artNumber(b.id))
  const count = (r: string) => arts.filter(a => a.rarity === r).length
  const seen = new Map<string, number>()
  return [
    { art: null, label: 'Normal', rarity: card.rarity ?? '', imageUrl: card.imageUrl },
    ...arts.map(a => {
      const n = (seen.get(a.rarity) ?? 0) + 1
      seen.set(a.rarity, n)
      return { art: a.id, label: !a.rarity ? 'Promo or AA' : count(a.rarity) > 1 ? `AA ${n}` : 'AA', rarity: a.rarity, imageUrl: a.imageUrl }
    }),
  ]
}

// your own versions the card list doesn't have (e.g. the AA without logo) are stored as "<art>~<name>"
export function splitArt(art: string | null): { base: string | null; variant: string } {
  if (!art) return { base: null, variant: '' }
  const i = art.indexOf('~')
  return i < 0 ? { base: art, variant: '' } : { base: art.slice(0, i) || null, variant: art.slice(i + 1) }
}
export function withVariant(base: string | null, variant: string, cardId: string): string | null {
  const v = variant.replace(/~/g, '').trim().slice(0, 30)
  return v ? `${base ?? cardId}~${v}` : base
}
const baseArt = (art: string | null, cardId?: string) => { const b = splitArt(art).base; return b === cardId ? null : b }

export function versionOf(card: Card | undefined, art: string | null): CardVersion | undefined {
  if (!card) return undefined
  const b = baseArt(art, card.id)
  const v = cardVersions(card, b && b.startsWith(`${card.id}_p`) ? [b] : []).find(x => x.art === b)
  const variant = splitArt(art).variant
  return v && variant ? { ...v, art, label: `${v.label} · ${variant}` } : v
}

export function versionLabel(card: Card | undefined, art: string | null): string {
  const v = versionOf(card, art)
  if (!v) return art ? 'AA' : 'Normal'
  return v.rarity ? `${v.label} · ${v.rarity}` : v.label
}

// your own version names already used for one picture of a card
export function variantsOf(prices: { cardId: string; art: string | null }[], cardId: string, base: string | null): string[] {
  const out = new Set<string>()
  for (const p of prices) {
    if (p.cardId !== cardId) continue
    const s = splitArt(p.art)
    if (s.variant && baseArt(p.art, cardId) === base) out.add(s.variant)
  }
  return [...out].sort()
}

export const versionKey = (cardId: string, art: string | null) => art ?? cardId
export const shopKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

const newer = (a: PriceEntry, b: PriceEntry) => a.seenOn > b.seenOn || (a.seenOn === b.seenOn && a.id > b.id)

// newest price at each shop, cheapest first
export function latestByShop(entries: PriceEntry[]): PriceEntry[] {
  const by = new Map<string, PriceEntry>()
  for (const e of entries) {
    const k = shopKey(e.shop), cur = by.get(k)
    if (!cur || newer(e, cur)) by.set(k, e)
  }
  return [...by.values()].sort((a, b) => a.priceYen - b.priceYen)
}

export interface Summary { key: string; cardId: string; art: string | null; entries: PriceEntry[]; shops: PriceEntry[]; best: PriceEntry; worst: PriceEntry; gap: number; lastSeen: string }

export function summarise(all: PriceEntry[]): Summary[] {
  const groups = new Map<string, PriceEntry[]>()
  for (const e of all) {
    const k = versionKey(e.cardId, e.art)
    groups.set(k, [...(groups.get(k) ?? []), e])
  }
  return [...groups.entries()].map(([key, entries]) => {
    const shops = latestByShop(entries)
    const best = shops[0], worst = shops[shops.length - 1]
    return { key, cardId: entries[0].cardId, art: entries[0].art, entries, shops, best, worst, gap: worst.priceYen - best.priceYen, lastSeen: entries.reduce((m, e) => (e.seenOn > m ? e.seenOn : m), '') }
  })
}

export type Verdict =
  | { kind: 'none' }
  | { kind: 'best' | 'close' | 'over'; diff: number; vs: PriceEntry }

// how a price you see now compares with the cheapest other shop you've logged
export function verdict(priceYen: number, shop: string, entries: PriceEntry[]): Verdict {
  const others = latestByShop(entries).filter(e => shopKey(e.shop) !== shopKey(shop))
  if (!others.length || !(priceYen > 0)) return { kind: 'none' }
  const vs = others[0], d = priceYen - vs.priceYen
  if (d <= 0) return { kind: 'best', diff: -d, vs }
  if (d <= 100 || d <= vs.priceYen * 0.1) return { kind: 'close', diff: d, vs }
  return { kind: 'over', diff: d, vs }
}

export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function daysAgo(date: string, today = localDate()): number {
  const t = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) }
  return Math.round((t(today) - t(date)) / 864e5)
}

export function agoText(date: string, today?: string): string {
  const n = daysAgo(date, today)
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 30 ? `${n} days ago` : `${Math.round(n / 30)} mo ago`
}

export const STALE_DAYS = 30

// cards the list doesn't have at all (e.g. collab promos) are saved as "X:<name>"
export const CUSTOM = 'X:'
export const isCustom = (cardId: string) => cardId.startsWith(CUSTOM)
export const customName = (cardId: string) => cardId.slice(CUSTOM.length)
export const customId = (name: string) => CUSTOM + name.replace(/\s+/g, ' ').trim().slice(0, 60)
