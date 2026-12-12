import { useEffect, useMemo, useState } from 'react'
import { getLastDeck, setLastDeck, useAutosave } from '../hooks/useAutosave'
import { useNavigate, useParams } from 'react-router-dom'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { CardImage, ColourPip } from '../components/CardImage'
import { DeckGrid } from '../components/DeckGrid'
import { Gauge } from '../components/Gauge'
import { StatsPanel } from '../components/StatsPanel'
import { ExportPanel } from '../components/ExportPanel'
import { BuyPanel } from '../components/BuyPanel'
import { ImportBox } from '../components/ImportBox'
import { SetPicker, useSetSelection } from '../components/SetPicker'
import { DeckBanner } from '../components/DeckBanner'
import { useCardSheet } from '../hooks/useCardSheet'
import { ErrorNote } from '../components/Layout'
import { validateDeck, zoneCount } from '../lib/rules'
import { changeQty, coverCard, filterCards, setQty, zoneFor, type CardFilter } from '../lib/deckEdit'
import { missingCards } from '../lib/stats'
import { CARD_TYPES, COLOURS, type Card, type DeckEntry, type Visibility } from '../lib/types'
import { VIS_LABEL } from './Decks'

type Tab = 'deck' | 'add' | 'stats' | 'buy' | 'export'

// /builder opens the deck you were last working on
export function BuilderEntry() {
  const nav = useNavigate()
  useEffect(() => {
    const last = getLastDeck()
    if (!last) { nav('/builder/new', { replace: true }); return }
    store.getDeck(last).then(d => nav(d ? `/builder/${d.id}` : '/builder/new', { replace: true })).catch(() => nav('/builder/new', { replace: true }))
  }, [nav])
  return <p className="text-muted">Loading…</p>
}

