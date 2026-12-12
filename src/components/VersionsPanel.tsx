import { useState } from 'react'
import type { Card, DeckEntry, DeckVersionData } from '../lib/types'
import { diffEntries, newVersion } from '../lib/versions'

interface Props {
  entries: DeckEntry[]
  versions: DeckVersionData[]
  cards: Map<string, Card>
  onSaveVersions: (v: DeckVersionData[]) => void
  onRestore: (entries: DeckEntry[], label: string) => void
}

function Diff({ from, to, cards }: { from: DeckEntry[]; to: DeckEntry[]; cards: Map<string, Card> }) {
  const rows = diffEntries(from, to)
  if (!rows.length) return <p className="text-xs text-muted">No changes.</p>
  return (
    <ul className="flex flex-col gap-0.5 text-sm">
      {rows.map(r => {
        const d = r.to - r.from
        return (
          <li key={r.zone + r.cardId} className="flex gap-2">
            <span className={`w-8 text-right font-display font-bold tabular-nums ${d > 0 ? 'text-ok' : 'text-bad'}`}>{d > 0 ? `+${d}` : d}</span>
            <span className="truncate">{cards.get(r.cardId)?.name ?? r.cardId}</span>
            <span className="text-xs text-muted">{r.cardId}{r.zone === 'resource' ? ', resource' : ''}</span>
          </li>
        )
      })}
    </ul>
  )
}

export function VersionsPanel({ entries, versions, cards, onSaveVersions, onRestore }: Props) {
  const [note, setNote] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const latest = versions[versions.length - 1]
  const changed = latest ? diffEntries(latest.entries, entries).length : entries.length

  const save = () => { onSaveVersions([...versions, newVersion(versions, entries, undefined, note)]); setNote('') }

  return (
    <section className="flex flex-col gap-3" aria-label="Versions">
      <p className="text-sm text-muted">Save a version before you change the deck. Matches you log record the newest version, so you can see whether a change helped.</p>
      <div className="flex gap-2">
        <input value={note} onChange={e => setNote(e.target.value)} placeholder="Note (optional), e.g. after NTC" maxLength={40} className="min-w-0 flex-1" aria-label="Version note" />
        <button className="btn-primary" onClick={save} disabled={!entries.length || (!!latest && changed === 0)}>Save v{versions.length + 1}</button>
      </div>
      {latest && (
        <div className="border-t border-line pt-3">
          <p className="mb-1.5 text-xs text-muted">Changes since {latest.label}</p>
          <Diff from={latest.entries} to={entries} cards={cards} />
        </div>
      )}
      {versions.length > 0 && (
        <ul className="flex flex-col border-t border-line">
          {[...versions].reverse().map((v, i, arr) => {
            const prev = arr[i + 1]
            return (
              <li key={v.id} className="border-b border-line py-2">
                <button className="flex w-full items-baseline justify-between gap-2 text-left" onClick={() => setOpen(open === v.id ? null : v.id)} aria-expanded={open === v.id}>
                  <span className="font-semibold">{v.label}</span>
                  <span className="text-xs text-muted">{new Date(v.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                </button>
                {open === v.id && (
                  <div className="mt-2 flex flex-col gap-2">
                    {prev ? <><p className="text-xs text-muted">Compared with {prev.label}</p><Diff from={prev.entries} to={v.entries} cards={cards} /></> : <p className="text-xs text-muted">First saved version.</p>}
                    <button className="btn-ghost self-start" onClick={() => { if (confirm(`Change the deck back to ${v.label}? The current list is replaced.`)) onRestore(v.entries, v.label) }}>Go back to {v.label}</button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
