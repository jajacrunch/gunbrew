import { useSlidingPill } from '../hooks/useSlidingPill'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAutosave } from '../hooks/useAutosave'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { CardImage } from '../components/CardImage'
import { DeckGrid } from '../components/DeckGrid'
import { Gauge } from '../components/Gauge'
import { StatsPanel } from '../components/StatsPanel'
import { ExportPanel } from '../components/ExportPanel'
import { VersionsPanel } from '../components/VersionsPanel'
import { moveZone } from '../lib/versions'
import { missingFor, ownAdded, ownedCounts, spareView, takenBy, withOwnedDelta } from '../lib/ownership'
import type { CollectionItem } from '../lib/extras'
import { BuyPanel } from '../components/BuyPanel'
import { ImportBox } from '../components/ImportBox'
import { CardBrowser } from '../components/CardBrowser'
import { DeckBanner } from '../components/DeckBanner'
import { useCardSheet } from '../hooks/useCardSheet'
import { ErrorNote } from '../components/Layout'
import { validateDeck, zoneCount } from '../lib/rules'
import { artUrl, changeQty, coverCard, setQty, zoneFor } from '../lib/deckEdit'
import { type Card, type Deck, type DeckEntry, type DeckStatus, type DeckVersionData, type Visibility } from '../lib/types'
import { VIS_LABEL } from './Decks'

type Tab = 'deck' | 'add' | 'stats' | 'buy' | 'more'

