import { createClient } from '@supabase/supabase-js'
import type { MetaDb } from './metaStore'
import cards from '../../../public/cards.json'
import { SUPABASE_URL } from '../../../src/config'

export const cardColours = new Map((cards as { id: string; colour: string | null }[]).map(c => [c.id, c.colour]))

export function serviceDb(): MetaDb {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set')
  const sb = createClient(url, key, { auth: { persistSession: false } })
  return {
    async findEventByUrl(u) {
      const { data, error } = await sb.from('meta_events').select('id').eq('source_url', u).maybeSingle()
      if (error) throw error
      return data?.id ?? null
    },
    async insertEvent(ev) {
      const { data, error } = await sb.from('meta_events')
        .insert({ source_url: ev.sourceUrl, name: ev.name, store: ev.store, event_date: ev.date }).select('id').single()
      if (error) throw error
      return data.id
    },
    async insertDecks(eventId, decks) {
      const { error } = await sb.from('meta_decks').insert(decks.map(d => ({ event_id: eventId, ...d })))
      if (error) throw error
    },
  }
}

export async function fetchHtml(url: string): Promise<string> {
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (deck manager; personal use)', 'accept-language': 'ja' } })
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`)
  return res.text()
}
