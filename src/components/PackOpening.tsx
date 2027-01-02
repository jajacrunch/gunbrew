import { useEffect, useMemo, useRef, useState } from 'react'
import { useBottomSheet } from '../hooks/useBottomSheet'
import { isShiny, openPack, packPool, PACK_SIZE } from '../lib/pack'
import { artUrl } from '../lib/deckEdit'
import type { CardSet } from '../lib/cardMap'
import type { CollectionItem } from '../lib/extras'
import type { Card } from '../lib/types'
import { CardImage } from './CardImage'
import { loadSets } from './SetPicker'

interface Props {
  open: boolean
  onClose: () => void
  cards: Map<string, Card>
  collection: Record<string, CollectionItem>
  onAdd: (items: [string, CollectionItem][]) => Promise<void>
}

// full-screen pack opening; mounts fresh each time it's opened
export function PackOpening(props: Props) {
  useBottomSheet(props.open, props.onClose) // freezes the page, back gesture closes
  return props.open ? <Screen {...props} /> : null
}

const GROUPS: [CardSet['group'], string][] = [['booster', 'Boosters'], ['starter', 'Starter decks'], ['extra', 'Extra']]
const RARITY: Record<string, string> = { C: 'Common', 'C+': 'Common+', U: 'Uncommon', R: 'Rare', LR: 'Legend Rare' }

type Stage = 'pick' | 'sealed' | 'tearing' | 'reveal' | 'done'

// one card, with gold glow and shimmer if it's rare
function Face({ card }: { card: Card }) {
  const shiny = isShiny(card)
  return (
    <div className={`relative rounded-md ${shiny ? 'foil' : ''}`}>
      <CardImage cardId={card.id} card={card} src={artUrl(card)} />
      {shiny && <span className="absolute inset-0 overflow-hidden rounded-md" aria-hidden><span className="foil-sweep" /></span>}
    </div>
  )
}

function Back() {
  return (
    <div className="card-back h-full w-full" aria-hidden>
      <img src="/logo-96.png" alt="" className="w-2/5 rounded-lg" />
    </div>
  )
}

