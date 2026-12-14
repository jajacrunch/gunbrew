import type { PriceEntry } from './prices'

// Jadrien's shop notes from 14 Dec 2026, matched to real card versions. One-time import from the empty Prices page.
const on = '2026-12-14'
const p = (cardId: string, art: string | null, shop: string, priceYen: number): Omit<PriceEntry, 'id'> => ({ cardId, art, shop, priceYen, seenOn: on, note: '' })

export const NOTE_PRICES: Omit<PriceEntry, 'id'>[] = [
  p('GD06-097', null, 'Kirin', 290),
  p('GD05-025', 'GD05-025_p1', 'Kirin', 80),
  p('ST02-016', null, 'Kirin', 280),
  p('GD04-033', null, 'Kirin', 2280),
  p('GD03-063', 'GD03-063_p2', 'Kirin', 280),
  p('GD05-017', 'GD05-017_p1', 'Kirin', 2780),
  p('GD05-029', 'GD05-029_p1', 'Kirin', 80),
  p('GD03-049', 'GD03-049_p1', 'Opp Kirin', 2000),
  p('GD05-020', 'GD05-020_p1', 'Opp Kirin', 900),
  p('GD05-017', 'GD05-017_p1', 'Opp Kirin', 3000),
  p('GD03-063', 'GD03-063_p2', 'Opp Kirin', 280),
  p('GD06-097', null, 'Opp Kirin', 190),
]

// notes that match more than one card or version: picked by eye with the card pictures
export const NOTE_LEFTOVERS: { note: string; shop: string; priceYen: number; search: string }[] = [
  { note: 'Kapool', shop: 'Kirin', priceYen: 90, search: 'kapool' },
  { note: 'Setsuna EX resource', shop: 'Kirin', priceYen: 2970, search: 'ex resource 00' },
  { note: 'Setsuna EX resource', shop: 'Opp Kirin', priceYen: 5000, search: 'ex resource 00' },
  { note: 'Miku EX resource', shop: 'Kirin', priceYen: 1470, search: 'ex resource' },
  { note: 'Miku resource', shop: 'Opp Kirin', priceYen: 2290, search: 'resource' },
  { note: 'Show of Resolve AA', shop: 'Kirin', priceYen: 2980, search: 'show of resolve' },
  { note: 'Exia breach AA', shop: 'Kirin', priceYen: 880, search: 'exia' },
  { note: 'Haman Karn AA (anime)', shop: 'Opp Kirin', priceYen: 990, search: 'haman karn' },
  { note: 'Setsuna AA pilot', shop: 'Opp Kirin', priceYen: 4000, search: 'setsuna' },
  { note: 'Setsuna resource AA', shop: 'Opp Kirin', priceYen: 300, search: 'resource 00' },
]
