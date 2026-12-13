import { useEffect, useState } from 'react'
import type { PriceFile } from '../lib/yuyutei'
import type { Card } from '../lib/types'

let cache: Promise<PriceFile | null> | null = null
export function loadPrices(): Promise<PriceFile | null> {
  cache ??= fetch('/api/prices').then(r => (r.ok ? r.json() : null)).then(j => (j?.prices ? j as PriceFile : null)).catch(() => null)
  return cache
}

export function usePrices() {
  const [p, setP] = useState<PriceFile | null>(null)
  useEffect(() => { loadPrices().then(setP) }, [])
  return p
}

// YUYU-TEI price for a card's normal art, or one of its alt arts
export function priceOf(p: PriceFile | null, card: Pick<Card, 'id' | 'rarity'> | undefined, rarity?: string) {
  if (!p || !card) return undefined
  return p.prices[card.id]?.[rarity ?? card.rarity ?? '']
}

// normal-art prices for a set of cards, for buy lists
export function basePrices(p: PriceFile | null, cards: Map<string, Card>): Record<string, number> {
  const out: Record<string, number> = {}
  if (!p) return out
  for (const [id, c] of cards) { const v = priceOf(p, c); if (v) out[id] = v.yen }
  return out
}

export function checkedAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return ''
  const h = Math.round((now - Date.parse(iso)) / 3_600_000)
  return h < 1 ? 'checked within the hour' : h < 48 ? `checked ${h}h ago` : `checked ${Math.round(h / 24)} days ago`
}
