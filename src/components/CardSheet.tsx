import { useEffect, useRef, useState } from 'react'
import type { Card } from '../lib/types'
import { yuyuteiSearchUrl } from '../lib/extras'
import { CardImage, ColourPip } from './CardImage'

// splits 【Deploy】 / <Repair> keywords out of effect text so they can be styled
export function effectParts(text: string): { kw: boolean; t: string }[] {
  return text.split(/(【[^】]+】|<[^>]+>)/).filter(Boolean).map(t => ({ kw: /^(【|<)/.test(t), t }))
}

interface Props { cardId: string | null; card?: Card; qtyInDeck?: number; onClose: () => void; onAdd?: () => void; onRemove?: () => void; actions?: React.ReactNode; art?: string; onPickArt?: (art: string | undefined) => void }

export function CardSheet({ cardId, card, qtyInDeck, onClose, onAdd, onRemove, actions, art, onPickArt }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  // which version is shown big: '' is the normal art
  const [shown, setShown] = useState(art ?? '')
  useEffect(() => { setShown(art ?? '') }, [cardId, art])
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
              <p className="mb-1.5 text-xs text-muted">{versions.length} versions</p>
              <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Card versions">
                {versions.map(v => (
                  <li key={v.id || 'base'} className="w-16 shrink-0">
                    <button className={`block w-full rounded-md ring-2 ${shown === v.id ? 'ring-fin' : 'ring-transparent'}`} onClick={() => setShown(v.id)} aria-label={`Show ${v.rarity || 'normal'} version`} aria-pressed={shown === v.id}>
                      <CardImage cardId={v.id || cardId} card={card} src={v.imageUrl} />
                    </button>
                    <p className="mt-0.5 text-center text-[11px] text-muted">{v.rarity}{art === v.id || (!art && !v.id && onPickArt) ? ' ✓' : ''}</p>
                  </li>
                ))}
              </ul>
              {onPickArt && shown !== (art ?? '') && (
                <button className="btn-ghost mt-2" onClick={() => onPickArt(shown || undefined)}>Use this art in the deck</button>
              )}
            </div>
          )}
          {card?.effect ? (
            <p className="mt-4 whitespace-pre-line text-sm leading-relaxed">
              {effectParts(card.effect).map((p, i) => p.kw ? <b key={i} className="font-semibold text-fin">{p.t}</b> : <span key={i}>{p.t}</span>)}
            </p>
          ) : <p className="mt-4 text-sm text-muted">No card text.</p>}
          {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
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
