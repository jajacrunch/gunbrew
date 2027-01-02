import type { Card, DeckEntry } from './types'
import { deckToText, parseDeckText } from './extras'
import { sortEntries } from './deckEdit'
import { decodeDeck } from './deckCode'

export interface ExportFormat { id: string; label: string; hint: string; ext: 'txt' | 'csv' | 'json'; importable: boolean }

export const EXPORT_FORMATS: ExportFormat[] = [
  { id: 'exburst', label: 'ExBurst', hint: 'Paste into ExBurst or Mobile Suit Arena (Enter decklist).', ext: 'txt', importable: true },
  { id: 'limitless', label: 'Limitless', hint: 'Limitless TCG style: quantity, name, card number.', ext: 'txt', importable: true },
  { id: 'egman', label: 'Egman Events', hint: 'Egman style: quantity, card number, name.', ext: 'txt', importable: true },
  { id: 'deckplanet', label: 'DeckPlanet', hint: 'DeckPlanet style: quantity, name, [card number].', ext: 'txt', importable: true },
  { id: 'text', label: 'Full list', hint: 'Main and resource deck. Good for messages and backups.', ext: 'txt', importable: true },
  { id: 'csv', label: 'Spreadsheet (CSV)', hint: 'Opens in Excel or Google Sheets.', ext: 'csv', importable: true },
  { id: 'json', label: 'Gunbrew backup', hint: 'Import it back into Gunbrew on any account.', ext: 'json', importable: false },
]

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

export function exportDeck(formatId: string, deck: { name: string; entries: DeckEntry[] }, cards: Map<string, Card>): string {
  const sorted = [...deck.entries].sort((a, b) => a.cardId.localeCompare(b.cardId))
  const main = sorted.filter(e => e.zone === 'main')
  const name = (id: string) => cards.get(id)?.name ?? ''
  switch (formatId) {
    case 'exburst': return main.map(e => `${e.qty} x ${e.cardId}`).join('\n')
    case 'limitless': return main.map(e => `${e.qty} ${name(e.cardId)} ${e.cardId}`.replace(/\s+/g, ' ')).join('\n')
    case 'egman': return main.map(e => `${e.qty} ${e.cardId} ${name(e.cardId)}`.trim()).join('\n')
    case 'deckplanet': return main.map(e => `${e.qty} ${name(e.cardId)} [${e.cardId}]`.replace(/\s+/g, ' ')).join('\n')
    case 'csv': return ['quantity,card_number,name,deck', ...sortEntries(deck.entries.filter(e => e.zone !== 'consider'), cards).map(e => [e.qty, e.cardId, csvCell(name(e.cardId)), e.zone].join(','))].join('\n')
    case 'json': return JSON.stringify({ app: 'gunbrew', version: 1, name: deck.name, entries: deck.entries }, null, 2)
    default: return deckToText(sortEntries(deck.entries, cards))
  }
}

// accepts a Gunbrew backup (or one from before the rename) a QR deck link, or any text list
export function parseDeckInput(input: string): { name?: string; entries: DeckEntry[] } {
  const t = input.trim()
  const code = decodeDeck(t)
  if (code) return code
  if (t.startsWith('{')) {
    try {
      const j = JSON.parse(t) as { app?: string; name?: string; entries?: DeckEntry[] }
      if ((j.app === 'gunbrew' || j.app === 'hangar') && Array.isArray(j.entries))
        return { name: j.name, entries: j.entries.filter(e => typeof e.cardId === 'string' && e.qty > 0 && (e.zone === 'main' || e.zone === 'resource')) }
    } catch { /* fall through to text */ }
  }
  return { entries: parseDeckText(t) }
}

export const whatsappUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`
export const telegramUrl = (text: string, link?: string) =>
  link ? `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}` : `https://t.me/share/url?url=${encodeURIComponent(text)}`
