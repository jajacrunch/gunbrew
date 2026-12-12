import { useState } from 'react'
import type { DeckEntry } from '../lib/types'
import { parseDeckInput } from '../lib/exportFormats'
import { mergeEntries } from '../lib/deckEdit'
import { markDeckOwned } from '../lib/ownDeck'

// paste a list from ExBurst, Limitless, Egman, DeckPlanet or a Gunbrew backup into the open deck
export function ImportBox({ entries, onApply, onCollectionChange, askOwned = true }: { entries: DeckEntry[]; onApply: (next: DeckEntry[], msg: string) => void; onCollectionChange?: () => void; askOwned?: boolean }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [own, setOwn] = useState(false)
  const parsed = parseDeckInput(text).entries
  const count = parsed.reduce((n, e) => n + e.qty, 0)
  const apply = async (replace: boolean) => {
    onApply(replace ? parsed : mergeEntries(entries, parsed), replace ? `Deck replaced with ${count} imported cards` : `Added ${count} cards`)
    if (own) { await markDeckOwned(parsed).catch(() => {}); onCollectionChange?.() }
    setText(''); setOpen(false)
  }
  if (!open) return <button className="btn-ghost self-start" onClick={() => setOpen(true)}>Import a list</button>
  return (
    <section className="flex flex-col gap-2 border-y border-line py-3" aria-label="Import a list">
      <textarea rows={6} value={text} onChange={e => setText(e.target.value)} aria-label="Deck list to import" autoFocus
        placeholder={'Paste from ExBurst, Limitless, Egman, DeckPlanet or a Gunbrew backup\n4 x GD05-017\n3 GD05-019'} className="font-mono text-sm" />
      {askOwned && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={own} onChange={e => setOwn(e.target.checked)} className="h-5 w-5 accent-[var(--color-fin)]" /> I own these cards (add them to my collection)</label>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm text-muted">{count} cards found</span>
        <button className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
        {entries.length > 0 && <button className="btn-ghost" disabled={!count} onClick={() => apply(false)}>Add to deck</button>}
        <button className="btn-primary" disabled={!count} onClick={() => apply(true)}>{entries.length ? 'Replace deck' : 'Import'}</button>
      </div>
    </section>
  )
}
