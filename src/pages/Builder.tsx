import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { CardImage, ColourPip } from '../components/CardImage'
import { DeckGrid } from '../components/DeckGrid'
import { Gauge } from '../components/Gauge'
import { StatsPanel } from '../components/StatsPanel'
import { ExportPanel } from '../components/ExportPanel'
import { ErrorNote } from '../components/Layout'
import { validateDeck, zoneCount } from '../lib/rules'
import { changeQty, filterCards, zoneFor, type CardFilter } from '../lib/deckEdit'
import { missingCards } from '../lib/stats'
import { CARD_TYPES, COLOURS, type Card, type DeckEntry, type Visibility } from '../lib/types'
import { VIS_LABEL } from './Decks'

type Tab = 'deck' | 'add' | 'stats' | 'export'

export function Builder() {
  const { id } = useParams()
  const nav = useNavigate()
  const cards = useCards()
  const [name, setName] = useState('New deck')
  const [visibility, setVisibility] = useState<Visibility>('friends')
  const [entries, setEntries] = useState<DeckEntry[]>([])
  const [slug, setSlug] = useState<string | null>(null)
  const [owned, setOwned] = useState<Map<string, number>>(new Map())
  const [tab, setTab] = useState<Tab>(id ? 'deck' : 'add')
  const [dirty, setDirty] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    store.getCollection().then(c => setOwned(new Map(Object.entries(c).map(([k, v]) => [k, v.owned])))).catch(() => {})
    if (!id) { setName('New deck'); setEntries([]); setSlug(null); setDirty(false); return }
    store.getDeck(id).then(d => {
      if (!d) { setError('Deck not found'); return }
      setName(d.name); setVisibility(d.visibility); setEntries(d.entries); setSlug(d.shareSlug); setDirty(false)
    }).catch(e => setError((e as Error).message))
  }, [id])

  const edit = (next: DeckEntry[]) => { setEntries(next); setDirty(true); setMsg(null) }
  const issues = useMemo(() => (cards ? validateDeck(entries, cards) : []), [entries, cards])
  const missing = useMemo(() => Object.fromEntries(missingCards(entries.filter(e => e.zone === 'main'), owned).map(e => [e.cardId, e.qty])), [entries, owned])
  const missingTotal = Object.values(missing).reduce((a, b) => a + b, 0)

  const save = async () => {
    setError(null)
    try {
      const d = await store.saveDeck({ id, name: name.trim() || 'Untitled deck', visibility, entries })
      setDirty(false); setSlug(d.shareSlug); setMsg('Saved')
      if (!id) nav(`/builder/${d.id}`, { replace: true })
    } catch (e) { setError((e as Error).message) }
  }
  const remove = async () => {
    if (!id || !confirm(`Delete "${name}"?`)) return
    await store.deleteDeck(id); nav('/decks')
  }
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setMsg(`${what} copied`) } catch { setMsg(`Couldn't copy. Here it is: ${text}`) }
  }

  if (!cards) return <p className="text-muted">Loading cards…</p>

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input value={name} onChange={e => { setName(e.target.value); setDirty(true) }} aria-label="Deck name" className="min-w-0 flex-1 font-display text-xl font-semibold" />
        <div className="flex gap-2">
        <select className="flex-1" value={visibility} onChange={e => { setVisibility(e.target.value as Visibility); setDirty(true) }} aria-label="Who can see this deck">
          {(Object.keys(VIS_LABEL) as Visibility[]).map(v => <option key={v} value={v}>{VIS_LABEL[v]}</option>)}
        </select>
        <button className={dirty || !id ? 'btn-primary' : 'btn-ghost text-muted'} onClick={save} disabled={!dirty && !!id}>{dirty || !id ? 'Save deck' : 'Saved'}</button>
        </div>
      </div>
      <ErrorNote error={error} />

      <div className="panel flex gap-4 p-3">
        <Gauge label="Main deck" value={zoneCount(entries, 'main')} max={50} />
        <Gauge label="Resources" value={zoneCount(entries, 'resource')} max={10} />
      </div>
      {issues.length > 0 && entries.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-bad">{issues.map((i, k) => <li key={k}>• {i.message}</li>)}</ul>
      )}
      {msg && <p className="text-sm text-ok" role="status">{msg}</p>}

      <div className="flex gap-1 rounded-lg bg-panel p-1" role="tablist">
        {(['deck', 'add', 'stats', 'export'] as Tab[]).map(t => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`flex-1 rounded-md py-2 text-sm font-semibold ${tab === t ? 'bg-raised text-ink' : 'text-muted'}`}>
            {t === 'deck' ? 'Deck' : t === 'add' ? 'Add cards' : t === 'stats' ? 'Stats' : 'Export'}
          </button>
        ))}
      </div>

      {tab === 'deck' && (
        entries.length ? (
          <>
            {missingTotal > 0 && <p className="text-sm text-muted">You're missing <b className="text-ink">{missingTotal}</b> cards for this deck. Check Collection for what's ordered.</p>}
            <DeckGrid entries={entries} cards={cards} missing={missing} onChange={(e, d) => edit(changeQty(entries, e.cardId, e.zone, d))} />
          </>
        ) : <p className="panel p-6 text-center text-muted">Empty deck. Open <b>Add cards</b> to search by name, number, colour or type.</p>
      )}
      {tab === 'add' && <CardSearch cards={cards} entries={entries} onAdd={(cid, z, d) => edit(changeQty(entries, cid, z, d))} />}
      {tab === 'stats' && <StatsPanel entries={entries} cards={cards} />}
      {tab === 'export' && (entries.length
        ? <ExportPanel name={name} entries={entries} cards={cards} shareLink={slug && visibility === 'public' ? `${location.origin}/d/${slug}` : null} />
        : <p className="panel p-6 text-center text-muted">Add cards before exporting.</p>)}

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        {slug && visibility === 'public' && <button className="btn-ghost" onClick={() => copy(`${location.origin}/d/${slug}`, 'Share link')}>Copy share link</button>}
        {id && <button className="btn-danger ml-auto" onClick={remove}>Delete deck</button>}
      </div>
    </div>
  )
}

function CardSearch({ cards, entries, onAdd }: { cards: Map<string, Card>; entries: DeckEntry[]; onAdd: (cardId: string, zone: DeckEntry['zone'], delta: number) => void }) {
  const [f, setF] = useState<CardFilter>({ text: '', colours: [], type: '', cost: '' })
  const [limit, setLimit] = useState(48)
  const all = useMemo(() => [...cards.values()], [cards])
  const results = useMemo(() => filterCards(all, f), [all, f])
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
      </div>
      <p className="text-xs text-muted">{results.length} cards. Tap a card to add it.</p>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
        {results.slice(0, limit).map(c => {
          const n = inDeck(c.id)
          return (
            <li key={c.id}>
              <button className="block w-full text-left" onClick={() => onAdd(c.id, zoneFor(c, c.id), 1)} aria-label={`Add ${c.name} ${c.id}`}>
                <CardImage cardId={c.id} card={c} qty={n || undefined} />
              </button>
              <div className="mt-1 flex items-center justify-between gap-1">
                <span className="truncate text-[11px] text-muted">{c.id}</span>
                {n > 0 && <button className="btn-ghost px-2 py-0.5 text-xs" onClick={() => onAdd(c.id, zoneFor(c, c.id), -1)} aria-label={`Remove one ${c.id}`}>−</button>}
              </div>
            </li>
          )
        })}
      </ul>
      {results.length > limit && <button className="btn-ghost self-center" onClick={() => setLimit(l => l + 48)}>Show more</button>}
    </div>
  )
}
