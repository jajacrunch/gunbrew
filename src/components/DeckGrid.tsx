import type { Card, DeckEntry } from '../lib/types'
import { sortEntries } from '../lib/deckEdit'
import { CardImage } from './CardImage'

interface Props {
  entries: DeckEntry[]
  cards: Map<string, Card>
  images?: Record<string, string>
  missing?: Record<string, number>
  onChange?: (e: DeckEntry, delta: number) => void
}

// read-only or editable grid of a deck, grouped main/resource
export function DeckGrid({ entries, cards, images, missing, onChange }: Props) {
  const zones = [['main', 'Main deck'], ['resource', 'Resource deck']] as const
  return (
    <div className="flex flex-col gap-5">
      {zones.map(([z, title]) => {
        const list = sortEntries(entries.filter(e => e.zone === z), cards)
        if (!list.length) return null
        return (
          <section key={z}>
            <h2 className="mb-2 text-sm text-muted">{title} ({list.reduce((n, e) => n + e.qty, 0)})</h2>
            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
              {list.map(e => (
                <li key={e.cardId + e.zone}>
                  <CardImage cardId={e.cardId} card={cards.get(e.cardId)} src={images?.[e.cardId]} qty={e.qty} />
                  {missing?.[e.cardId] ? <p className="mt-0.5 text-center text-[11px] text-bad">need {missing[e.cardId]}</p> : null}
                  {onChange && (
                    <div className="mt-1 grid grid-cols-2 gap-1">
                      <button className="btn-ghost px-0 py-1" onClick={() => onChange(e, -1)} aria-label={`Remove one ${e.cardId}`}>−</button>
                      <button className="btn-ghost px-0 py-1" onClick={() => onChange(e, 1)} aria-label={`Add one ${e.cardId}`}>+</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
