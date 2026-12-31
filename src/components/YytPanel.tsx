import { Link } from 'react-router-dom'
import { useYyt } from '../hooks/useYyt'
import { inStock, isPromo, yytSearchUrl } from '../lib/yuyutei'

const ago = (iso: string) => {
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86400000)
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`
}

// YUYU-TEI prices for one card; the version on screen (normal or parallel) comes first
export function YytPanel({ cardId, parallel }: { cardId: string; parallel: boolean }) {
  const { data } = useYyt()
  if (!data) return null
  const row = data.byCard.get(cardId)
  if (!row || row.listings.length === 0) {
    return (
      <p className="mt-4 text-xs text-muted">
        No YUYU-TEI price yet. <Link to="/yyt" className="text-fin underline-offset-2 hover:underline">Get prices</Link>
      </p>
    )
  }
  const list = [...row.listings].sort((a, b) => Number(b.parallel === parallel) - Number(a.parallel === parallel) || Number(isPromo(a)) - Number(isPromo(b)) || a.priceYen - b.priceYen)
  return (
    <section className="mt-4 rounded-xl border border-line bg-base p-3" aria-label="YUYU-TEI prices">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-sm font-semibold">YUYU-TEI</h3>
        <span className="text-[11px] text-muted">updated {ago(row.fetchedAt)}</span>
      </div>
      <ul className="flex flex-col gap-1.5 text-sm">
        {list.slice(0, 6).map((l, i) => (
          <li key={i} className={`flex items-center gap-2 ${inStock(l) ? '' : 'opacity-50'}`}>
            <span className="w-10 shrink-0 font-display text-xs font-bold text-muted">{l.rarity}</span>
            <span className="min-w-0 flex-1 truncate text-[13px]">{l.parallel ? 'Parallel' : isPromo(l) ? 'Promo' : 'Normal'}{isPromo(l) && <span className="text-muted"> · {l.name}</span>}</span>
            <span className="text-xs text-muted">{l.stock === 'out' || l.stock === 0 ? 'Sold out' : typeof l.stock === 'number' ? `${l.stock} left` : ''}</span>
            <b className="w-16 text-right font-display tabular-nums">¥{l.priceYen.toLocaleString()}</b>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex justify-between text-xs">
        <a href={yytSearchUrl(cardId)} target="_blank" rel="noreferrer" className="text-c-blue underline-offset-2 hover:underline">Open on YUYU-TEI</a>
        <Link to="/yyt" className="text-muted underline-offset-2 hover:underline">Update prices</Link>
      </div>
    </section>
  )
}
