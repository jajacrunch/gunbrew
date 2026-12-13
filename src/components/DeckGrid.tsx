import { altTotal, showArt } from '../lib/artMix'
import { artUrl } from '../lib/deckEdit'
import { useState } from 'react'
import type { Card, DeckEntry, Zone } from '../lib/types'
import { groupEntries, type GroupBy, type SortBy } from '../lib/grouping'
import { CardImage, ColourPip } from './CardImage'

type View = 'grid' | 'list'
interface Props {
  entries: DeckEntry[]
  cards: Map<string, Card>
  missing?: Record<string, number>
  onChange?: (e: DeckEntry, delta: number) => void
  onMove?: (cardId: string, from: Zone, to: Zone) => void
  onCardTap?: (cardId: string) => void
}

// remembered view settings
function usePref<T extends string>(key: string, fallback: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => { try { return (localStorage.getItem(key) as T) ?? fallback } catch { return fallback } })
  return [v, (n: T) => { setV(n); try { localStorage.setItem(key, n) } catch { /* ignore */ } }]
}

function Steps({ e, onChange }: { e: DeckEntry; onChange: (e: DeckEntry, d: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <button className="btn-ghost h-8 w-8 p-0" onClick={() => onChange(e, -1)} aria-label={`Remove one ${e.cardId}`}>−</button>
      <button className="btn-ghost h-8 w-8 p-0" onClick={() => onChange(e, 1)} aria-label={`Add one ${e.cardId}`}>+</button>
    </div>
  )
}

function Cards({ list, view, cards, missing, onChange, onCardTap, extra }: {
  list: DeckEntry[]; view: View; cards: Map<string, Card>; missing?: Record<string, number>
  onChange?: Props['onChange']; onCardTap?: Props['onCardTap']; extra?: (e: DeckEntry) => React.ReactNode
}) {
  if (view === 'grid') return (
    <ul className="grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-6 lg:grid-cols-8">
      {list.map(e => (
        <li key={e.cardId + e.zone}>
          <button className="relative block w-full" onClick={() => onCardTap?.(e.cardId)} aria-label={`Details for ${cards.get(e.cardId)?.name ?? e.cardId}`}>
            <CardImage cardId={e.cardId} card={cards.get(e.cardId)} src={artUrl(cards.get(e.cardId), showArt(e))} qty={e.qty} />
            {altTotal(e) > 0 && altTotal(e) < e.qty && <span className="absolute left-1 top-1 rounded bg-black/75 px-1 text-[10px] font-semibold text-fin">{altTotal(e)} alt</span>}
          </button>
          {missing?.[e.cardId] ? <p className="mt-0.5 text-center text-[11px] text-bad">need {missing[e.cardId]}</p> : null}
          {onChange && <div className="mt-1 flex justify-center"><Steps e={e} onChange={onChange} /></div>}
          {extra?.(e)}
        </li>
      ))}
    </ul>
  )
  return (
    <ul className="divide-y divide-line border-y border-line">
      {list.map(e => {
        const c = cards.get(e.cardId)
        return (
          <li key={e.cardId + e.zone} className="flex items-center gap-3 py-1.5">
            <span className="w-5 text-center font-display text-sm text-muted">{c?.cost ?? '–'}</span>
            <ColourPip colour={c?.colour ?? null} />
            <button className="min-w-0 flex-1 text-left" onClick={() => onCardTap?.(e.cardId)}>
              <span className="block truncate text-sm">{c?.name ?? e.cardId}</span>
              <span className="block text-[11px] text-muted">{e.cardId}{c?.level != null ? `, Lv ${c.level}` : ''}{missing?.[e.cardId] ? <b className="font-medium text-bad">, need {missing[e.cardId]}</b> : null}</span>
            </button>
            <span className="w-7 text-right font-display text-lg font-bold tabular-nums text-fin">{e.qty}</span>
            {onChange && <Steps e={e} onChange={onChange} />}
            {extra?.(e)}
          </li>
        )
      })}
    </ul>
  )
}

export function DeckGrid({ entries, cards, missing, onChange, onMove, onCardTap }: Props) {
  const [view, setView] = usePref<View>('gcg:deckView', 'grid')
  const [sort, setSort] = usePref<SortBy>('gcg:deckSort', 'cost')
  const [group, setGroup] = usePref<GroupBy>('gcg:deckGroup', 'type')
  const main = entries.filter(e => e.zone === 'main')
  const res = entries.filter(e => e.zone === 'resource')
  const consider = entries.filter(e => e.zone === 'consider')
  const total = (l: DeckEntry[]) => l.reduce((n, e) => n + e.qty, 0)
  const shared = { view, cards, missing, onChange, onCardTap }

  return (
    <div className="flex flex-col gap-6">
      <div className="-mb-2 flex flex-wrap items-center gap-2 text-xs" aria-label="Deck view options">
        <div className="flex gap-1" role="group" aria-label="Deck view">
          {(['grid', 'list'] as View[]).map(v => (
            <button key={v} onClick={() => setView(v)} aria-pressed={view === v}
              className={`rounded-md px-2.5 py-1 ${view === v ? 'bg-raised text-ink' : 'text-muted hover:text-ink'}`}>{v === 'grid' ? 'Cards' : 'List'}</button>
          ))}
        </div>
        <select value={sort} onChange={e => setSort(e.target.value as SortBy)} aria-label="Sort by" className="ml-auto py-1 text-xs">
          <option value="cost">Sort: cost</option><option value="level">Sort: level</option><option value="name">Sort: name</option>
        </select>
        <select value={group} onChange={e => setGroup(e.target.value as GroupBy)} aria-label="Group by" className="py-1 text-xs">
          <option value="type">Group: type</option><option value="none">No groups</option>
        </select>
      </div>

      {main.length > 0 && (
        <section>
          <h2 className="mb-2 flex items-baseline gap-2 text-sm text-muted">Main deck<span className="font-display tabular-nums text-ink">{total(main)}</span></h2>
          <div className="flex flex-col gap-4">
            {groupEntries(main, cards, group, sort).map(g => (
              <div key={g.key}>
                {group !== 'none' && <h3 className="mb-1.5 text-xs text-muted">{g.label} <span className="font-display tabular-nums text-ink">{g.count}</span></h3>}
                <Cards list={g.entries} {...shared} />
              </div>
            ))}
          </div>
        </section>
      )}
      {res.length > 0 && (
        <section>
          <h2 className="mb-2 flex items-baseline gap-2 text-sm text-muted">Resource deck<span className="font-display tabular-nums text-ink">{total(res)}</span></h2>
          <Cards list={res} {...shared} />
        </section>
      )}
      {(consider.length > 0 || onMove) && (
        <section className="rounded-xl border border-dashed border-line p-3" aria-label="Considering">
          <h2 className="mb-1 flex items-baseline gap-2 text-sm text-muted">Considering<span className="font-display tabular-nums text-ink">{total(consider)}</span></h2>
          {consider.length === 0
            ? <p className="text-xs text-muted">Cards you're thinking about. They don't count towards the 50. Open a card and choose "Move to Considering".</p>
            : <Cards list={consider} {...shared} extra={onMove ? e => (
                <button className="btn-ghost mt-1 w-full px-1 py-1 text-[11px]" onClick={() => onMove(e.cardId, 'consider', 'main')} aria-label={`Move ${e.cardId} into the deck`}>Into deck</button>
              ) : undefined} />}
        </section>
      )}
    </div>
  )
}
