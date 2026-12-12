import { useState } from 'react'
import type { Card, DeckEntry } from '../lib/types'
import { colourSplit, costCurve, drawHand, typeBreakdown } from '../lib/stats'
import { CardImage, ColourPip } from './CardImage'

function Bars({ data, labels }: { data: Record<string, number>; labels: string[] }) {
  const max = Math.max(1, ...Object.values(data))
  return (
    <div className="flex h-32 items-end gap-1.5">
      {labels.map(l => (
        <div key={l} className="flex flex-1 flex-col items-center gap-1">
          <span className="text-xs tabular-nums text-muted">{data[l] ?? 0}</span>
          <div className="w-full rounded-t bg-fin/85" style={{ height: `${((data[l] ?? 0) / max) * 88}px` }} />
          <span className="font-display text-xs">{l === '7' ? '7+' : l}</span>
        </div>
      ))}
    </div>
  )
}

function Split({ data, pip }: { data: Record<string, number>; pip?: boolean }) {
  const total = Object.values(data).reduce((a, b) => a + b, 0) || 1
  return (
    <ul className="flex flex-col gap-1.5">
      {Object.entries(data).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
        <li key={k} className="flex items-center gap-2 text-sm">
          {pip && <ColourPip colour={k} />}
          <span className="w-20 capitalize">{k}</span>
          <div className="h-2 flex-1 rounded bg-raised"><div className="h-2 rounded bg-ink/70" style={{ width: `${(v / total) * 100}%` }} /></div>
          <span className="w-8 text-right tabular-nums text-muted">{v}</span>
        </li>
      ))}
    </ul>
  )
}

export function StatsPanel({ entries, cards }: { entries: DeckEntry[]; cards: Map<string, Card> }) {
  const [hand, setHand] = useState<string[]>([])
  return (
    <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
      <section className="border-t border-line pt-3">
        <h2 className="mb-2 text-sm text-muted">Cost curve</h2>
        <Bars data={costCurve(entries, cards)} labels={['0', '1', '2', '3', '4', '5', '6', '7']} />
      </section>
      <section className="flex flex-col gap-4 border-t border-line pt-3">
        <div><h2 className="mb-2 text-sm text-muted">Colours</h2><Split data={colourSplit(entries, cards) as Record<string, number>} pip /></div>
        <div><h2 className="mb-2 text-sm text-muted">Card types</h2><Split data={typeBreakdown(entries, cards) as Record<string, number>} /></div>
      </section>
      <section className="border-t border-line pt-3 md:col-span-2">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm text-muted">Test hand</h2>
          <button className="btn-primary" onClick={() => setHand(drawHand(entries, 5))}>{hand.length ? 'Draw again' : 'Draw 5'}</button>
        </div>
        {hand.length ? (
          <ul className="grid grid-cols-5 gap-2">{hand.map((id, i) => <li key={i}><CardImage cardId={id} card={cards.get(id)} /></li>)}</ul>
        ) : <p className="text-sm text-muted">Draw an opening hand from the main deck.</p>}
      </section>
    </div>
  )
}
