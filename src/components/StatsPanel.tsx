import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Card, DeckEntry } from '../lib/types'
import { colourSplit, costCurve, drawHand, openingOdds, typeBreakdown } from '../lib/stats'
import { CardImage, ColourPip } from './CardImage'
import { Practice } from './Practice'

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

function OddsRow({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  const pct = Math.round(value * 100)
  // don't round a near miss up to certain, or a long shot down to never
  const text = pct === 100 && value < 1 ? '>99%' : pct === 0 && value > 0 ? '<1%' : `${pct}%`
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-20 shrink-0 text-muted">{label}</span>
      <div className="h-1.5 flex-1 rounded bg-raised"><div className={`h-1.5 rounded ${strong ? 'bg-fin' : 'bg-fin/55'}`} style={{ width: `${value * 100}%` }} /></div>
      <span className="w-10 shrink-0 text-right tabular-nums">{text}</span>
    </div>
  )
}

function Odds({ entries, cards }: { entries: DeckEntry[]; cards: Map<string, Card> }) {
  if (!entries.some(e => e.zone === 'main' && e.qty > 0)) return null
  return (
    <div className="mt-5">
      <h3 className="text-sm text-muted">Opening hand odds</h3>
      <p className="mb-2 text-xs text-muted">Chance of at least one in your first 5 cards.</p>
      <ul className="flex flex-col gap-3">
        {openingOdds(entries, cards).map(o => (
          <li key={o.label} className="flex flex-col gap-1">
            <p className="text-sm">{o.label} <span className="text-xs text-muted">· {o.hits} in deck</span></p>
            <OddsRow label="First hand" value={o.p} strong />
            <OddsRow label="With redraw" value={o.redraw} />
          </li>
        ))}
      </ul>
    </div>
  )
}

export function StatsPanel({ entries, cards }: { entries: DeckEntry[]; cards: Map<string, Card> }) {
  const [hand, setHand] = useState<string[]>([])
  const [draws, setDraws] = useState(0) // new key each draw so the deal replays
  const [practice, setPractice] = useState(false)
  const { id } = useParams() // the saved deck on screen, if there is one
  const draw = () => { setHand(drawHand(entries, 5)); setDraws(d => d + 1) }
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
          <div className="flex gap-2">
            <button className="btn-ghost min-h-11" disabled={!entries.some(e => e.zone === 'main' && e.qty > 0)} onClick={() => setPractice(true)}>Practice</button>
            <button className="btn-primary min-h-11" onClick={draw}>{hand.length ? 'Draw again' : 'Draw 5'}</button>
          </div>
        </div>
        {hand.length ? (
          <ul className="grid grid-cols-5 gap-2">{hand.map((id, i) => <li key={`${draws}-${i}`} className="deal-in" style={{ animationDelay: `${i * 70}ms` }}><CardImage cardId={id} card={cards.get(id)} /></li>)}</ul>
        ) : <p className="text-sm text-muted">Draw an opening hand from the main deck.</p>}
        <Odds entries={entries} cards={cards} />
        {id && id !== 'new' && <Link to={`/battle?sim=${id}`} state={{ inApp: true }} className="btn-ghost mt-5 min-h-11 w-full">Test against tournament decks</Link>}
        <Practice open={practice} onClose={() => setPractice(false)} entries={entries} cards={cards} />
      </section>
    </div>
  )
}
