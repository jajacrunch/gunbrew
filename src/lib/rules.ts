import { COPY_LIMIT, MAIN_SIZE, MAX_COLOURS, RESOURCE_SIZE } from './types'
import type { Card, Colour, DeckEntry, RuleIssue } from './types'
import { BANNED, BANNED_PAIRS, RESTRICTED, isVanillaLv2 } from './banlist'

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
  const name = (id: string) => cards.get(id)?.name ?? id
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

  // wrong card types in a zone
  const seen = new Set<string>()
  for (const e of entries) {
    const t = cards.get(e.cardId)?.type
    if (!t || e.zone === 'consider' || seen.has(e.zone + e.cardId)) continue
    seen.add(e.zone + e.cardId)
    if (e.zone === 'main' && (t === 'resource' || t === 'token' || t === 'ex'))
      issues.push({ code: 'WRONG_ZONE', cardId: e.cardId, message: `${name(e.cardId)} can't go in the main deck` })
    if (e.zone === 'resource' && t !== 'resource')
      issues.push({ code: 'WRONG_ZONE', cardId: e.cardId, message: `${name(e.cardId)} isn't a Resource card` })
  }

  // banned and restricted list
  for (const [cardId, n] of copies) {
    if (BANNED.has(cardId)) issues.push({ code: 'BANNED', cardId, message: `${name(cardId)} is banned` })
    const max = RESTRICTED[cardId]
    if (max !== undefined && n > max) issues.push({ code: 'RESTRICTED', cardId, message: `${name(cardId)} is limited to ${max} copies` })
  }
  for (const [a, b] of BANNED_PAIRS)
    if (copies.has(a) && copies.has(b)) issues.push({ code: 'BANNED_PAIR', cardId: b, message: `${name(a)} and ${name(b)} can't be in the same deck` })
  const vanilla = [...copies.keys()].filter(id => { const c = cards.get(id); return c ? isVanillaLv2(c) : false })
  if (vanilla.length > 1)
    issues.push({ code: 'BANNED_PAIR', cardId: vanilla[1], message: `Only one vanilla Lv.2 unit allowed: ${vanilla.map(name).join(', ')}` })

  const colours = deckColours(entries, cards)
  if (colours.length > MAX_COLOURS)
    issues.push({ code: 'COLOUR_LIMIT', message: `${colours.length} colours (${colours.join(', ')}). Decks can use ${MAX_COLOURS}.` })
  return issues
}
