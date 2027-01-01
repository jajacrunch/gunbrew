// Card faces for the battle table: card art (with a colour fallback when the image can't load) and card backs.
import { useState } from 'react'
import type { Card } from '../lib/types'

const FACE: Record<string, string> = {
  blue: 'linear-gradient(160deg,#16306e,#2f5fd0)', green: 'linear-gradient(160deg,#0f4a2e,#2c8d55)', red: 'linear-gradient(160deg,#5a1a14,#b8402f)',
  white: 'linear-gradient(160deg,#4a463c,#9a9282)', purple: 'linear-gradient(160deg,#341c63,#7a4fc4)',
}

// ---------- card faces ----------
export function Art({ card, cardId }: { card?: Card; cardId: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className="absolute inset-0 overflow-hidden rounded-[inherit]" style={{ background: FACE[card?.colour ?? 'white'] ?? FACE.white }}>
      {card?.imageUrl && !failed
        ? <img src={card.imageUrl} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-cover" draggable={false} />
        : <span className="absolute inset-x-1 top-1/3 text-center text-[9px] font-semibold leading-tight text-white/85">{card?.name ?? cardId}</span>}
    </span>
  )
}

// a close crop of a card's art, for the pilot sitting in a unit
export function Portrait({ card, cardId }: { card?: Card; cardId: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className="absolute inset-0 overflow-hidden rounded-[inherit]" style={{ background: FACE[card?.colour ?? 'white'] ?? FACE.white }}>
      {card?.imageUrl && !failed
        ? <img src={card.imageUrl} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className="absolute left-1/2 top-[-14%] w-[185%] max-w-none -translate-x-1/2" draggable={false} />
        : <span className="absolute inset-0 grid place-items-center text-[8px] font-bold text-white/90">{(card?.name ?? cardId).slice(0, 2)}</span>}
    </span>
  )
}

export function Back({ className = '' }: { className?: string }) {
  return <span className={`gb-back relative block aspect-[63/88] rounded-[5px] ${className}`} aria-hidden />
}

