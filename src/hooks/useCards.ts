import { useEffect, useState } from 'react'
import type { Card } from '../lib/types'

let cache: Promise<Map<string, Card>> | null = null
export function loadCards(): Promise<Map<string, Card>> {
  cache ??= fetch('/cards.json').then(r => r.json()).then((cs: Card[]) => new Map(cs.map(c => [c.id, c])))
  return cache
}

export function useCards() {
  const [cards, setCards] = useState<Map<string, Card> | null>(null)
  useEffect(() => { loadCards().then(setCards).catch(() => setCards(new Map())) }, [])
  return cards
}
