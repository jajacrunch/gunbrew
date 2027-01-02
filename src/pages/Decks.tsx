import { useSlidingPill } from '../hooks/useSlidingPill'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { ColourPips } from '../components/CardImage'
import { DeckBanner } from '../components/DeckBanner'
import { ErrorNote, PageTitle } from '../components/Layout'
import { deckColours, validateDeck, zoneCount } from '../lib/rules'
import { coverCard } from '../lib/deckEdit'
import { parseDeckInput } from '../lib/exportFormats'
import { decodeDeck } from '../lib/deckCode'
import { QrScanner } from '../components/QrScanner'
import { deckToText } from '../lib/extras'
import { ownDeckCopies } from '../lib/ownDeck'
import type { Deck } from '../lib/types'

export const VIS_LABEL = { public: 'Public', friends: 'Friends', private: 'Only me' } as const

export function DeckCard({ deck, to }: { deck: Deck; to: string }) {
  const cards = useCards()
  if (!cards) return <li className="h-32 animate-pulse rounded-xl bg-panel" />
  const cover = coverCard(deck.entries, cards)
  const ok = validateDeck(deck.entries, cards).length === 0
  return (
    <li className="min-w-0">
      <Link to={to} className="gb-press group block min-w-0 rounded-xl outline-offset-2">
        <DeckBanner card={cover ? cards.get(cover) : undefined} className="h-32">
          <p className="truncate font-display text-xl font-bold group-hover:text-fin">{deck.name}</p>
          <p className="mt-1 flex items-center gap-3 text-xs text-muted">
            <ColourPips colours={deckColours(deck.entries, cards)} />
            <span className="tabular-nums">{zoneCount(deck.entries, 'main')}/50{zoneCount(deck.entries, 'resource') > 0 && `, ${zoneCount(deck.entries, 'resource')}/10`}</span>
            <span className={`whitespace-nowrap ${ok ? 'text-ok' : 'text-bad'}`}>{ok ? 'Legal' : 'Not legal yet'}</span>
            <span className="ml-auto whitespace-nowrap">{VIS_LABEL[deck.visibility]}</span>
          </p>
        </DeckBanner>
      </Link>
    </li>
  )
}

type List = 'built' | 'wishlist'
const LISTS: [List, string][] = [['built', 'My decks'], ['wishlist', 'Want to build']]

export function Decks() {
  const { data: decks, error } = useLoad(() => store.listDecks())
  const { pathname, hash } = useLocation()
  const nav = useNavigate()
  const [pillRef, pill] = useSlidingPill<HTMLDivElement>()
  // /import#code comes from a scanned QR; someone else's deck starts in Want to build
  const linked = pathname === '/import' ? decodeDeck(hash.slice(1)) : null
  const [importing, setImporting] = useState(pathname === '/import')
  const [scanning, setScanning] = useState(false)
  const [list, setList] = useState<List>(() => { if (linked) return 'wishlist'; try { return (sessionStorage.getItem('gcg:list') as List) || 'built' } catch { return 'built' } })
  const pick = (l: List) => { setList(l); try { sessionStorage.setItem('gcg:list', l) } catch { /* ignore */ } }
  const shown = (decks ?? []).filter(d => d.status === list)
  const count = (l: List) => (decks ?? []).filter(d => d.status === l).length
  const newLink = list === 'wishlist' ? '/decks/new?list=wishlist' : '/decks/new'

  return (
    <>
      <PageTitle action={<div className="flex gap-2"><button className="btn-ghost" onClick={() => setImporting(v => !v)}>Import</button><Link to={newLink} className="btn-primary">New deck</Link></div>}>
        Decks
      </PageTitle>
      <div ref={pillRef} className="gb-tabs mb-4 grid grid-cols-2 gap-1 rounded-lg bg-panel p-1" role="tablist">
        <span aria-hidden className="gb-pill" style={pill} />
        {LISTS.map(([l, label]) => (
          <button key={l} role="tab" aria-selected={list === l} onClick={() => pick(l)}
            className={`rounded-md py-2 text-sm font-semibold ${list === l ? 'text-ink' : 'text-muted'}`}>
            {label} <span className="font-display tabular-nums text-muted">{count(l)}</span>
          </button>
        ))}
      </div>
      <ErrorNote error={error} />
      {pathname === '/import' && !linked && <ErrorNote error="That deck link is incomplete or broken. Ask for a new QR code." />}
      {importing && <ImportBox key={hash} list={list} linked={linked} onScan={() => setScanning(true)} />}
      {scanning && <QrScanner onClose={() => setScanning(false)} onFound={found => {
        setScanning(false)
        // let the sheet tidy its history entry before moving on
        setTimeout(() => nav(`/import#${found.slice(found.indexOf('#') + 1)}`), 100)
      }} />}
      {decks && shown.length === 0 && (
        <div className="py-12 text-center">
          <p className="mb-1 font-semibold">{list === 'built' ? 'Decks you already have' : 'Decks you want to build'}</p>
          <p className="mx-auto mb-4 max-w-xs text-sm text-muted">{list === 'built'
            ? 'Add a deck you own and its cards count towards your collection. Paste a list with Import, or start a new one.'
            : 'Plan a deck here and its Buy tab shows what you still need. Save a winning list from Meta, or start a new one.'}</p>
          <Link to={newLink} className="btn-primary">New deck</Link>
        </div>
      )}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">{shown.map(d => <DeckCard key={d.id} deck={d} to={`/decks/${d.id}`} />)}</ul>
    </>
  )
}

