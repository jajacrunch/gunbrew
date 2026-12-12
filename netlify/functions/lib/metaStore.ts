import type { ParsedEvent } from '../../../src/lib/bandai'

const BASE = 'https://d.bandai-tcg-plus.com'
const EVENT_PATH = /\/gcgja\/tournament\/sanctioned\/([A-Z0-9]+)\/([A-Z0-9]+)(?:\/single)?/g

export interface MetaDeckRow { rank: number; player: string; colours: string[]; entries: { cardId: string; qty: number; zone: 'main' }[] }
export interface MetaDb {
  findEventByUrl(url: string): Promise<string | null>
  insertEvent(ev: ParsedEvent): Promise<string>
  insertDecks(eventId: string, decks: MetaDeckRow[]): Promise<void>
}

export function isBandaiEventUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && u.hostname === 'd.bandai-tcg-plus.com' && /^\/gcgja\/tournament\/sanctioned\/[A-Z0-9]+\/[A-Z0-9]+\/single$/.test(u.pathname)
  } catch { return false }
}

export function findEventUrls(html: string): string[] {
  const out = new Set<string>()
  for (const m of html.matchAll(EVENT_PATH)) out.add(`${BASE}/gcgja/tournament/sanctioned/${m[1]}/${m[2]}/single`)
  return [...out]
}

export async function upsertEvent(db: MetaDb, ev: ParsedEvent, colours: Map<string, string | null>): Promise<'inserted' | 'skipped' | 'empty'> {
  if (ev.decks.length === 0) return 'empty'
  if (await db.findEventByUrl(ev.sourceUrl)) return 'skipped'
  const id = await db.insertEvent(ev)
  await db.insertDecks(id, ev.decks.map(d => ({
    rank: d.placing,
    player: d.player,
    colours: [...new Set(d.cards.map(c => colours.get(c.cardId)).filter((c): c is string => !!c))],
    entries: d.cards.map(c => ({ cardId: c.cardId, qty: c.qty, zone: 'main' as const })),
  })))
  return 'inserted'
}
