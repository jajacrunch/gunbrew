import type { DeckEntry, Zone } from './types'
import { changeQty } from './deckEdit'

export type { DeckVersionData as DeckVersion } from './types'
import type { DeckVersionData as DeckVersion } from './types'
export interface DiffRow { cardId: string; zone: Zone; from: number; to: number }

const key = (e: { cardId: string; zone: string }) => `${e.zone}|${e.cardId}`

// what changed between two lists (main + resource only)
export function diffEntries(before: DeckEntry[], after: DeckEntry[]): DiffRow[] {
  const count = (list: DeckEntry[]) => {
    const m = new Map<string, number>()
    for (const e of list) if (e.zone !== 'consider') m.set(key(e), (m.get(key(e)) ?? 0) + e.qty)
    return m
  }
  const a = count(before), b = count(after)
  const rows: DiffRow[] = []
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const from = a.get(k) ?? 0, to = b.get(k) ?? 0
    if (from !== to) { const [zone, cardId] = k.split('|'); rows.push({ cardId, zone: zone as Zone, from, to }) }
  }
  return rows.sort((x, y) => x.zone.localeCompare(y.zone) || x.cardId.localeCompare(y.cardId))
}

export function newVersion(existing: DeckVersion[], entries: DeckEntry[], at = new Date().toISOString(), note = ''): DeckVersion {
  const n = existing.length + 1
  return { id: `${n}-${at}`, label: `v${n}${note.trim() ? ` ${note.trim()}` : ''}`, at, entries: entries.map(e => ({ ...e })) }
}

// moves every copy of a card from one zone to another
export function moveZone(entries: DeckEntry[], cardId: string, from: Zone, to: Zone): DeckEntry[] {
  const qty = entries.find(e => e.cardId === cardId && e.zone === from)?.qty ?? 0
  if (!qty) return entries
  return changeQty(changeQty(entries, cardId, from, -qty), cardId, to, qty)
}
