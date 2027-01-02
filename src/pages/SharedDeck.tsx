import { Link, useNavigate, useParams } from 'react-router-dom'
import { store } from '../data'
import { useCards } from '../hooks/useCards'
import { useLoad } from '../hooks/useLoad'
import { DeckGrid } from '../components/DeckGrid'
import { ExportPanel } from '../components/ExportPanel'
import { ownedCounts } from '../lib/ownership'
import { useCardSheet } from '../hooks/useCardSheet'
import { ColourPips } from '../components/CardImage'
import { deckColours } from '../lib/rules'

export function SharedDeck() {
  const { slug = '' } = useParams()
  const nav = useNavigate()
  const cards = useCards()
  const sheet = useCardSheet(cards)
  const { data, error } = useLoad(async () => ({ deck: await store.getDeckBySlug(slug), me: await store.me().catch(() => null) }), [slug])

  // signed out, this just stays empty
  const col = useLoad(() => store.getCollection())

  const copy = async () => {
    if (!data?.deck) return
    const d = await store.saveDeck({ name: `${data.deck.name} copy`, visibility: 'private', entries: data.deck.entries, status: 'wishlist' })
    nav(`/decks/${d.id}`)
  }

  return (
    <div className="mx-auto max-w-5xl px-4" style={{ paddingTop: 'calc(1.25rem + env(safe-area-inset-top))', paddingBottom: 'calc(1.5rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
      <Link to="/decks" className="mb-4 inline-flex items-center gap-2 font-display font-bold"><img src="/logo-96.png" alt="" className="h-7 w-7 rounded-md" /> Gunbrew</Link>
      {error && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-bad">{error}</p>
          <Link to="/decks" className="btn-primary min-h-11">Go to Gunbrew</Link>
        </div>
      )}
      {!data || !cards ? <p className="text-muted">Loading…</p> : !data.deck ? (
        <p className="panel p-6 text-center text-muted">This deck is private, or the link is wrong.</p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold">{data.deck.name}</h1>
              <ColourPips colours={deckColours(data.deck.entries, cards)} />
            </div>
            {data.me && data.deck.ownerId !== data.me.id && <button className="btn-primary" onClick={copy}>Save to Want to build</button>}
            {data.me && data.deck.ownerId === data.me.id && <Link className="btn-ghost" to={`/decks/${data.deck.id}`}>Edit deck</Link>}
          </div>
          <DeckGrid entries={data.deck.entries} cards={cards} have={ownedCounts(col.data)} onCardTap={sheet.open} />
          {sheet.sheet}
          <div className="mt-5"><ExportPanel name={data.deck.name} entries={data.deck.entries} cards={cards} shareLink={location.href} /></div>
        </>
      )}
    </div>
  )
}
