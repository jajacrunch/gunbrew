import type { DeckEntry } from '../lib/types'

const parse = (s: string, zone: DeckEntry['zone']): DeckEntry[] =>
  s.trim().split(/\s+/).map(t => { const [q, id] = t.split('x'); return { cardId: id, qty: Number(q), zone } })

// Jadrien's list as of 2026-12-04
export const SEED_DECK_NAME = 'Nu Gundam (Blue-Green)'
export const SEED_ENTRIES: DeckEntry[] = [
  ...parse(`4xGD01-008 4xGD05-027 4xST03-008 4xGD01-030 2xGD05-028 4xGD05-029 4xGD05-085 2xGD06-025
    3xGD05-019 4xGD05-017 2xGD05-020 4xST01-001 4xST01-010 2xST13-011 1xGD01-100 2xGD05-125`, 'main'),
  ...parse(`1xRP-083 1xRP-084 1xRP-085 1xRP-087 1xRP-088 1xRP-089 1xRP-090 1xRP-091 2xRP-022`, 'resource'),
]

export const SEED_COLLECTION: Record<string, { owned: number; ordered: number }> = {
  'GD01-008': { owned: 4, ordered: 0 }, 'GD01-030': { owned: 4, ordered: 0 }, 'GD05-028': { owned: 2, ordered: 0 },
  'GD05-029': { owned: 4, ordered: 0 }, 'GD06-025': { owned: 2, ordered: 0 }, 'ST01-001': { owned: 4, ordered: 0 },
  'ST01-010': { owned: 4, ordered: 0 }, 'ST13-011': { owned: 2, ordered: 0 }, 'GD01-100': { owned: 1, ordered: 0 },
  'GD05-125': { owned: 2, ordered: 0 }, 'GD05-017': { owned: 1, ordered: 3 }, 'GD05-027': { owned: 2, ordered: 0 },
  'GD05-020': { owned: 1, ordered: 0 },
}
