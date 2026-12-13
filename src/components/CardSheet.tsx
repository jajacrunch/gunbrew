import { useEffect, useRef, useState } from 'react'
import type { Card } from '../lib/types'
import { yuyuteiSearchUrl } from '../lib/extras'
import { CardImage, ColourPip } from './CardImage'
import { store } from '../data'
import type { CollectionItem } from '../lib/extras'
import { checkedAgo, priceOf, usePrices } from '../hooks/usePrices'
import { useFx } from '../hooks/useFx'
import { formatConverted } from '../lib/currency'
import { yen } from '../lib/buyList'

// splits 【Deploy】 / <Repair> keywords out of effect text so they can be styled
export function effectParts(text: string): { kw: boolean; t: string }[] {
  return text.split(/(【[^】]+】|<[^>]+>)/).filter(Boolean).map(t => ({ kw: /^(【|<)/.test(t), t }))
}

interface Props { cardId: string | null; card?: Card; qtyInDeck?: number; onClose: () => void; onAdd?: () => void; onRemove?: () => void; actions?: React.ReactNode; artCounts?: Record<string, number>; onArtCount?: (art: string, n: number) => void }

export function CardSheet({ cardId, card, qtyInDeck, onClose, onAdd, onRemove, actions, artCounts, onArtCount }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  // which version is shown big: '' is the normal art
  const [shown, setShown] = useState('')
  useEffect(() => { setShown('') }, [cardId])
  const inDeck = onArtCount && qtyInDeck ? qtyInDeck : 0
  const altCopies = Object.values(artCounts ?? {}).reduce((a, b) => a + b, 0)
  const copiesOf = (id: string) => (id ? artCounts?.[id] ?? 0 : inDeck - altCopies)
  const versions = card?.arts?.length ? [{ id: '', rarity: card.rarity ?? '', imageUrl: card.imageUrl }, ...card.arts] : []
  const shownArt = versions.find(v => v.id === shown)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (cardId && !d.open) d.showModal?.()
    if (!cardId && d.open) d.close?.()
  }, [cardId])

  const stats: [string, string | number | null | undefined][] = card
    ? [['Lv', card.level], ['Cost', card.cost], ['AP', card.ap], ['HP', card.hp]]
    : []

  return (
    <dialog ref={ref} onClose={onClose} onClick={e => { if (e.target === ref.current) onClose() }}
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/60 sm:m-auto sm:max-w-lg" aria-label={card?.name ?? cardId ?? 'Card'}>
      {cardId && (
        <div className="max-h-[88vh] overflow-y-auto rounded-t-2xl border-t border-line bg-panel p-4 pb-[calc(1rem+env(safe-area-inset-bottom)+var(--overlay-bottom,0px))] text-ink sm:rounded-2xl sm:border">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line sm:hidden" />
          <div className="flex gap-4">
            <div className="w-36 shrink-0 sm:w-44"><CardImage key={shown} cardId={cardId} card={card} src={shownArt?.imageUrl} /></div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">{cardId}</p>
              <h2 className="text-xl font-bold leading-tight">{card?.name ?? 'Unknown card'}</h2>
              <p className="mt-1 flex items-center gap-1.5 text-sm capitalize text-muted"><ColourPip colour={card?.colour ?? null} />{[card?.colour, card?.type].filter(Boolean).join(' ')}</p>
              {card?.trait && <p className="mt-0.5 text-xs text-muted">{card.trait}</p>}
              {card?.series && <p className="mt-0.5 text-xs text-muted">{card.series}</p>}
              <dl className="mt-3 grid grid-cols-4 gap-1 text-center">
                {stats.filter(([, v]) => v != null).map(([k, v]) => (
                  <div key={k}><dt className="text-[10px] text-muted">{k}</dt><dd className="font-display text-lg font-bold">{v}</dd></div>
                ))}
              </dl>
            </div>
          </div>
          {versions.length > 0 && (
            <div className="mt-4">
              <p className="mb-1.5 text-xs text-muted">{versions.length} versions{inDeck > 0 ? `. Choose which art each of your ${inDeck} copies uses.` : ''}</p>
              <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Card versions">
                {versions.map(v => (
                  <li key={v.id || 'base'} className="w-16 shrink-0">
                    <button className={`block w-full rounded-md ring-2 ${shown === v.id ? 'ring-fin' : 'ring-transparent'}`} onClick={() => setShown(v.id)} aria-label={`Show ${v.rarity || 'normal'} version`} aria-pressed={shown === v.id}>
                      <CardImage cardId={v.id || cardId} card={card} src={v.imageUrl} />
                    </button>
                    <p className="mt-0.5 text-center text-[11px] text-muted">{v.rarity}</p>
                    {inDeck > 0 && (v.id ? (
                      <div className="mt-0.5 flex items-center justify-between rounded-md bg-raised/60 text-sm">
                        <button className="h-7 w-6" onClick={() => onArtCount!(v.id, copiesOf(v.id) - 1)} disabled={!copiesOf(v.id)} aria-label={`One fewer ${v.rarity}`}>−</button>
                        <b className={copiesOf(v.id) ? 'text-fin' : 'text-muted'}>{copiesOf(v.id)}</b>
                        <button className="h-7 w-6" onClick={() => onArtCount!(v.id, copiesOf(v.id) + 1)} disabled={altCopies >= inDeck} aria-label={`One more ${v.rarity}`}>+</button>
                      </div>
                    ) : <p className="mt-0.5 h-7 text-center text-sm leading-7" aria-label="Normal copies">{copiesOf('')}</p>)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {card?.effect ? (
            <p className="mt-4 whitespace-pre-line text-sm leading-relaxed">
              {effectParts(card.effect).map((p, i) => p.kw ? <b key={i} className="font-semibold text-fin">{p.t}</b> : <span key={i}>{p.t}</span>)}
            </p>
          ) : <p className="mt-4 text-sm text-muted">No card text.</p>}
          {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
          {card && <ShopPrices card={card} />}
          <BuyListControl cardId={cardId} />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {onRemove && <button className="btn-ghost w-11" onClick={onRemove} aria-label="Remove one">−</button>}
            {qtyInDeck != null && <span className="w-10 text-center font-display text-lg font-bold tabular-nums">{qtyInDeck}</span>}
            {onAdd && <button className="btn-ghost w-11" onClick={onAdd} aria-label="Add one">+</button>}
            <a className="btn-ghost ml-auto" href={yuyuteiSearchUrl(cardId)} target="_blank" rel="noreferrer">YUYU-TEI</a>
            <button className="btn-primary" onClick={onClose}>Done</button>
          </div>
        </div>
      )}
    </dialog>
  )
}

// add single copies to the buy list from any card; they drop off as you mark them owned
function BuyListControl({ cardId }: { cardId: string }) {
  const [item, setItem] = useState<CollectionItem | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let live = true
    setItem(null)
    store.getCollection().then(c => { if (live) setItem(c[cardId] ?? { owned: 0, ordered: 0 }) }).catch(() => live && setError(true))
    return () => { live = false }
  }, [cardId])
  if (!item) return error ? null : <div className="mt-4 h-11" />
  const have = item.owned + item.ordered
  const extra = Math.max(0, (item.wanted ?? 0) - have)
  const set = (n: number) => {
    const next = { ...item, wanted: n > 0 ? have + n : 0 }
    setItem(next)
    store.setCollection(cardId, next).catch(() => setError(true))
  }
  return (
    <div className="mt-4 flex items-center gap-2 rounded-xl bg-raised/60 px-3 py-2">
      <p className="flex-1 text-sm">{extra ? <>On your buy list: <b className="text-fin">{extra}</b></> : <span className="text-muted">Want more copies?</span>}
        {error && <span className="block text-xs text-bad">Couldn't save. Try again.</span>}</p>
      {extra > 0 ? <>
        <button className="btn-ghost w-10 px-0" onClick={() => set(extra - 1)} aria-label="One fewer to buy">−</button>
        <button className="btn-ghost w-10 px-0" onClick={() => set(Math.min(extra + 1, 99 - have))} aria-label="One more to buy">+</button>
      </> : <button className="btn-ghost" onClick={() => set(1)}>Add to buy list</button>}
    </div>
  )
}

// YUYU-TEI prices for each version of the card
function ShopPrices({ card }: { card: Card }) {
  const shop = usePrices()
  const fx = useFx()
  const rows = [{ label: card.rarity || 'Normal', p: priceOf(shop, card) }, ...(card.arts ?? []).filter((a, i, all) => all.findIndex(b => b.rarity === a.rarity) === i).map(a => ({ label: a.rarity, p: priceOf(shop, card, a.rarity) }))]
    .filter(r => r.p)
  if (!rows.length) return null
  return (
    <div className="mt-4 rounded-xl bg-raised/60 px-3 py-2">
      <ul className="flex flex-col gap-1">
        {rows.map(r => (
          <li key={r.label} className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-muted">{r.label}{r.p!.versions > 1 ? ` (${r.p!.versions} versions)` : ''}</span>
            <span className="tabular-nums">{r.p!.versions > 1 ? 'from ' : ''}<b>{yen(r.p!.yen)}</b>
              {fx.currency !== 'none' && fx.rates && <span className="ml-1.5 text-xs text-muted">≈ {formatConverted(r.p!.yen, fx.currency, fx.rates)}</span>}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[11px] text-muted">YUYU-TEI, {checkedAgo(shop!.updated)}</p>
    </div>
  )
}