export function Builder() {
  const { id: routeId } = useParams()
  const isNew = !routeId || routeId === 'new'
  const nav = useNavigate()
  const cards = useCards()
  const [name, setName] = useState('New deck')
  const [visibility, setVisibility] = useState<Visibility>('friends')
  const [entries, setEntries] = useState<DeckEntry[]>([])
  const [slug, setSlug] = useState<string | null>(null)
  const [owned, setOwned] = useState<Map<string, number>>(new Map())
  const [tab, setTab] = useState<Tab>(isNew ? 'add' : 'deck')
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const auto = useAutosave(isNew ? undefined : routeId, d => {
    setSlug(d.shareSlug)
    // swap the address without reloading the page
    window.history.replaceState(window.history.state, '', `/builder/${d.id}`)
  })

  const loadOwned = () => store.getCollection().then(c => setOwned(new Map(Object.entries(c).map(([k, v]) => [k, v.owned])))).catch(() => {})
  useEffect(() => {
    loadOwned()
    if (isNew) return
    store.getDeck(routeId!).then(d => {
      if (!d) { setError('Deck not found'); setLastDeck(null); return }
      setName(d.name); setVisibility(d.visibility); setEntries(d.entries); setSlug(d.shareSlug); setLastDeck(d.id)
    }).catch(e => setError((e as Error).message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const update = (patch: Partial<{ name: string; visibility: Visibility; entries: DeckEntry[] }>) => {
    const next = { name, visibility, entries, ...patch }
    if (patch.name !== undefined) setName(patch.name)
    if (patch.visibility) setVisibility(patch.visibility)
    if (patch.entries) setEntries(patch.entries)
    setMsg(null)
    auto.change(next)
  }
  const edit = (next: DeckEntry[]) => update({ entries: next })
  const issues = useMemo(() => (cards ? validateDeck(entries, cards) : []), [entries, cards])
  const missing = useMemo(() => Object.fromEntries(missingCards(entries.filter(e => e.zone === 'main'), owned).map(e => [e.cardId, e.qty])), [entries, owned])
  const missingTotal = Object.values(missing).reduce((a, b) => a + b, 0)
  const sheet = useCardSheet(cards, { entries, set: edit })

  const remove = async () => {
    const id = auto.deckId()
    if (!id) { nav('/decks'); return }
    if (!confirm(`Delete "${name}"?`)) return
    await store.deleteDeck(id); setLastDeck(null); nav('/decks')
  }
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setMsg(`${what} copied`) } catch { setMsg(`Couldn't copy. Here it is: ${text}`) }
  }

  if (!cards) return <p className="text-muted">Loading cards…</p>
  const cover = coverCard(entries, cards)
  const statusText = auto.status === 'saving' ? 'Saving…' : auto.status === 'saved' ? 'Saved' : auto.status === 'error' ? 'Not saved' : isNew ? 'Saves as you go' : 'Saved'

  return (
    <div className="flex flex-col gap-4">
      <DeckBanner card={cover ? cards.get(cover) : undefined} className="h-32 sm:h-40">
        <label className="group flex items-center gap-2 rounded-lg border border-dashed border-ink/35 bg-base/40 px-2.5 py-1.5 focus-within:border-solid focus-within:border-fin">
          <input value={name} onChange={e => update({ name: e.target.value })} onFocus={e => { if (name === 'New deck') e.currentTarget.select() }}
            aria-label="Deck name" className="min-w-0 flex-1 border-0 bg-transparent px-0 py-0 font-display text-2xl font-bold focus:ring-0" />
          <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-muted group-focus-within:text-fin" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
          </svg>
        </label>
      </DeckBanner>
      <div className="flex items-center gap-2">
        <select className="flex-1" value={visibility} onChange={e => update({ visibility: e.target.value as Visibility })} aria-label="Who can see this deck">
          {(Object.keys(VIS_LABEL) as Visibility[]).map(v => <option key={v} value={v}>Visible to: {VIS_LABEL[v]}</option>)}
        </select>
        <span className={`w-28 text-right text-sm ${auto.status === 'error' ? 'text-bad' : 'text-muted'}`} role="status">{statusText}</span>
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

      <div className="sticky z-10 -mx-4 bg-base/95 px-4 py-2 backdrop-blur" style={{ top: 'calc(57px + env(safe-area-inset-top))' }}>
        <div className="flex gap-1 rounded-lg bg-panel p-1" role="tablist">
          {TABS.map(([t, label]) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`flex-1 rounded-md py-2 text-sm font-semibold ${tab === t ? 'bg-raised text-ink' : 'text-muted'}`}>
              {label}{t === 'buy' && missingTotal > 0 ? <span className="ml-1 text-fin">{missingTotal}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {tab === 'deck' && (
        entries.length
          ? <DeckGrid entries={entries} cards={cards} missing={missing} onCardTap={sheet.open} onChange={(e, d) => edit(changeQty(entries, e.cardId, e.zone, d))} />
          : <p className="py-10 text-center text-muted">Empty deck. Open <b className="text-ink">Add</b> to search by name, number, colour or type.</p>
      )}
      {tab === 'add' && <ImportBox entries={entries} onApply={(next, m) => { edit(next); setMsg(m) }} onCollectionChange={loadOwned} />}
      {tab === 'add' && <CardSearch cards={cards} entries={entries} onInfo={sheet.open} onAdd={(cid, z, d) => edit(changeQty(entries, cid, z, d))} onSet={(cid, z, n) => edit(setQty(entries, cid, z, n))} />}
      {tab === 'stats' && <StatsPanel entries={entries} cards={cards} />}
      {tab === 'buy' && (entries.length ? <BuyPanel deckName={name} entries={entries} cards={cards} onCardTap={sheet.open} onCollectionChange={loadOwned} /> : <p className="py-10 text-center text-muted">Add cards to see what you need to buy.</p>)}
      {tab === 'export' && (entries.length
        ? <ExportPanel name={name} entries={entries} cards={cards} shareLink={slug && visibility === 'public' ? `${location.origin}/d/${slug}` : null} />
        : <p className="py-10 text-center text-muted">Add cards before exporting.</p>)}

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        {slug && visibility === 'public' && <button className="btn-ghost" onClick={() => copy(`${location.origin}/d/${slug}`, 'Share link')}>Copy share link</button>}
        {slug && <button className="btn-danger ml-auto" onClick={remove}>Delete deck</button>}
      </div>
      {sheet.sheet}
    </div>
  )
}

const TABS: [Tab, string][] = [['deck', 'Deck'], ['add', 'Add'], ['stats', 'Stats'], ['buy', 'Buy'], ['export', 'Export']]

function CardSearch({ cards, entries, onAdd, onSet, onInfo }: { cards: Map<string, Card>; entries: DeckEntry[]; onInfo: (id: string) => void; onAdd: (cardId: string, zone: DeckEntry['zone'], delta: number) => void; onSet: (cardId: string, zone: DeckEntry['zone'], n: number) => void }) {
  const [f, setF] = useState<CardFilter>({ text: '', colours: [], type: '', cost: '' })
  const [limit, setLimit] = useState(48)
  const [sets, setSets] = useSetSelection()
  const all = useMemo(() => [...cards.values()], [cards])
  const results = useMemo(() => filterCards(all, { ...f, sets }), [all, f, sets])
  const inDeck = (id: string) => entries.filter(e => e.cardId === id).reduce((n, e) => n + e.qty, 0)
  const toggle = (c: string) => setF(p => ({ ...p, colours: p.colours.includes(c) ? p.colours.filter(x => x !== c) : [...p.colours, c] }))

  return (
    <div className="flex flex-col gap-3">
      <input type="search" placeholder="Search name or number (e.g. Nu Gundam, GD05-017)" value={f.text} onChange={e => { setF({ ...f, text: e.target.value }); setLimit(48) }} aria-label="Search cards" />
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
        <SetPicker selected={sets} onChange={s => { setSets(s); setLimit(48) }} />
      </div>
      <p className="text-xs text-muted">{results.length} cards. Pick how many copies under each card. Tap a card to read it.</p>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
        {results.slice(0, limit).map(c => {
          const n = inDeck(c.id)
          const zone = zoneFor(c, c.id)
          return (
            <li key={c.id}>
              <button className="block w-full text-left" onClick={() => onInfo(c.id)} aria-label={`Details for ${c.name}`}>
                <CardImage cardId={c.id} card={c} qty={n || undefined} />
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
        })}
      </ul>
      {results.length > limit && <button className="btn-ghost self-center" onClick={() => setLimit(l => l + 48)}>Show more</button>}
    </div>
  )
}
