import { useEffect, useState } from 'react'
import type { CardSet } from '../lib/cardMap'

let cache: Promise<CardSet[]> | null = null
// a failed load isn't remembered, so the next open tries again
export const loadSets = () => (cache ??= fetch('/sets.json').then(r => r.json()).catch(() => { cache = null; return [] }))

const GROUPS: [CardSet['group'], string][] = [['booster', 'Boosters'], ['starter', 'Starter decks'], ['extra', 'Extra'], ['other', 'Other']]

// remembers the chosen sets between visits
export function useSetSelection(): [string[], (s: string[]) => void] {
  const [sel, setSel] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('gcg:sets') ?? '[]') } catch { return [] } })
  return [sel, (s: string[]) => { setSel(s); try { localStorage.setItem('gcg:sets', JSON.stringify(s)) } catch { /* ignore */ } }]
}

export function SetPicker({ selected, onChange }: { selected: string[]; onChange: (s: string[]) => void }) {
  const [sets, setSets] = useState<CardSet[]>([])
  const [open, setOpen] = useState(false)
  useEffect(() => { loadSets().then(setSets) }, [])
  const toggle = (code: string) => onChange(selected.includes(code) ? selected.filter(c => c !== code) : [...selected, code])
  const label = selected.length === 0 ? 'All sets' : selected.length <= 2 ? selected.join(', ') : `${selected.length} sets`

  return (
    <div className="w-full">
      <div className="flex items-center gap-2">
        <button className="chip" aria-pressed={selected.length > 0} aria-expanded={open} onClick={() => setOpen(o => !o)}>
          Sets: {label} <span aria-hidden>{open ? '▴' : '▾'}</span>
        </button>
        {selected.length > 0 && <button className="text-xs text-muted hover:text-ink" onClick={() => onChange([])}>Show all</button>}
      </div>
      {open && (
        <div className="mt-2 flex flex-col gap-3 border-y border-line py-3" role="group" aria-label="Choose sets">
          {GROUPS.map(([g, title]) => {
            const list = sets.filter(s => s.group === g)
            if (!list.length) return null
            const all = list.every(s => selected.includes(s.code))
            return (
              <div key={g}>
                <div className="mb-1.5 flex items-baseline justify-between">
                  <p className="text-xs text-muted">{title}</p>
                  <button className="text-xs text-muted hover:text-ink"
                    onClick={() => onChange(all ? selected.filter(c => !list.some(s => s.code === c)) : [...new Set([...selected, ...list.map(s => s.code)])])}>
                    {all ? 'Clear' : 'Select all'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {list.map(s => (
                    <button key={s.code} className="chip" aria-pressed={selected.includes(s.code)} onClick={() => toggle(s.code)} title={`${s.name}, ${s.count} cards`}>
                      <b className="font-display font-semibold">{s.code}</b>{s.name !== s.code && <span className="hidden sm:inline">{s.name}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
