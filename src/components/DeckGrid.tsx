import { useState } from 'react'
import type { Card, DeckEntry } from '../lib/types'
import { sortEntries } from '../lib/deckEdit'
import { CardImage, ColourPip } from './CardImage'

type View = 'grid' | 'list'
interface Props {
  entries: DeckEntry[]
  cards: Map<string, Card>
  missing?: Record<string, number>
  onChange?: (e: DeckEntry, delta: number) => void
  onCardTap?: (cardId: string) => void
}

function useView(): [View, (v: View) => void] {
  const [v, setV] = useState<View>(() => { try { return (localStorage.getItem('gcg:deckView') as View) ?? 'grid' } catch { return 'grid' } })
  return [v, (n: View) => { setV(n); try { localStorage.setItem('gcg:deckView', n) } catch { /* ignore */ } }]
}

function Steps({ e, onChange }: { e: DeckEntry; onChange: (e: DeckEntry, d: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <button className="btn-ghost h-8 w-8 p-0" onClick={() => onChange(e, -1)} aria-label={`Remove one ${e.cardId}`}>−</button>
      <button className="btn-ghost h-8 w-8 p-0" onClick={() => onChange(e, 1)} aria-label={`Add one ${e.cardId}`}>+</button>
    </div>
  )
}

export function DeckGrid({ entries, cards, missing, onChange, onCardTap }: Props) {
  const [view, setView] = useView()
  const zones = [['main', 'Main deck'], ['resource', 'Resource deck']] as const
  return (
    <div className="flex flex-col gap-6">
      <div className="-mb-2 flex justify-end gap-1 text-xs" role="group" aria-label="Deck view">
        {(['grid', 'list'] as View[]).map(v => (
          <button key={v} onClick={() => setView(v)} aria-pressed={view === v}
            className={`rounded-md px-2.5 py-1 ${view === v ? 'bg-raised text-ink' : 'text-muted hover:text-ink'}`}>{v === 'grid' ? 'Cards' : 'List'}</button>
        ))}
      </div>
      {zones.map(([z, title]) => {
        const list = sortEntries(entries.filter(e => e.zone === z), cards)
        if (!list.length) return null
        return (
          <section key={z}>
            <h2 className="mb-2 flex items-baseline gap-2 text-sm text-muted">{title}<span className="font-display tabular-nums text-ink">{list.reduce((n, e) => n + e.qty, 0)}</span></h2>
            {view === 'grid' ? (
              <ul className="grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-6 lg:grid-cols-8">
                {list.map(e => (
                  <li key={e.cardId + e.zone}>
                    <button className="block w-full" onClick={() => onCardTap?.(e.cardId)} aria-label={`Details for ${cards.get(e.cardId)?.name ?? e.cardId}`}>
                      <CardImage cardId={e.cardId} card={cards.get(e.cardId)} qty={e.qty} />
                    </button>
                    {missing?.[e.cardId] ? <p className="mt-0.5 text-center text-[11px] text-bad">need {missing[e.cardId]}</p> : null}
                    {onChange && <div className="mt-1 flex justify-center"><Steps e={e} onChange={onChange} /></div>}
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="divide-y divide-line border-y border-line">
                {list.map(e => {
                  const c = cards.get(e.cardId)
                  return (
                    <li key={e.cardId + e.zone} className="flex items-center gap-3 py-1.5">
                      <span className="w-5 text-center font-display text-sm text-muted">{c?.cost ?? '–'}</span>
                      <ColourPip colour={c?.colour ?? null} />
                      <button className="min-w-0 flex-1 text-left" onClick={() => onCardTap?.(e.cardId)}>
                        <span className="block truncate text-sm">{c?.name ?? e.cardId}</span>
                        <span className="block text-[11px] text-muted">{e.cardId}{c?.type ? `, ${c.type}` : ''}{missing?.[e.cardId] ? <b className="font-medium text-bad">, need {missing[e.cardId]}</b> : null}</span>
                      </button>
                      <span className="w-7 text-right font-display text-lg font-bold tabular-nums text-fin">{e.qty}</span>
                      {onChange && <Steps e={e} onChange={onChange} />}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}