export function Builder() {
  const { id: routeId } = useParams()
  const isNew = !routeId || routeId === 'new'
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [status, setStatus] = useState<DeckStatus>(params.get('list') === 'wishlist' ? 'wishlist' : 'built')
  const cards = useCards()
  const [name, setName] = useState('New deck')
  const [visibility, setVisibility] = useState<Visibility>('friends')
  const [entries, setEntries] = useState<DeckEntry[]>([])
  const [slug, setSlug] = useState<string | null>(null)
  const [notes, setNotes] = useState('')
  const [versions, setVersions] = useState<DeckVersionData[]>([])
  const [col, setCol] = useState<Record<string, CollectionItem>>({})
  const [allDecks, setAllDecks] = useState<Deck[]>([])
  const colRef = useRef(col)
  const [ownRev, setOwnRev] = useState(0)
  const [tab, setTab] = useState<Tab>(isNew ? 'add' : 'deck')
  const [pillRef, pill] = useSlidingPill<HTMLDivElement>()
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const auto = useAutosave(isNew ? undefined : routeId, d => {
    setSlug(d.shareSlug)
    // swap the address without reloading the page
    window.history.replaceState(window.history.state, '', `/decks/${d.id}`)
  })

  // show a placeholder until the deck and your collection are in, so nothing flashes blank or "need 4"
  const [deckIn, setDeckIn] = useState(isNew)
  const [missingDeck, setMissingDeck] = useState(false)
  const [colIn, setColIn] = useState(false)
  const loadOwned = () => {
    store.getCollection().then(c => { colRef.current = c; setCol(c) }).catch(() => {}).finally(() => setColIn(true))
    store.listDecks().then(setAllDecks).catch(() => {})
  }
  useEffect(() => {
    loadOwned()
    if (isNew) return
    store.getDeck(routeId!).then(d => {
      if (!d) { setError('Deck not found'); setMissingDeck(true); return }
      setName(d.name); setVisibility(d.visibility); setEntries(d.entries); setSlug(d.shareSlug); setStatus(d.status); setNotes(d.notes); setVersions(d.versions)
    }).catch(e => { setError((e as Error).message); setMissingDeck(true) }).finally(() => setDeckIn(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const update = (patch: Partial<{ name: string; visibility: Visibility; entries: DeckEntry[]; status: DeckStatus; notes: string; versions: DeckVersionData[] }>) => {
    const next = { name, visibility, entries, status, notes, versions, ...patch }
    if (patch.status) setStatus(patch.status)
    if (patch.notes !== undefined) setNotes(patch.notes)
    if (patch.versions) setVersions(patch.versions)
    if (patch.name !== undefined) setName(patch.name)
    if (patch.visibility) setVisibility(patch.visibility)
    if (patch.entries) setEntries(patch.entries)
    setMsg(null)
    auto.change(next)
  }
  // copies your other My decks hold are taken; this deck only gets the spares
  const taken = useMemo(() => takenBy(allDecks, auto.deckId() ?? routeId), [allDecks, routeId]) // eslint-disable-line react-hooks/exhaustive-deps
  const spare = useMemo(() => new Map(Object.entries(spareView(col, taken)).map(([k, v]) => [k, v.owned])), [col, taken])
  // for "I have them all": what you own minus what other decks hold, below zero when they already use more
  const shortfall = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of entries) if (e.zone === 'main') m.set(e.cardId, (col[e.cardId]?.owned ?? 0) - (taken.get(e.cardId) ?? 0))
    return m
  }, [entries, col, taken])
  const writes = useRef(Promise.resolve())
  const changeOwned = (deltas: Map<string, number>) => {
    const updates = withOwnedDelta(colRef.current, deltas)
    if (!Object.keys(updates).length) return
    colRef.current = { ...colRef.current, ...updates }
    setCol(colRef.current)
    setOwnRev(n => n + 1)
    writes.current = writes.current.then(async () => { for (const [id, item] of Object.entries(updates)) await store.setCollection(id, item) })
      .catch(e => { setError((e as Error).message); loadOwned() })
  }
  const edit = (next: DeckEntry[]) => {
    // cards you add to a deck you have are cards you own
    if (status === 'built') changeOwned(ownAdded(entries, next, spare))
    update({ entries: next })
  }
  const markBuilt = () => { changeOwned(missingFor(entries, shortfall)); update({ status: 'built' }) }
  // stable handlers so the card grid only re-renders the tile that changed
  const latest = useRef({ entries, edit })
  latest.current = { entries, edit }
  const onAdd = useCallback((cid: string, z: DeckEntry['zone'], d: number) => latest.current.edit(changeQty(latest.current.entries, cid, z, d)), [])
  const onSet = useCallback((cid: string, z: DeckEntry['zone'], n: number) => latest.current.edit(setQty(latest.current.entries, cid, z, n)), [])
  const issues = useMemo(() => (cards ? validateDeck(entries, cards) : []), [entries, cards])
  const missing = useMemo(() => Object.fromEntries(missingFor(entries, spare)), [entries, spare])
  const missingTotal = Object.values(missing).reduce((a, b) => a + b, 0)
  const tabs = TABS.filter(([t]) => t !== 'buy' || status === 'wishlist' || missingTotal > 0)
  const sheet = useCardSheet(cards, { entries, set: edit }, (id, qty) => {
    if (!qty) return null
    const have = Math.min(spare.get(id) ?? 0, qty)
    return <>
      <p className="w-full text-sm text-muted">{have >= qty ? `You have all ${qty} for this deck.` : `You have ${have} of ${qty} for this deck.`}{taken.get(id) ? ` ${taken.get(id)} more are in your other decks.` : ''}</p>
      {have < qty && <button className="btn-primary" onClick={() => changeOwned(new Map([[id, qty - have]]))}>I have {qty - have === 1 ? 'it' : `all ${qty}`}</button>}
      {have > 0 && <button className="btn-ghost" onClick={() => changeOwned(new Map([[id, -1]]))}>I'm missing one</button>}
    </>
  })

  const remove = async () => {
    const id = auto.deckId()
    if (!id) { nav('/decks'); return }
    if (!confirm(`Delete "${name}"?`)) return
    await store.deleteDeck(id); nav('/decks', { replace: true })
  }
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setMsg(`${what} copied`) } catch { setMsg(`Couldn't copy. Here it is: ${text}`) }
  }

  // the button says Decks, so it always goes there (history could be the import page or another tab)
  const back = () => nav('/decks')
  if (!cards || !deckIn || !colIn) return error ? <ErrorNote error={error} /> : <BuilderSkeleton />
  // a deck that doesn't exist (or isn't yours): no editor, so nothing gets saved by mistake
  if (missingDeck) return (
    <div className="flex flex-col items-start gap-3 py-6">
      <ErrorNote error={error ?? "This deck couldn't be found."} />
      <Link to="/decks" className="btn-primary min-h-11">Back to your decks</Link>
    </div>
  )
  const cover = coverCard(entries, cards)
  const coverCardData = cover ? cards.get(cover) : undefined
  const coverArt = coverCardData && { ...coverCardData, imageUrl: artUrl(coverCardData, entries.find(e => e.cardId === cover)?.art) ?? coverCardData.imageUrl }
  const statusText = auto.status === 'saving' ? 'Saving…' : auto.status === 'saved' ? 'Saved' : auto.status === 'error' ? 'Not saved' : isNew ? 'Saves as you go' : 'Saved'

  return (
    <div className="mx-auto flex min-h-full max-w-5xl flex-col">
    <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-line bg-base px-2 pb-2" style={{ paddingTop: 'calc(0.5rem + env(safe-area-inset-top))' }}>
      <button onClick={back} className="btn-ghost bg-transparent px-2" aria-label="Back">
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
        <span>Decks</span>
      </button>
      <span className="ml-auto pr-2 text-sm text-muted" role="status">{statusText}</span>
    </header>
    <div className="flex flex-col gap-4 px-4 pt-4" style={{ paddingBottom: 'calc(2.5rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
      <DeckBanner card={coverArt} className="h-32 sm:h-40">
        <label className="group flex items-center gap-2 rounded-lg border border-dashed border-ink/35 bg-base/40 px-2.5 py-1.5 focus-within:border-solid focus-within:border-fin">
          <input value={name} onChange={e => update({ name: e.target.value })} onFocus={e => { if (name === 'New deck') e.currentTarget.select() }}
            aria-label="Deck name" className="min-w-0 flex-1 border-0 bg-transparent px-0 py-0 font-display text-2xl font-bold focus:ring-0" />
          <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-muted group-focus-within:text-fin" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
          </svg>
        </label>
      </DeckBanner>
      {status === 'wishlist' && entries.some(e => e.zone === 'main') && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-panel px-3 py-2.5">
          <p className="text-sm text-muted">{missingTotal ? <>Missing <b className="text-ink">{missingTotal}</b> cards. Finished it?</> : 'You have every card. Finished it?'}</p>
          <button className="btn-primary shrink-0" onClick={() => { markBuilt(); if (tab === 'buy') setTab('deck'); setMsg('Moved to My decks. Its cards now count as owned.') }}>I built this deck</button>
        </div>
      )}
      {status === 'built' && missingTotal > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-panel px-3 py-2.5">
          <p className="text-sm text-muted">Missing <b className="text-ink">{missingTotal}</b> card{missingTotal === 1 ? '' : 's'}. They're in the Buy tab.</p>
          <button className="btn-ghost shrink-0" onClick={() => { changeOwned(missingFor(entries, shortfall)); if (tab === 'buy') setTab('deck'); setMsg('Marked as owned') }}>I have them all</button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-muted">List
        <select className="mt-1 w-full" value={status} onChange={e => { const v = e.target.value as DeckStatus; if (v === 'built') markBuilt(); else update({ status: v }) }} aria-label="Which list this deck is in">
          <option value="built">My decks</option>
          <option value="wishlist">Want to build</option>
        </select></label>
        <label className="text-xs text-muted">Who can see it
        <select className="mt-1 w-full" value={visibility} onChange={e => update({ visibility: e.target.value as Visibility })} aria-label="Who can see this deck">
          {(Object.keys(VIS_LABEL) as Visibility[]).map(v => <option key={v} value={v}>{VIS_LABEL[v]}</option>)}
        </select></label>
      </div>
      <ErrorNote error={auto.error} />
      <ErrorNote error={error} />

      <div className="flex gap-5 py-1">
        <Gauge label="Main deck" value={zoneCount(entries, 'main')} max={50} />
        <Gauge label="Resources (optional)" value={zoneCount(entries, 'resource')} max={10} />
      </div>
      {issues.length > 0 && entries.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">{issues.map((i, k) => {
          // still building isn't an error: just say how many to go
          const main = zoneCount(entries, 'main')
          return i.code === 'MAIN_SIZE' && main < 50
            ? <li key={k} className="text-muted">{50 - main} more card{50 - main === 1 ? '' : 's'} to reach 50</li>
            : <li key={k} className="text-bad">{i.message}</li>
        })}</ul>
      )}
      {msg && <p className="text-sm text-ok" role="status">{msg}</p>}

      <div className="sticky z-10 -mx-4 bg-base px-4 py-2" style={{ top: 'calc(3.3125rem + env(safe-area-inset-top))' }}>
        <div ref={pillRef} className="gb-tabs flex gap-1 rounded-lg bg-panel p-1" role="tablist">
        <span aria-hidden className="gb-pill" style={pill} />
          {tabs.map(([t, label]) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`min-h-11 min-w-0 flex-1 whitespace-nowrap rounded-md px-0.5 text-sm font-semibold ${tab === t ? 'text-ink' : 'text-muted'}`}>
              {label}{t === 'buy' && missingTotal > 0 ? <span className="ml-1 text-fin">{missingTotal}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {tab === 'deck' && (
        entries.length
          ? <DeckGrid entries={entries} cards={cards} missing={missingTotal ? missing : undefined} have={ownedCounts(col, taken)} onCardTap={sheet.open} onChange={(e, d) => edit(changeQty(entries, e.cardId, e.zone, d))} onMove={(cid, from, to) => edit(moveZone(entries, cid, from, to))} />
          : <p className="py-10 text-center text-muted">Empty deck. Open <b className="text-ink">Add</b> to search by name, number, colour or type.</p>
      )}
      {tab === 'add' && <ImportBox entries={entries} askOwned={status === 'wishlist'} onApply={(next, m) => { edit(next); setMsg(m) }} onOwn={list => changeOwned(missingFor(list, spare))} />}
      {tab === 'add' && <CardSearch cards={cards} entries={entries} onInfo={sheet.open} onAdd={onAdd} onSet={onSet} />}
      {tab === 'stats' && <StatsPanel entries={entries} cards={cards} />}
      {tab === 'buy' && (entries.length ? <BuyPanel key={ownRev} deckName={name} entries={entries} cards={cards} taken={taken} onCardTap={sheet.open} onCollectionChange={loadOwned} /> : <p className="py-10 text-center text-muted">Add cards to see what you need to buy.</p>)}
      {tab === 'more' && (
        <div className="flex flex-col gap-8">
          <section aria-label="Notes">
            <h2 className="mb-2 text-lg font-semibold">Notes</h2>
            <textarea rows={5} value={notes} onChange={e => update({ notes: e.target.value })} maxLength={5000} className="w-full text-sm" aria-label="Deck notes"
              placeholder="Game plan, mulligan rules, matchup tips…" />
          </section>
          <div>
            <h2 className="mb-2 text-lg font-semibold">Versions</h2>
            <VersionsPanel entries={entries} versions={versions} cards={cards}
              onSaveVersions={v => { update({ versions: v }); setMsg(`Saved ${v[v.length - 1].label}`) }}
              onRestore={(list, label) => { edit(list); setMsg(`Deck changed back to ${label}`) }} />
          </div>
          <div>
            <h2 className="mb-2 text-lg font-semibold">Export</h2>
            {entries.length
              ? <ExportPanel name={name} entries={entries} cards={cards} shareLink={slug && visibility === 'public' ? `${location.origin}/d/${slug}` : null} />
              : <p className="text-sm text-muted">Add cards before exporting.</p>}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        {slug && visibility === 'public' && <button className="btn-ghost" onClick={() => copy(`${location.origin}/d/${slug}`, 'Share link')}>Copy share link</button>}
        {slug && <button className="btn-danger ml-auto" onClick={remove}>Delete deck</button>}
      </div>
      {sheet.sheet}
    </div>
    </div>
  )
}

const TABS: [Tab, string][] = [['deck', 'Deck'], ['add', 'Add'], ['stats', 'Stats'], ['buy', 'Buy'], ['more', 'More']]

function CardSearch({ cards, entries, onAdd, onSet, onInfo }: { cards: Map<string, Card>; entries: DeckEntry[]; onInfo: (id: string) => void; onAdd: (cardId: string, zone: DeckEntry['zone'], delta: number) => void; onSet: (cardId: string, zone: DeckEntry['zone'], n: number) => void }) {
  const counts = useMemo(() => { const m = new Map<string, number>(); for (const e of entries) if (e.zone !== 'consider') m.set(e.cardId, (m.get(e.cardId) ?? 0) + e.qty); return m }, [entries])
  return <CardBrowser cards={cards} hint="Pick how many copies under each card. Tap a card to read it."
    tile={(c, rarity) => <SearchTile key={c.id} card={c} rarity={rarity} n={counts.get(c.id) ?? 0} onInfo={onInfo} onAdd={onAdd} onSet={onSet} />} />
}

interface TileProps { card: Card; rarity?: string; n: number; onInfo: (id: string) => void; onAdd: (cardId: string, zone: DeckEntry['zone'], delta: number) => void; onSet: (cardId: string, zone: DeckEntry['zone'], n: number) => void }

const SearchTile = memo(function SearchTile({ card: c, rarity, n, onInfo, onAdd, onSet }: TileProps) {
  const zone = zoneFor(c, c.id)
  return (
    <li>
      <button className="block w-full text-left" onClick={() => onInfo(c.id)} aria-label={`Details for ${c.name}`}>
        <CardImage cardId={c.id} card={c} src={artUrl(c, undefined, rarity)} qty={n || undefined} />
      </button>
      <p className="mt-1 truncate text-[0.6875rem] text-muted">{c.id}</p>
      <div className="mt-1 flex items-center justify-between rounded-md bg-panel">
        <button className="h-11 w-11 rounded-md text-lg text-muted hover:bg-raised hover:text-ink disabled:opacity-30" disabled={n === 0}
          onClick={() => onAdd(c.id, zone, -1)} aria-label={`Remove one ${c.id}`}>−</button>
        <span className={`font-display text-base font-bold tabular-nums ${n ? 'text-fin' : 'text-muted'}`} aria-label={`${n} in deck`}>{n}</span>
        <button className="h-11 w-11 rounded-md text-lg text-muted hover:bg-raised hover:text-ink disabled:opacity-30" disabled={zone === 'main' && n >= 4} onClick={() => onAdd(c.id, zone, 1)} aria-label={`Add one ${c.id}`}>+</button>
      </div>
      <div className="mt-1 grid grid-cols-4 gap-1 max-[429px]:grid-cols-2" role="group" aria-label={`Copies of ${c.id}`}>
        {[1, 2, 3, 4].map(q => (
          <button key={q} onClick={() => onSet(c.id, zone, n === q ? 0 : q)} aria-pressed={n === q} aria-label={`Set ${c.id} to ${q}`}
            className={`h-11 rounded text-sm font-semibold tabular-nums ${n === q ? 'bg-fin text-fin-ink' : 'bg-panel text-muted hover:text-ink'}`}>{q}</button>
        ))}
      </div>
    </li>
  )
})

// the deck page's shape while it loads
function BuilderSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-3" aria-busy="true" aria-label="Loading deck">
      <div className="h-28 rounded-xl bg-panel" />
      <div className="h-12 rounded-lg bg-panel" />
      <div className="h-11 rounded-lg bg-panel" />
      <div className="grid grid-cols-4 gap-2">{Array.from({ length: 8 }, (_, i) => <div key={i} className="aspect-[63/88] rounded-lg bg-panel" />)}</div>
    </div>
  )
}
