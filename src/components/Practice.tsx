import { useEffect, useRef, useState } from 'react'
import type { Card, DeckEntry } from '../lib/types'
import { available, canPlay, goingSecond, level, nextTurn, play, redraw, startPractice, type Held } from '../lib/practice'
import { useBottomSheet } from '../hooks/useBottomSheet'
import { CardImage } from './CardImage'

// full-screen solo playtest: draw, redraw once, then take turns
export function Practice({ open, onClose, entries, cards }: { open: boolean; onClose: () => void; entries: DeckEntry[]; cards: Map<string, Card> }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [s, setS] = useState(() => startPractice(entries))
  const [sure, setSure] = useState<number | null>(null) // unaffordable card tapped once
  const [game, setGame] = useState(0) // new key so the deal replays
  useBottomSheet(open, onClose) // freezes the page behind, and swipe-back closes

  const restart = (second = s.second) => { setS(startPractice(entries, second)); setSure(null); setGame(g => g + 1) }
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) { restart(); d.showModal?.() }
    if (!open && d.open) d.close?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const tap = (h: Held) => {
    const c = cards.get(h.cardId)
    if (!canPlay(s, c) && sure !== h.uid) { setSure(h.uid); return }
    setS(play(s, h.uid, c)); setSure(null)
  }
  const name = (h: Held) => cards.get(h.cardId)?.name ?? h.cardId

  return (
    <dialog ref={ref} onClose={onClose} aria-label="Practice" className="m-0 h-dvh max-h-none w-full max-w-none bg-base p-0 text-ink">
      {open && (
        <div className="mx-auto flex h-full max-w-2xl flex-col gap-3 overflow-y-auto px-3 landscape:gap-2" style={{ paddingTop: 'calc(0.5rem + env(safe-area-inset-top))', paddingBottom: 'max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px))' }}>
          <header className="flex items-center gap-2">
            <button className="btn-ghost min-h-11" onClick={onClose}>Close</button>
            <h2 className="flex-1 text-center text-lg font-bold">Practice</h2>
            <button className="btn-ghost min-h-11" onClick={() => restart()}>Restart</button>
          </header>

          <dl className="grid shrink-0 grid-cols-4 gap-1 rounded-xl bg-panel py-2 text-center landscape:py-1">
            {[['Turn', s.turn], ['Lv', level(s)], ['Resources', `${available(s)}/${level(s)}`], ['Deck', s.deck.length]].map(([k, v]) => (
              <div key={k}><dt className="text-[0.6875rem] text-muted">{k}</dt><dd className="font-display text-xl font-bold tabular-nums">{v}</dd></div>
            ))}
          </dl>
          {s.turn === 0 ? (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-panel p-1" role="group" aria-label="Turn order">
              {[false, true].map(second => (
                <button key={String(second)} aria-pressed={s.second === second} onClick={() => setS(goingSecond(s, second))}
                  className={`min-h-11 rounded-md text-sm font-semibold ${s.second === second ? 'bg-raised text-ink' : 'text-muted'}`}>{second ? 'Going second (+1 EX)' : 'Going first'}</button>
              ))}
            </div>
          ) : s.ex > 0 && <p className="text-center text-xs text-muted">Includes 1 EX resource</p>}

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain landscape:min-h-[42dvh] landscape:flex-none">
            <section aria-label="Play area" className="flex flex-1 flex-col rounded-xl border border-dashed border-line p-2">
              <h3 className="mb-1.5 text-xs text-muted">Play area</h3>
              {s.board.length ? (
                <ul key={game} className="grid grid-cols-4 gap-2 sm:grid-cols-6 landscape:grid-cols-8">
                  {s.board.map(h => <li key={h.uid} className="drop-in"><CardImage cardId={h.cardId} card={cards.get(h.cardId)} /></li>)}
                </ul>
              ) : <p className="my-auto py-8 text-center text-sm text-muted">{s.turn ? 'Tap a card in your hand to play it.' : 'Keep this hand or redraw, then start turn 1.'}</p>}
            </section>
            <p className="mt-2 text-xs text-muted">Trash {s.trash.length}{s.trash.length ? `: ${name(s.trash[s.trash.length - 1])} on top` : ''}</p>
          </div>

          <section aria-label="Your hand">
            <p className="mb-1 min-h-4 text-xs text-muted" role="status">{sure != null && s.hand.some(h => h.uid === sure) ? (s.turn ? 'Not enough Lv or resources. Tap again to play it anyway.' : 'Turn 1 hasn’t started. Tap again to play it anyway.') : `Hand ${s.hand.length}`}</p>
            <ul key={game + (s.redrawn ? 'r' : '')} className="flex gap-2 overflow-x-auto px-0.5 pb-1 pt-2">
              {s.hand.map((h, i) => {
                const c = cards.get(h.cardId), ok = canPlay(s, c)
                return (
                  <li key={h.uid} className="deal-in w-[calc((100%-2rem)/5)] min-w-16 shrink-0 landscape:w-[13dvh] landscape:min-w-0" style={{ animationDelay: s.turn ? undefined : `${i * 70}ms` }}>
                    <button onClick={() => tap(h)} aria-label={`Play ${name(h)}${ok ? '' : ', not affordable'}`}
                      className={`block w-full rounded-md transition-transform active:scale-95 ${sure === h.uid ? '-translate-y-1.5 ring-2 ring-fin' : ''}`}>
                      <CardImage cardId={h.cardId} card={c} dim={s.turn > 0 && !ok} />
                    </button>
                    <p className="mt-0.5 text-center text-[0.6875rem] tabular-nums text-muted">Lv{c?.level ?? '–'} · C{c?.cost ?? '–'}</p>
                  </li>
                )
              })}
            </ul>
          </section>

          <div className="grid grid-cols-2 gap-2 pb-2">
            <button className="btn-ghost min-h-12" disabled={s.redrawn || s.turn > 0} onClick={() => { setS(redraw(s)); setSure(null) }}>{s.redrawn ? 'Redrawn' : 'Redraw'}</button>
            <button className="btn-primary min-h-12" onClick={() => { setS(nextTurn(s)); setSure(null) }}>{s.turn ? 'Next turn' : 'Start turn 1'}</button>
          </div>
        </div>
      )}
    </dialog>
  )
}
