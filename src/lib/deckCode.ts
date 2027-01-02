import type { DeckEntry, Zone } from './types'

// Short URL-safe deck code for QR codes: 1~name~GD01-001.4_GD01-002.3.p1~R-001.10
// (card.qty, plus the alt art suffix when one is picked)
const enc = (s: string) => encodeURIComponent(s).replace(/~/g, '%7E')

export function encodeDeck(name: string, entries: DeckEntry[]): string {
  const part = (z: Zone) => entries.filter(e => e.zone === z && e.qty > 0).map(e => {
    const art = e.art?.startsWith(`${e.cardId}_`) ? `.${e.art.slice(e.cardId.length + 1)}` : ''
    return `${e.cardId}.${e.qty}${art}`
  }).join('_')
  return `1~${enc(name)}~${part('main')}~${part('resource')}`
}

// takes a bare code or a whole /import#code link
export function decodeDeck(input: string): { name: string; entries: DeckEntry[] } | null {
  const code = input.trim().replace(/^\S*\/import#/, '')
  const [version, name, main, resource, ...rest] = code.split('~')
  if (version !== '1' || resource === undefined || rest.length) return null
  const entries: DeckEntry[] = []
  for (const [zone, list] of [['main', main], ['resource', resource]] as const) {
    for (const item of list.split('_').filter(Boolean)) {
      const m = item.match(/^([A-Z]{1,4}\d{0,2}-\d{3})\.(\d{1,2})(?:\.([A-Za-z0-9]{1,6}))?$/)
      if (!m || !Number(m[2])) return null
      entries.push({ cardId: m[1], qty: Number(m[2]), zone, ...(m[3] ? { art: `${m[1]}_${m[3]}` } : {}) })
    }
  }
  if (!entries.length) return null
  try { return { name: decodeURIComponent(name).slice(0, 80), entries } } catch { return null }
}

export const importLink = (origin: string, name: string, entries: DeckEntry[]) => `${origin}/import#${encodeDeck(name, entries)}`