function Screen({ onClose, cards, collection, onAdd }: Props) {
  const [sets, setSets] = useState<CardSet[] | null>(null)
  const [set, setSet] = useState<CardSet | null>(null)
  const [stage, setStage] = useState<Stage>('pick')
  const [pack, setPack] = useState<Card[]>([])
  const [shown, setShown] = useState(0)
  const [saving, setSaving] = useState<'no' | 'busy' | 'done'>('no')
  const [error, setError] = useState<string | null>(null)
  // new counts are worked out once per pack, so a retry can't add twice
  const pending = useRef<[string, CollectionItem][] | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => { loadSets().then(setSets) }, [])
  useEffect(() => { box.current?.focus() }, [])
  useEffect(() => {
    if (stage !== 'tearing') return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const t = window.setTimeout(() => setStage('reveal'), still ? 0 : 560)
    return () => window.clearTimeout(t)
  }, [stage])

  const openable = useMemo(() => (sets ?? []).filter(s => packPool(cards, s.code).length >= PACK_SIZE), [sets, cards])

  const start = (s: CardSet) => {
    setSet(s); setPack(openPack(packPool(cards, s.code))); setShown(0); setSaving('no'); setError(null)
    pending.current = null
    setStage('sealed')
  }

  const add = async () => {
    if (!pending.current) {
      const counts = new Map<string, number>()
      for (const c of pack) counts.set(c.id, (counts.get(c.id) ?? 0) + 1)
      pending.current = [...counts].map(([id, n]) => {
        const item = collection[id] ?? { owned: 0, ordered: 0 }
        return [id, { ...item, owned: item.owned + n }]
      })
    }
    setSaving('busy'); setError(null)
    try { await onAdd(pending.current); setSaving('done') }
    catch (e) { setError((e as Error).message); setSaving('no') }
  }

  const current = pack[shown - 1]
  const next = () => setShown(n => Math.min(pack.length, n + 1))
  const name = set ? (set.name === set.code ? set.code : `${set.code} · ${set.name}`) : ''

  return (
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Open a pack" onKeyDown={e => e.key === 'Escape' && saving !== 'busy' && onClose()}
      className="fixed inset-0 z-50 flex flex-col bg-base outline-none"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px))' }}>
      <div className="mx-auto flex w-full max-w-md items-center justify-between gap-3 px-4 py-2">
        <h2 className="truncate text-lg font-bold">{stage === 'pick' ? 'Pick a set' : name}</h2>
        <button className="btn-ghost h-11 w-11 shrink-0 p-0 text-xl disabled:opacity-40" onClick={onClose} disabled={saving === 'busy'} aria-label="Close">×</button>
      </div>

      {stage === 'pick' && (
        <div className="mx-auto w-full max-w-md flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          {!sets && <p className="text-muted">Loading sets…</p>}
          {sets && !openable.length && <p className="text-muted">No sets to open right now. Check your connection and try again.</p>}
          {GROUPS.map(([g, title]) => {
            const list = openable.filter(s => s.group === g)
            return list.length > 0 && (
              <div key={g} className="mb-4">
                <p className="mb-1.5 text-xs text-muted">{title}</p>
                <div className="grid grid-cols-2 gap-2">
                  {list.map(s => (
                    <button key={s.code} className="panel min-h-14 px-3 py-2 text-left hover:border-fin" onClick={() => start(s)}>
                      <b className="block font-display text-fin">{s.code}</b>
                      {s.name !== s.code && <span className="block truncate text-xs text-muted">{s.name}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {(stage === 'sealed' || stage === 'tearing') && set && (
        <button className="flex flex-1 flex-col items-center justify-center gap-6" onClick={() => setStage('tearing')} aria-label="Tear open the pack">
          <span className={`pack block ${stage === 'tearing' ? 'tearing' : ''}`}>
            <span className="pack-top block" />
            <span className="pack-body flex flex-col items-center justify-center gap-3 px-3">
              <img src="/logo-96.png" alt="" className="h-16 w-16 rounded-xl" />
              <span className="font-display text-3xl font-bold text-fin">{set.code}</span>
              {set.name !== set.code && <span className="text-center text-sm">{set.name}</span>}
              <span className="text-xs text-muted">{PACK_SIZE} cards</span>
            </span>
          </span>
          <span className="text-sm text-muted">Tap to tear it open</span>
        </button>
      )}

      {stage === 'reveal' && (
        <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col items-center px-4">
          <button className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-4" onClick={shown < pack.length ? next : () => setStage('done')}
            aria-label={shown < pack.length ? 'Reveal next card' : 'See the whole pack'}>
            <span className="flip block w-[min(62vw,240px,34vh)]">
              {current ? (
                <span key={shown} className="flip-inner turning block">
                  <span className="flip-front block"><Face card={current} /></span>
                  <span className="flip-back block"><Back /></span>
                </span>
              ) : <span className="block aspect-[63/88]"><Back /></span>}
            </span>
            <span className="min-h-11 text-center" aria-live="polite">
              {current ? <>
                <span className="block font-semibold">{current.name}</span>
                <span className={`block text-xs ${isShiny(current) ? 'font-bold text-fin' : 'text-muted'}`}>{RARITY[current.rarity ?? ''] ?? current.rarity} · {current.id}</span>
              </> : <span className="text-sm text-muted">Tap the card to flip it</span>}
            </span>
          </button>
          <ul className="grid w-full grid-cols-12 gap-1" aria-label={`${shown} of ${pack.length} revealed`}>
            {pack.map((c, i) => (
              <li key={i} className={`aspect-[63/88] rounded-sm ${i >= shown ? 'bg-raised' : isShiny(c) ? 'bg-fin' : 'bg-muted'}`} />
            ))}
          </ul>
          <div className="grid w-full grid-cols-2 gap-2 py-3">
            <button className="btn-ghost min-h-12" onClick={() => setStage('done')}>Reveal all</button>
            <button className="btn-primary min-h-12" onClick={shown < pack.length ? next : () => setStage('done')}>
              {shown < pack.length ? `Reveal ${shown + 1} of ${pack.length}` : 'See the pack'}
            </button>
          </div>
        </div>
      )}

      {stage === 'done' && set && <>
        <div className="mx-auto w-full max-w-md flex-1 overflow-y-auto overscroll-contain px-4 py-2">
          <ul className="grid grid-cols-3 gap-3 min-[360px]:grid-cols-4">
            {pack.map((c, i) => (
              <li key={i} className="deal-in" style={{ animationDelay: `${i * 40}ms` }}>
                <Face card={c} />
                <p className={`mt-1 text-center text-[11px] ${isShiny(c) ? 'font-bold text-fin' : 'text-muted'}`}>
                  {c.rarity}{!collection[c.id]?.owned && saving === 'no' && <span className="ml-1 text-ok">New</span>}
                </p>
              </li>
            ))}
          </ul>
        </div>
        <div className="mx-auto w-full max-w-md px-4 pb-3 pt-2">
          {error && <p role="alert" className="mb-2 text-sm text-bad">Couldn't save: {error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-primary min-h-12" disabled={saving !== 'no'} onClick={add}>
              {saving === 'done' ? 'Added ✓' : saving === 'busy' ? 'Adding…' : 'Add to collection'}
            </button>
            <button className="btn-ghost min-h-12" disabled={saving === 'busy'} onClick={() => start(set)}>Open another</button>
          </div>
          <button className="mt-1 min-h-11 w-full text-sm text-muted" disabled={saving === 'busy'} onClick={() => setStage('pick')}>Change set</button>
        </div>
      </>}
    </div>
  )
}
