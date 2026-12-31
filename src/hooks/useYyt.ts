import { useCallback, useEffect, useState } from 'react'
import { store, type YytRow } from '../data'
import { cheapest } from '../lib/yuyutei'

export interface YytData { byCard: Map<string, YytRow>; cheapest: Map<string, number>; updated: string | null }

let cache: Promise<YytData> | null = null
function load(): Promise<YytData> {
  cache ??= Promise.resolve().then(() => store.listYyt()).then(rows => {
    const byCard = new Map(rows.map(r => [r.cardId, r]))
    const low = new Map<string, number>()
    for (const r of rows) { const p = cheapest(r.listings); if (p != null) low.set(r.cardId, p) }
    const updated = rows.reduce<string | null>((m, r) => (!m || r.fetchedAt > m ? r.fetchedAt : m), null)
    return { byCard, cheapest: low, updated }
  })
  cache.catch(() => { cache = null })
  return cache
}
export const forgetYyt = () => { cache = null }

// YUYU-TEI prices, loaded once and shared by every screen
export function useYyt() {
  const [data, setData] = useState<YytData | null>(null)
  const reload = useCallback(() => { forgetYyt(); load().then(setData).catch(() => setData(null)) }, [])
  useEffect(() => { load().then(setData).catch(() => setData(null)) }, [])
  return { data, reload }
}
