import { COPY_LIMIT, MAIN_SIZE, MAX_COLOURS, RESOURCE_SIZE } from './types'
import type { Card, Colour, DeckEntry, RuleIssue } from './types'

export function zoneCount(entries: DeckEntry[], zone: DeckEntry['zone']): number {
  return entries.reduce((n, e) => (e.zone === zone ? n + e.qty : n), 0)
}

export function deckColours(entries: DeckEntry[], cards: Map<string, Card>): Colour[] {
  const set = new Set<Colour>()
  for (const e of entries) {
    const c = cards.get(e.cardId)?.colour
    if (e.zone === 'main' && c) set.add(c)
  }
  return [...set]
}

export function validateDeck(entries: DeckEntry[], cards: Map<string, Card>): RuleIssue[] {
  const issues: RuleIssue[] = []
  const main = zoneCount(entries, 'main')
  const res = zoneCount(entries, 'resource')
  if (main !== MAIN_SIZE) issues.push({ code: 'MAIN_SIZE', message: `Main deck has ${main}/${MAIN_SIZE} cards` })
  // resource deck is optional, but can't go over 10
  if (res > RESOURCE_SIZE) issues.push({ code: 'RESOURCE_SIZE', message: `Resource deck has ${res} cards (max ${RESOURCE_SIZE})` })

  // copies counted across entries (alt arts share an id)
  const copies = new Map<string, number>()
  for (const e of entries) if (e.zone === 'main') copies.set(e.cardId, (copies.get(e.cardId) ?? 0) + e.qty)
  for (const [cardId, n] of copies)
    if (n > COPY_LIMIT) issues.push({ code: 'COPY_LIMIT', cardId, message: `${n}x ${cardId} (max ${COPY_LIMIT} copies)` })

  const colours = deckColours(entries, cards)
  if (colours.length > MAX_COLOURS)
    issues.push({ code: 'COLOUR_LIMIT', message: `${colours.length} colours (${colours.join(', ')}). Decks can use ${MAX_COLOURS}.` })
  return issues
}
