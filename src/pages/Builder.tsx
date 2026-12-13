import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useAutosave } from '../hooks/useAutosave'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { CardImage, ColourPip } from '../components/CardImage'
import { DeckGrid } from '../components/DeckGrid'
import { Gauge } from '../components/Gauge'
import { StatsPanel } from '../components/StatsPanel'
import { ExportPanel } from '../components/ExportPanel'
import { VersionsPanel } from '../components/VersionsPanel'
import { moveZone } from '../lib/versions'
import { showArt } from '../lib/artMix'
import { missingFor, ownAdded, spareView, takenBy, withOwnedDelta } from '../lib/ownership'
import type { CollectionItem } from '../lib/extras'
import { BuyPanel } from '../components/BuyPanel'
import { ImportBox } from '../components/ImportBox'
import { SetPicker, useSetSelection } from '../components/SetPicker'
import { DeckBanner } from '../components/DeckBanner'
import { useCardSheet } from '../hooks/useCardSheet'
import { ErrorNote } from '../components/Layout'
import { validateDeck, zoneCount } from '../lib/rules'
import { ALT_RARITIES, artUrl, changeQty, coverCard, filterCards, setQty, traitsOf, zoneFor, type CardFilter } from '../lib/deckEdit'
import { CARD_TYPES, COLOURS, type Card, type Deck, type DeckEntry, type DeckStatus, type DeckVersionData, type Visibility } from '../lib/types'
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
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const auto = useAutosave(isNew ? undefined : routeId, d => {
    setSlug(d.shareSlug)
    // swap the address without reloading the page
    window.history.replaceState(window.history.state, '', `/decks/${d.id}`)
  })

  const loadOwned = () => {
    store.getCollection().then(c => { colRef.current = c; setCol(c) }).catch(() => {})
    store.listDecks().then(setAllDecks).catch(() => {})
  }
  useEffect(() => {
    loadOwned()
    if (isNew) return
    store.getDeck(routeId!).then(d => {
      if (!d) { setError('Deck not found'); return }
      setName(d.name); setVisibility(d.visibility); setEntries(d.entries); setSlug(d.shareSlug); setStatus(d.status); setNotes(d.notes); setVersions(d.versions)
    }).catch(e => setError((e as Error).message))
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
  const markBuilt = () => { changeOwned(missingFor(entries, spare)); update({ status: 'built' }) }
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

  const back = () => (window.history.length > 1 ? nav(-1) : nav('/decks'))
  if (!cards) return <p className="p-4 text-muted">Loading cards…</p>
  const cover = coverCard(entries, cards)
  const coverCardData = cover ? cards.get(cover) : undefined
  const coverArt = coverCardData && { ...coverCardData, imageUrl: artUrl(coverCardData, (e => e && showArt(e))(entries.find(e => e.cardId === cover))) ?? coverCardData.imageUrl }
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
          <button className="btn-ghost shrink-0" onClick={() => { changeOwned(missingFor(entries, spare)); if (tab === 'buy') setTab('deck'); setMsg('Marked as owned') }}>I have them all</button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <select value={status} onChange={e => { const v = e.target.value as DeckStatus; if (v === 'built') markBuilt(); else update({ status: v }) }} aria-label="Which list this deck is in">
          <option value="built">My decks</option>
          <option value="wishlist">Want to build</option>
        </select>
        <select value={visibility} onChange={e => update({ visibility: e.target.value as Visibility })} aria-label="Who can see this deck">
          {(Object.keys(VIS_LABEL) as Visibility[]).map(v => <option key={v} value={v}>{VIS_LABEL[v]}</option>)}
        </select>
      </div>
      <ErrorNote error={auto.error} />
      <ErrorNote error={error} />

      <div className="flex gap-5 py-1">
        <Gauge label="Main deck" value={zoneCount(entries, 'main')} max={50} />
        <Gauge label="Resources" value={zoneCount(entries, 'resource')} max={10} />
      </div>
      {issues.length > 0 && entries.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-bad">{issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>
      )}
      {msg && <p className="text-sm text-ok" role="status">{msg}</p>}

      <div className="sticky z-10 -mx-4 bg-base px-4 py-2" style={{ top: 'calc(53px + env(safe-area-inset-top))' }}>
        <div className="flex gap-1 rounded-lg bg-panel p-1" role="tablist">
          {tabs.map(([t, label]) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`flex-1 rounded-md py-2 text-sm font-semibold ${tab === t ? 'bg-raised text-ink' : 'text-muted'}`}>
              {label}{t === 'buy' && missingTotal > 0 ? <span className="ml-1 text-fin">{missingTotal}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {tab === 'deck' && (
        entries.length
          ? <DeckGrid entries={entries} cards={cards} missing={missingTotal ? missing : undefined} onCardTap={sheet.open} onChange={(e, d) => edit(changeQty(entries, e.cardId, e.zone, d))} onMove={(cid, from, to) => edit(moveZone(entries, cid, from, to))} />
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
  const counts = useMemo(() => { const m = new Map<string, number>(); for (const e of entries) if (e.zone !== 'consider') m.set(e.cardId, (m.get(e.cardId) ?? 0) + e.qty); return m }, [entries])
  const toggle = (c: string) => setF(p => ({ ...p, colours: p.colours.includes(c) ? p.colours.filter(x => x !== c) : [...p.colours, c] }))

  return (
    <div className="flex flex-col gap-3">
      <input type="search" placeholder="Name, number, trait or series (e.g. CB, Zeon, GD05-017)" value={f.text} onChange={e => { setF({ ...f, text: e.target.value }); setLimit(48) }} aria-label="Search cards" />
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
      <p className="text-xs text-muted">{results.length} cards. Pick how many copies under each card. Tap a card to read it.</p>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
        {results.slice(0, limit).map(c => <SearchTile key={c.id} card={c} rarity={f.rarity} n={counts.get(c.id) ?? 0} onInfo={onInfo} onAdd={onAdd} onSet={onSet} />)}
      </ul>
      {results.length > limit && <button className="btn-ghost self-center" onClick={() => setLimit(l => l + 48)}>Show more</button>}
    </div>
  )
}

interface TileProps { card: Card; rarity?: string; n: number; onInfo: (id: string) => void; onAdd: (cardId: string, zone: DeckEntry['zone'], delta: number) => void; onSet: (cardId: string, zone: DeckEntry['zone'], n: number) => void }

const SearchTile = memo(function SearchTile({ card: c, rarity, n, onInfo, onAdd, onSet }: TileProps) {
  const zone = zoneFor(c, c.id)
  return (
    <li>
      <button className="block w-full text-left" onClick={() => onInfo(c.id)} aria-label={`Details for ${c.name}`}>
        <CardImage cardId={c.id} card={c} src={artUrl(c, undefined, rarity)} qty={n || undefined} />
      </button>
      <p className="mt-1 truncate text-[11px] text-muted">{c.id}</p>
      <div className="mt-1 flex items-center justify-between rounded-md bg-panel">
        <button className="h-8 w-9 rounded-md text-lg text-muted hover:bg-raised hover:text-ink disabled:opacity-30" disabled={n === 0}
          onClick={() => onAdd(c.id, zone, -1)} aria-label={`Remove one ${c.id}`}>−</button>
        <span className={`font-display text-base font-bold tabular-nums ${n ? 'text-fin' : 'text-muted'}`} aria-label={`${n} in deck`}>{n}</span>
        <button className="h-8 w-9 rounded-md text-lg text-muted hover:bg-raised hover:text-ink" onClick={() => onAdd(c.id, zone, 1)} aria-label={`Add one ${c.id}`}>+</button>
      </div>
      <div className="mt-1 grid grid-cols-4 gap-0.5" role="group" aria-label={`Copies of ${c.id}`}>
        {[1, 2, 3, 4].map(q => (
          <button key={q} onClick={() => onSet(c.id, zone, n === q ? 0 : q)} aria-pressed={n === q} aria-label={`Set ${c.id} to ${q}`}
            className={`h-7 rounded text-xs font-semibold tabular-nums ${n === q ? 'bg-fin text-fin-ink' : 'bg-panel text-muted hover:text-ink'}`}>{q}</button>
        ))}
      </div>
    </li>
  )
})
