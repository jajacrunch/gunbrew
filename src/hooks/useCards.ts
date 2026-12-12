import { useEffect, useState } from 'react'
import type { Card } from '../lib/types'

let cache: Promise<Map<string, Card>> | null = null
export function loadCards(onProgress?: (part: number) => void): Promise<Map<string, Card>> {
  cache ??= fetch('/cards.json').then(async r => {
    if (!r.ok) throw new Error(`Card list didn't load (${r.status})`)
    const reader = r.body?.getReader()
    if (!reader || !onProgress) return r.json()
    const chunks: Uint8Array[] = []
    let got = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value); got += value.length
      onProgress(Math.min(1, got / __CARDS_BYTES__))
    }
    const all = new Uint8Array(got)
    let at = 0
    for (const c of chunks) { all.set(c, at); at += c.length }
    return JSON.parse(new TextDecoder().decode(all))
  }).then((cs: Card[]) => new Map(cs.map(c => [c.id, c])))
  cache.catch(() => { cache = null })
  return cache
}

export function useCards() {
  const [cards, setCards] = useState<Map<string, Card> | null>(null)
  useEffect(() => { loadCards().then(setCards).catch(() => setCards(new Map())) }, [])
  return cards
}
