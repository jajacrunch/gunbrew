import { useEffect, useRef, useState } from 'react'

const SEEN = 'gcg:tourSeen'
export const openTutorial = () => window.dispatchEvent(new Event('gcg:tour'))
const seen = () => { try { return localStorage.getItem(SEEN) === '1' } catch { return true } }
const markSeen = () => { try { localStorage.setItem(SEEN, '1') } catch { /* ignore */ } }

interface Step { title: string; icon: string; lines: string[] }

// one screen per area of the app
export const STEPS: Step[] = [
  { title: 'Welcome to Gunbrew', icon: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z', lines: [
    'Build decks, track your cards, see what is winning and log your matches.',
    'This quick tour shows every feature. You can open it again from your Profile.'] },
  { title: 'Decks', icon: 'M4 6h12v14H4zM8 3h12v14', lines: [
    'My decks are decks you have. Cards you add to them count as owned. Want to build holds decks you are working towards.',
    'Tap New deck, or Import to paste a list from ExBurst, Limitless, Egman or DeckPlanet.',
    'Tap a deck to open it. Use ‹ Decks at the top to go back.'] },
  { title: 'Adding cards', icon: 'M12 5v14M5 12h14', lines: [
    'In a deck, open Add. Use − and + under a card, or tap 1 2 3 4 to set the copies in one go.',
    'Tap a card picture to read its text, level, AP and HP.',
    'Cards with alt art (LR+, LR++, R+ and more) show every version. In a deck, use − and + under each one to choose how many copies use that art. Search them with the Rarity filter.',
    'Everything saves by itself. Look for “Saved” at the top.'] },
  { title: 'Find any card', icon: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', lines: [
    'Search by name, card number, trait (CB, Zeon, Tekkadan) or series.',
    'Filter by colour, type and cost. Sets lets you pick one or more sets.',
    'More filters adds rarity, level and trait.'] },
  { title: 'Shape your deck', icon: 'M4 18h4V10H4zM10 18h4V6h-4zM16 18h4v-5h-4z', lines: [
    'Deck shows your list. Sort by cost, level or name, group by type, or switch to List view.',
    'Considering holds cards you are testing. They do not count towards the 50.',
    'Stats shows your cost curve, colours, card types and a Draw 5 test hand.'] },
  { title: 'Notes, versions & export', icon: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7', lines: [
    'More has Notes for your game plan and matchup tips.',
    'Save versions (v1, v2…) to see what changed and go back if a change did not work.',
    'Export to ExBurst, Limitless, a spreadsheet or a backup, or send it on WhatsApp or Telegram.'] },
  { title: 'Buying cards', icon: 'M5 7h14l-1.5 9h-11zM9 20a1 1 0 1 0 0 .1M16 20a1 1 0 1 0 0 .1', lines: [
    'Want to build decks have a Buy tab listing the cards you are missing, with a YUYU-TEI link for each.',
    'Each deck in My decks keeps its own cards, so a second copy of a deck shows everything it needs.',
    'Tap a card in any deck for I have it or I\'m missing one. Lost a card? The deck gets a Buy tab for it.',
    'Want a single card? Tap it anywhere and choose Add to buy list. It shows in Collection until you own it.',
    'Prices come from YUYU-TEI and update through the day, for every version of a card. Type your own price to use that instead.',
    'Ordered some? Mark all as ordered. Got some already? I already own these. Finished the deck? I built this deck moves it to My decks.'] },
  { title: 'Collection', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', lines: [
    'Every card you own and what is on the way.',
    'The to-buy list covers all your decks, so a card two decks share is only bought once.',
    'When an order arrives, tap Mark arrived.'] },
  { title: 'Meta', icon: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z', lines: [
    'Top decks right now ranks what is winning, by tier and share of top 8s.',
    'Full top 8 lists from Japan tournaments on BANDAI TCG+ show up below the rankings when there are new ones.',
    'Save any list to Want to build and see which cards you are missing.'] },
  { title: 'Battle log', icon: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3', lines: [
    'Log each round with Win, Loss or Draw, and pick the event: Shop Battle, NTC, BCF and more.',
    'Rounds group into events, like “NTC with Nu Gundam v2: 2-1”.',
    'Win rates split by deck, opponent colours and event type.'] },
  { title: 'Friends & profile', icon: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-5-6', lines: [
    'Follow each other by username to become friends.',
    'Each deck can be Public, Friends or Only me.',
    'Your Profile shows your stats, currency, password and this tour.'] },
]

export function Tutorial({ auto }: { auto: boolean }) {
  const [open, setOpen] = useState(() => auto && !seen())
  const [i, setI] = useState(0)
  const touch = useRef<number | null>(null)

  useEffect(() => {
    const show = () => { setI(0); setOpen(true) }
    window.addEventListener('gcg:tour', show)
    return () => window.removeEventListener('gcg:tour', show)
  }, [])
  useEffect(() => { if (auto && !seen()) setOpen(true) }, [auto])

  if (!open) return null
  const close = () => { markSeen(); setOpen(false) }
  const step = STEPS[i]
  const last = i === STEPS.length - 1
  const go = (d: number) => setI(n => Math.min(STEPS.length - 1, Math.max(0, n + d)))

  return (
    <div role="dialog" aria-modal="true" aria-label="How to use Gunbrew" className="fixed inset-0 z-50 flex flex-col bg-base"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px))' }}
      onTouchStart={e => { touch.current = e.touches[0].clientX }}
      onTouchEnd={e => { if (touch.current == null) return; const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); touch.current = null }}>
      <div className="flex justify-end p-3"><button className="btn-ghost bg-transparent text-muted" onClick={close}>Skip</button></div>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-8">
        <div className="mb-6 grid h-20 w-20 place-items-center rounded-2xl bg-panel text-fin">
          <svg viewBox="0 0 24 24" className="h-10 w-10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={step.icon} /></svg>
        </div>
        <p className="mb-1 text-xs text-muted">{i + 1} of {STEPS.length}</p>
        <h2 className="mb-4 text-3xl font-bold">{step.title}</h2>
        <ul className="flex flex-col gap-3">
          {step.lines.map(l => <li key={l} className="text-base leading-relaxed text-ink/90">{l}</li>)}
        </ul>
      </div>
      <div className="mx-auto w-full max-w-md px-8 pb-6">
        <div className="mb-5 flex justify-center gap-1.5" aria-hidden>
          {STEPS.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? 'w-6 bg-fin' : 'w-1.5 bg-line'}`} />)}
        </div>
        <div className="flex gap-2">
          {i > 0 && <button className="btn-ghost flex-1 py-3" onClick={() => go(-1)}>Back</button>}
          <button className="btn-primary flex-[2] py-3" onClick={() => (last ? close() : go(1))}>{last ? 'Start brewing' : 'Next'}</button>
        </div>
      </div>
    </div>
  )
}