function ImportBox({ list, linked, onScan }: { list: List; linked: ReturnType<typeof decodeDeck>; onScan: () => void }) {
  const nav = useNavigate()
  const prefill = linked ? deckToText(linked.entries) : ''
  const [name, setName] = useState(linked?.name ?? '')
  const [text, setText] = useState(prefill)
  const [own, setOwn] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // an untouched scanned deck keeps its alt art
  const parsed = linked && text === prefill ? linked : parseDeckInput(text)
  // the game allows 4 copies of a card in the main deck: trim anything over
  // unknown card numbers are left out (and named), and the 4-copy limit is applied
  const cards = useCards()
  const unknown = cards ? parsed.entries.filter(e => !cards.has(e.cardId)).map(e => e.cardId) : []
  const known = cards ? parsed.entries.filter(e => cards.has(e.cardId)) : parsed.entries
  const trimmed = known.filter(e => e.zone === 'main' && e.qty > 4).map(e => e.cardId)
  const entries = known.map(e => (e.zone === 'main' && e.qty > 4 ? { ...e, qty: 4 } : e))
  const submit = async () => {
    try {
      const d = await store.saveDeck({ name: name.trim() || parsed.name || 'Imported deck', visibility: 'friends', entries, status: list })
      if (own || list === 'built') await ownDeckCopies(d.id, entries)
      nav(`/decks/${d.id}`, { replace: true })
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="panel mb-4 flex flex-col gap-2 p-3">
      <ErrorNote error={error} />
      <button className="btn-ghost min-h-11 self-start" onClick={onScan}>Scan QR</button>
      <input placeholder="Deck name" value={name} onChange={e => setName(e.target.value)} aria-label="Deck name" />
      <textarea rows={6} value={text} onChange={e => setText(e.target.value)} aria-label="Deck list"
        placeholder={'Paste a list from ExBurst, Limitless, Egman, DeckPlanet or a Gunbrew backup.\n4 x GD05-017\n3 GD05-019'} className="font-mono text-sm" />
      {list === 'built'
        ? <p className="text-xs text-muted">Decks in My decks count as cards you own.</p>
        : <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={own} onChange={e => setOwn(e.target.checked)} className="h-5 w-5 accent-[var(--color-fin)]" /> I own these cards (add them to my collection)</label>}
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted">{entries.reduce((n, e) => n + e.qty, 0)} cards found{trimmed.length > 0 && <span className="block text-xs text-fin">Cut {trimmed.join(', ')} to 4 copies</span>}{unknown.length > 0 && <span className="block text-xs text-bad">Left out unknown cards: {unknown.join(', ')}</span>}</span>
        <button className="btn-primary min-h-11" disabled={!entries.length} onClick={submit}>Create deck</button>
      </div>
    </div>
  )
}
