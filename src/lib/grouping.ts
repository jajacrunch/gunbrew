import type { Card, DeckEntry } from './types'

export type SortBy = 'cost' | 'level' | 'name'
export type GroupBy = 'type' | 'none'
export interface Group { key: string; label: string; count: number; entries: DeckEntry[] }

const TYPE_ORDER = ['unit', 'pilot', 'command', 'base', 'resource', 'token', 'ex']
const TYPE_LABEL: Record<string, string> = { unit: 'Units', pilot: 'Pilots', command: 'Commands', base: 'Bases', resource: 'Resources', token: 'Tokens', ex: 'EX' }

export function sortBy(entries: DeckEntry[], cards: Map<string, Card>, by: SortBy): DeckEntry[] {
  const c = (e: DeckEntry) => cards.get(e.cardId)
  return [...entries].sort((a, b) => {
    const ca = c(a), cb = c(b)
    if (by === 'name') return (ca?.name ?? a.cardId).localeCompare(cb?.name ?? b.cardId) || a.cardId.localeCompare(b.cardId)
    const ka = by === 'cost' ? ca?.cost : ca?.level, kb = by === 'cost' ? cb?.cost : cb?.level
    return (ka ?? 99) - (kb ?? 99) || (ca?.name ?? '').localeCompare(cb?.name ?? '') || a.cardId.localeCompare(b.cardId)
  })
}

export function groupEntries(entries: DeckEntry[], cards: Map<string, Card>, group: GroupBy, sort: SortBy): Group[] {
  const sorted = sortBy(entries, cards, sort)
  const total = (l: DeckEntry[]) => l.reduce((n, e) => n + e.qty, 0)
  if (group === 'none') return sorted.length ? [{ key: 'all', label: 'All cards', count: total(sorted), entries: sorted }] : []
  const map = new Map<string, DeckEntry[]>()
  for (const e of sorted) { const t = cards.get(e.cardId)?.type ?? 'ex'; map.set(t, [...(map.get(t) ?? []), e]) }
  return [...map].sort((a, b) => TYPE_ORDER.indexOf(a[0]) - TYPE_ORDER.indexOf(b[0]))
    .map(([t, list]) => ({ key: t, label: TYPE_LABEL[t] ?? t, count: total(list), entries: list }))
}
