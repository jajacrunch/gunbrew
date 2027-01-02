import { useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import { ColourPip } from './CardImage'
import { SetPicker, useSetSelection } from './SetPicker'
import { ALT_RARITIES, filterCards, traitsOf, type CardFilter } from '../lib/deckEdit'
import { CARD_TYPES, COLOURS, type Card } from '../lib/types'

// search every card with the deck builder's filters; tile draws each result
export function CardBrowser({ cards, tile, hint, placeholder }: { cards: Map<string, Card>; tile: (card: Card, rarity?: string) => ReactNode; hint?: string; placeholder?: string }) {
  const [f, setF] = useState<CardFilter>({ text: '', colours: [], type: '', cost: '' })
  const [limit, setLimit] = useState(48)
  const [sets, setSets] = useSetSelection()
  const [more, setMore] = useState(false)
  const all = useMemo(() => [...cards.values()], [cards])
  const traits = useMemo(() => {
    const m = new Map<string, number>()
    for (const c of all) for (const t of traitsOf(c)) m.set(t, (m.get(t) ?? 0) + 1)
    return [...m].sort((a, b) => a[0].localeCompare(b[0]))
  }, [all])
  const extra = [f.rarity, f.level, f.trait].filter(Boolean).length
  const query = useDeferredValue(f)
  const results = useMemo(() => filterCards(all, { ...query, sets }), [all, query, sets])
  const toggle = (c: string) => setF(p => ({ ...p, colours: p.colours.includes(c) ? p.colours.filter(x => x !== c) : [...p.colours, c] }))

  return (
    <div className="flex flex-col gap-3">
      <input type="search" placeholder={placeholder ?? 'Name, number, trait or series (e.g. CB, Zeon, GD05-017)'} value={f.text} onChange={e => { setF({ ...f, text: e.target.value }); setLimit(48) }} aria-label="Search cards" />
      <div className="flex flex-wrap items-center gap-1.5">
        {COLOURS.map(c => (
          <button key={c} className="chip capitalize" aria-pressed={f.colours.includes(c)} onClick={() => toggle(c)}><ColourPip colour={c} />{c}</button>
        ))}
        <select value={f.type} onChange={e => setF({ ...f, type: e.target.value })} aria-label="Card type" className="py-1 text-sm">
          <option value="">All types</option>
          {CARD_TYPES.map(t => <option key={t} value={t} className="capitalize">{t[0].toUpperCase() + t.slice(1)}</option>)}
        </select>
        <select value={f.cost} onChange={e => setF({ ...f, cost: e.target.value })} aria-label="Cost" className="py-1 text-sm">
          <option value="">Any cost</option>
          {['0', '1', '2', '3', '4', '5', '6', '7'].map(c => <option key={c} value={c}>Cost {c === '7' ? '7+' : c}</option>)}
        </select>
        <button className="chip" aria-pressed={more || extra > 0} aria-expanded={more} onClick={() => setMore(m => !m)}>More filters{extra ? ` (${extra})` : ''}</button>
        {more && (
          <div className="grid w-full grid-cols-3 gap-1.5">
            <select value={f.rarity ?? ''} onChange={e => setF({ ...f, rarity: e.target.value })} aria-label="Rarity" className="py-1 text-sm">
              <option value="">Any rarity</option>{['C', 'U', 'R', 'LR', 'P'].map(r => <option key={r} value={r}>{r}</option>)}
              <optgroup label="Alt art"><option value="AA">Any alt art</option>{ALT_RARITIES.map(r => <option key={r} value={r}>{r}</option>)}</optgroup>
            </select>
            <select value={f.level ?? ''} onChange={e => setF({ ...f, level: e.target.value })} aria-label="Level" className="py-1 text-sm">
              <option value="">Any level</option>{['1', '2', '3', '4', '5', '6', '7', '8'].map(l => <option key={l} value={l}>Lv {l === '8' ? '8+' : l}</option>)}
            </select>
            <select value={f.trait ?? ''} onChange={e => setF({ ...f, trait: e.target.value })} aria-label="Trait" className="py-1 text-sm">
              <option value="">Any trait</option>{traits.map(([t, n]) => <option key={t} value={t}>{t} ({n})</option>)}
            </select>
            {extra > 0 && <button className="col-span-3 justify-self-start text-xs text-muted hover:text-ink" onClick={() => setF({ ...f, rarity: '', level: '', trait: '' })}>Clear these filters</button>}
          </div>
        )}
        <SetPicker selected={sets} onChange={s => { setSets(s); setLimit(48) }} />
      </div>
      <p className="text-xs text-muted">{results.length ? `${results.length} cards.${hint ? ` ${hint}` : ''}` : 'No cards match. Try fewer filters or another word.'}</p>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
        {results.slice(0, limit).map(c => tile(c, f.rarity))}
      </ul>
      {results.length > limit && <button className="btn-ghost self-center" onClick={() => setLimit(l => l + 48)}>Show more</button>}
    </div>
  )
}
