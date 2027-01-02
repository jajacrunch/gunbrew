import { useRef, useState } from 'react'
import type { Card } from '../lib/types'
import { COLOUR_LETTER, useColourBlind } from '../lib/settings'
import { banLabel } from '../lib/banlist'

const PIP: Record<string, string> = { blue: 'bg-c-blue', green: 'bg-c-green', red: 'bg-c-red', white: 'bg-c-white', purple: 'bg-c-purple' }

export function ColourPip({ colour, size = 'h-2.5 w-2.5' }: { colour: string | null; size?: string }) {
  const blind = useColourBlind()
  if (!colour) return null
  // colour-blind mode: a bigger pip with the colour's letter
  if (blind) return <span className={`inline-grid h-[0.9375rem] w-[0.9375rem] shrink-0 place-items-center rounded-full font-display text-[0.625rem] font-bold leading-none ${colour === 'green' ? 'text-black' : 'text-white'} ${PIP[colour] ?? 'bg-muted'}`} style={colour === 'white' ? { color: 'var(--color-base)' } : undefined} title={colour} role="img" aria-label={colour}>{COLOUR_LETTER[colour]}</span>
  return <span className={`inline-block rounded-full ${size} ${PIP[colour] ?? 'bg-muted'}`} title={colour} aria-label={colour} />
}

export function ColourPips({ colours }: { colours: string[] }) {
  return <span className="inline-flex gap-1">{colours.map(c => <ColourPip key={c} colour={c} />)}</span>
}

interface Props { cardId: string; card?: Card; src?: string; qty?: number; dim?: boolean; className?: string }

// card art with a text fallback if the image can't load
export function CardImage({ cardId, card, src, qty, dim, className = '' }: Props) {
  const [failed, setFailed] = useState(false)
  const url = src ?? card?.imageUrl
  const ban = banLabel(cardId)
  return (
    <div className={`relative aspect-[63/88] overflow-hidden rounded-md bg-raised ${dim ? 'opacity-40' : ''} ${className}`}>
      {url && !failed ? (
        <img src={url} alt={card?.name ?? cardId} loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full flex-col justify-between p-1.5 text-[0.625rem] leading-tight">
          <span className="font-display text-muted">{cardId}</span>
          <span className="line-clamp-3">{card?.name ?? 'Unknown card'}</span>
          <ColourPip colour={card?.colour ?? null} />
        </div>
      )}
      {ban && (
        <span className={`absolute left-1 top-1 rounded px-1.5 text-[0.625rem] font-bold ${ban === 'Banned' ? 'bg-bad text-white' : 'bg-fin text-fin-ink'}`}>{ban}</span>
      )}
      {qty != null && (
        <span className="absolute bottom-1 right-1 min-w-6 rounded bg-base/90 px-1.5 text-center font-display text-sm font-bold text-fin">{qty}</span>
      )}
    </div>
  )
}

// a card picture you can tap to see full size
export function ZoomCard(props: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const url = props.src ?? props.card?.imageUrl
  const name = props.card?.name ?? props.cardId
  return (
    <>
      <button type="button" className="group relative block w-full rounded-md" onClick={e => { e.stopPropagation(); if (url) ref.current?.showModal?.() }} aria-label={`Show ${name} full size`}>
        <CardImage {...props} />
        {url && (
          <span className="pointer-events-none absolute bottom-1.5 right-1.5 grid h-7 w-7 place-items-center rounded-full bg-base/80 text-ink" aria-hidden>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5M11 8.5v5M8.5 11h5" /></svg>
          </span>
        )}
      </button>
      <dialog ref={ref} onClick={e => { e.stopPropagation(); ref.current?.close() }} onClose={e => e.stopPropagation()} onCancel={e => e.stopPropagation()} className="m-auto max-h-none max-w-none bg-transparent p-0 backdrop:bg-black/85" aria-label={`${name} full size`}>
        {url && <img src={url} alt={name} className="block max-h-[85vh] w-[min(94vw,calc(85vh*63/88))] rounded-xl object-contain" />}
        <p className="mt-3 text-center text-sm text-white/75">Tap anywhere to close</p>
      </dialog>
    </>
  )
}
