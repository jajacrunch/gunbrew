import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { ColourPips } from '../components/CardImage'
import { DeckBanner } from '../components/DeckBanner'
import { ErrorNote, PageTitle } from '../components/Layout'
import { deckColours, validateDeck, zoneCount } from '../lib/rules'
import { coverCard } from '../lib/deckEdit'
import { parseDeckInput } from '../lib/exportFormats'
import { markDeckOwned } from '../lib/ownDeck'
import type { Deck } from '../lib/types'

export const VIS_LABEL = { public: 'Public', friends: 'Friends', private: 'Only me' } as const

export function DeckCard({ deck, to }: { deck: Deck; to: string }) {
  const cards = useCards()
  if (!cards) return <li className="h-32 animate-pulse rounded-xl bg-panel" />
  const cover = coverCard(deck.entries, cards)
  const ok = validateDeck(deck.entries, cards).length === 0
  return (
    <li>
      <Link to={to} className="group block rounded-xl outline-offset-2 transition-transform active:scale-[0.99]">
        <DeckBanner card={cover ? cards.get(cover) : undefined} className="h-32">
          <p className="truncate font-display text-xl font-bold group-hover:text-fin">{deck.name}</p>
          <p className="mt-1 flex items-center gap-3 text-xs text-muted">
            <ColourPips colours={deckColours(deck.entries, cards)} />
            <span className="tabular-nums">{zoneCount(deck.entries, 'main')}/50, {zoneCount(deck.entries, 'resource')}/10</span>
            <span className={ok ? 'text-ok' : 'text-bad'}>{ok ? 'Legal' : 'Not legal yet'}</span>
            <span className="ml-auto">{VIS_LABEL[deck.visibility]}</span>
          </p>
        </DeckBanner>
      </Link>
    </li>
  )
}

export function Decks() {
  const { data: decks, error } = useLoad(() => store.listDecks())
  const [importing, setImporting] = useState(false)
  return (
    <>
      <PageTitle action={<div className="flex gap-2"><button className="btn-ghost" onClick={() => setImporting(v => !v)}>Import list</button><Link to="/builder/new" className="btn-primary">New deck</Link></div>}>
        My decks
      </PageTitle>
      <ErrorNote error={error} />
      {importing && <ImportBox />}
      {decks && decks.length === 0 && (
        <div className="py-12 text-center">
          <p className="mb-3 text-muted">No decks yet. Build one, paste a list, or copy a deck from Meta.</p>
          <Link to="/builder/new" className="btn-primary">New deck</Link>
        </div>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">{decks?.map(d => <DeckCard key={d.id} deck={d} to={`/builder/${d.id}`} />)}</ul>
    </>
  )
}

function ImportBox() {
  const nav = useNavigate()
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [own, setOwn] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const parsed = parseDeckInput(text)
  const entries = parsed.entries
  const submit = async () => {
    try {
      const d = await store.saveDeck({ name: name.trim() || parsed.name || 'Imported deck', visibility: 'friends', entries })
      if (own) await markDeckOwned(entries)
      nav(`/builder/${d.id}`)
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="panel mb-4 flex flex-col gap-2 p-3">
      <ErrorNote error={error} />
      <input placeholder="Deck name" value={name} onChange={e => setName(e.target.value)} aria-label="Deck name" />
      <textarea rows={6} value={text} onChange={e => setText(e.target.value)} aria-label="Deck list"
        placeholder={'Paste a list from ExBurst, Limitless, Egman, DeckPlanet or a Gunbrew backup.\n4 x GD05-017\n3 GD05-019'} className="font-mono text-sm" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={own} onChange={e => setOwn(e.target.checked)} className="h-5 w-5 accent-[var(--color-fin)]" /> I own these cards (add them to my collection)</label>
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted">{entries.reduce((n, e) => n + e.qty, 0)} cards found</span>
        <button className="btn-primary" disabled={!entries.length} onClick={submit}>Create deck</button>
      </div>
    </div>
  )
}
