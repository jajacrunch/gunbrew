import { useEffect, useRef, useState } from 'react'
import { store } from '../data'
import { markDeckOwned } from '../lib/ownDeck'
import type { Deck, DeckEntry, DeckStatus, DeckVersionData, Visibility } from '../lib/types'

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'
interface Draft { name: string; visibility: Visibility; entries: DeckEntry[]; status?: DeckStatus; notes?: string; versions?: DeckVersionData[] }

const LAST = 'gcg:lastDeck'
export const getLastDeck = () => { try { return localStorage.getItem(LAST) } catch { return null } }
export const setLastDeck = (id: string | null) => { try { if (id) localStorage.setItem(LAST, id); else localStorage.removeItem(LAST) } catch { /* ignore */ } }

// Saves the deck shortly after each change, and right away when you leave the page.
export function useAutosave(initialId: string | undefined, onCreated: (d: Deck) => void, onOwned?: () => void) {
  const [status, setStatus] = useState<SaveStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const id = useRef(initialId)
  const rev = useRef(0)
  const savedRev = useRef(0)
  const draft = useRef<Draft | null>(null)
  const inflight = useRef<Promise<void> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flush = async (): Promise<void> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    if (inflight.current) await inflight.current
    if (!draft.current || rev.current === savedRev.current) return
    const target = rev.current
    const d = draft.current
    setStatus('saving')
    inflight.current = (async () => {
      try {
        const deck = await store.saveDeck({ id: id.current, name: d.name.trim() || 'Untitled deck', visibility: d.visibility, entries: d.entries, status: d.status, notes: d.notes, versions: d.versions })
        if (!id.current) { id.current = deck.id; onCreated(deck) }
        // My decks are decks you have, so their cards count as owned
        if (deck.status === 'built' && (await markDeckOwned(d.entries).catch(() => 0)) > 0) onOwned?.()
        setLastDeck(deck.id)
        savedRev.current = target
        setError(null)
        setStatus(rev.current === target ? 'saved' : 'saving')
      } catch (e) { setStatus('error'); setError((e as Error).message) }
    })()
    await inflight.current
    inflight.current = null
    if (rev.current !== savedRev.current && status !== 'error') schedule()
  }

  const schedule = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void flush() }, 500)
  }

  const change = (d: Draft) => { draft.current = d; rev.current++; setStatus('saving'); schedule() }

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void flush() }
    document.addEventListener('visibilitychange', onHide)
    return () => { document.removeEventListener('visibilitychange', onHide); void flush() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { status, error, change, flush, deckId: () => id.current }
}
