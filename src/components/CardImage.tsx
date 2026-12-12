import { useState } from 'react'
import type { Card } from '../lib/types'

const PIP: Record<string, string> = { blue: 'bg-c-blue', green: 'bg-c-green', red: 'bg-c-red', white: 'bg-c-white', purple: 'bg-c-purple' }

export function ColourPip({ colour, size = 'h-2.5 w-2.5' }: { colour: string | null; size?: string }) {
  if (!colour) return null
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
  return (
    <div className={`relative aspect-[63/88] overflow-hidden rounded-md bg-raised ${dim ? 'opacity-40' : ''} ${className}`}>
      {url && !failed ? (
        <img src={url} alt={card?.name ?? cardId} loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full flex-col justify-between p-1.5 text-[10px] leading-tight">
          <span className="font-display text-muted">{cardId}</span>
          <span className="line-clamp-3">{card?.name ?? 'Unknown card'}</span>
          <ColourPip colour={card?.colour ?? null} />
        </div>
      )}
      {qty != null && (
        <span className="absolute bottom-1 right-1 min-w-6 rounded bg-base/90 px-1.5 text-center font-display text-sm font-bold text-fin">{qty}</span>
      )}
    </div>
  )
}
