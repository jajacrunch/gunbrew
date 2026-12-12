import type { Card } from '../lib/types'

// wide crop of a card's art, faded into the page
export function DeckBanner({ card, className = 'h-28', children }: { card?: Card; className?: string; children?: React.ReactNode }) {
  return (
    <div className={`relative overflow-hidden rounded-xl bg-raised ${className}`}>
      {card?.imageUrl && <img src={card.imageUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full scale-110 object-cover object-[50%_22%]" onError={e => { e.currentTarget.style.display = 'none' }} />}
      <div className="absolute inset-0 bg-gradient-to-t from-base via-base/70 to-base/10" />
      <div className="relative flex h-full flex-col justify-end p-3">{children}</div>
    </div>
  )
}
