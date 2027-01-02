import { useEffect, useMemo, useRef, useState } from 'react'
import { useBottomSheet } from '../hooks/useBottomSheet'
import { isShiny, openPack, packPool, PACK_SIZE } from '../lib/pack'
import { artUrl } from '../lib/deckEdit'
import type { CardSet } from '../lib/cardMap'
import type { CollectionItem } from '../lib/extras'
import type { Card } from '../lib/types'
import { CardImage } from './CardImage'
import { loadSets } from './SetPicker'
import { sfx } from '../battle/sfx'

interface Props {
  open: boolean
  onClose: () => void
  cards: Map<string, Card>
  collection: Record<string, CollectionItem>
  onAdd: (items: [string, CollectionItem][]) => Promise<void>
}

// full-screen pack opening; mounts fresh each time it's opened
export function PackOpening(props: Props) {
  useBottomSheet(props.open, props.onClose) // freezes the page, back gesture closes
  return props.open ? <Screen {...props} /> : null
}

const GROUPS: [CardSet['group'], string][] = [['booster', 'Boosters'], ['starter', 'Starter decks'], ['extra', 'Extra']]
const RARITY: Record<string, string> = { C: 'Common', U: 'Uncommon', R: 'Rare', LR: 'Legend Rare', 'C+': 'Common alt art', 'U+': 'Uncommon alt art', 'R+': 'Rare alt art', 'LR+': 'Legend Rare alt art' }

type Stage = 'pick' | 'sealed' | 'reveal' | 'done'

// one card, with gold glow and shimmer if it's rare
function Face({ card }: { card: Card }) {
  const shiny = isShiny(card)
  return (
    <div className={`relative rounded-md ${shiny ? 'foil' : ''}`}>
      <CardImage cardId={card.id} card={card} src={artUrl(card)} />
      {shiny && <span className="absolute inset-0 overflow-hidden rounded-md" aria-hidden><span className="foil-sweep" /></span>}
    </div>
  )
}

const still = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// the sealed foil pack: swipe across the top to cut it, or just tap
// pack arts, one picked at random per pack (never the same twice in a row).
// nameY: where the set name badge sits; cover: the art has a name printed there, so the badge hides it;
// logo: draw our cup above BOOSTER PACK (some arts have it printed already)
type PackArt = { src: string; nameY: number; cover?: boolean; logo?: { y: number; size: number } }
const PACK_ARTS: PackArt[] = [
  { src: '/packs/pack-1.jpg', nameY: 14.5, logo: { y: 82.8, size: 7.3 } },
  { src: '/packs/pack-2.jpg', nameY: 13.7, cover: true },
  { src: '/packs/pack-3.jpg', nameY: 13.7, cover: true },
  { src: '/packs/pack-4.jpg', nameY: 13.7, cover: true },
  { src: '/packs/pack-5.jpg', nameY: 15.2, logo: { y: 82.8, size: 7.3 } },
  { src: '/packs/pack-6.jpg', nameY: 13.8, logo: { y: 84.8, size: 10.4 } },
]
const CUT = 5.6 // % of the height where the top seal ends
let lastArt = -1
// start downloading every pack art and the card back, so a pack never shows up blank
let preloaded = false
export function preloadPackArt() {
  if (preloaded) return
  preloaded = true
  for (const src of [...PACK_ARTS.map(a => a.src), '/card-back.webp', '/logo-96.png']) { const i = new Image(); i.decoding = 'async'; i.src = src }
}

const pickArt = () => {
  const options = PACK_ARTS.map((_, i) => i).filter(i => i !== lastArt)
  lastArt = options[Math.floor(Math.random() * options.length)]
  return PACK_ARTS[lastArt]
}

// the sealed foil pack: swipe across the top seal to cut it, or just tap
function SealedPack({ set, onOpen }: { set: CardSet; onOpen: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [art] = useState(pickArt)
  const [ready, setReady] = useState(false)
  const [cut, setCut] = useState(0) // how far the cut has gone, 0..1
  const [opening, setOpening] = useState(false)
  const drag = useRef<{ x0: number; moved: boolean; top: boolean } | null>(null)
  const open = () => {
    if (opening) return
    setOpening(true); setCut(1); sfx.shield()
    setTimeout(onOpen, still() ? 0 : 700)
  }
  // the shine follows your finger
  const tilt = (x: number, y: number) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    ref.current!.style.setProperty('--mx', `${((x - r.left) / r.width) * 100}%`)
    ref.current!.style.setProperty('--my', `${((y - r.top) / r.height) * 100}%`)
    ref.current!.style.setProperty('--rx', `${((y - r.top) / r.height - 0.5) * -10}deg`)
    ref.current!.style.setProperty('--ry', `${((x - r.left) / r.width - 0.5) * 14}deg`)
  }
  const label = `${set.code}${set.name && set.name !== set.code ? ` · ${set.name}` : ''}`
  const face = (
    <>
      <img src={art.src} alt="" className="gb-fpack-art" draggable={false} onLoad={() => setReady(true)} onError={() => setReady(true)} ref={el => { if (el?.complete && el.naturalWidth) setReady(true) }} />
      {/* the set name, printed on the pack */}
      <span className={`gb-fpack-name ${art.cover ? 'is-cover' : ''}`} style={{ top: `${art.nameY}%` }}>{label}</span>
      {art.logo && <img src="/logo-96.png" alt="" className="gb-fpack-logo" draggable={false} style={{ top: `${art.logo.y}%`, width: `${art.logo.size}%` }} />}
    </>
  )
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5">
      <div ref={ref} role="button" tabIndex={0} aria-label={`${label} booster pack. Cut it open`} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && open()}
        className={`gb-fpack ${opening ? 'is-open' : ''} ${ready ? 'is-ready' : ''}`} style={{ ['--cut' as string]: `${CUT}%` }}
        onPointerDown={e => {
          const r = ref.current!.getBoundingClientRect()
          drag.current = { x0: e.clientX, moved: false, top: e.clientY - r.top < r.height * 0.3 }
          ;(e.target as Element).setPointerCapture?.(e.pointerId)
          tilt(e.clientX, e.clientY)
        }}
        onPointerMove={e => {
          tilt(e.clientX, e.clientY)
          const d = drag.current
          if (!d || opening) return
          const r = ref.current!.getBoundingClientRect()
          const p = Math.abs(e.clientX - d.x0) / r.width
          if (p > 0.06) d.moved = true
          if (d.top || p > 0.15) setCut(Math.min(1, p * 1.25))
          if (p > 0.7) open()
        }}
        onPointerUp={() => { const d = drag.current; drag.current = null; if (!d?.moved) open(); else if (!opening) setCut(0) }}
        onPointerLeave={() => { ref.current?.style.setProperty('--rx', '0deg'); ref.current?.style.setProperty('--ry', '0deg') }}>
        {/* the same printed face twice: the seal strip that tears off, and the rest */}
        <div className="gb-fpack-body">{face}<span className="gb-fpack-holo" aria-hidden /></div>
        <div className="gb-fpack-top">{face}<span className="gb-fpack-holo" aria-hidden /></div>
        <span className="gb-fpack-cut" style={{ width: `${cut * 100}%` }} />
      </div>
      <span className="text-sm text-muted">{opening ? '' : 'Swipe across the top to cut, or tap'}</span>
    </div>
  )
}

// the opened pack as a stack: fling the top card away to see the next one peeking underneath
function CardStack({ pack, onDone }: { pack: Card[]; onDone: () => void }) {
  const [top, setTop] = useState(0)
  const [flipped, setFlipped] = useState<Set<number>>(new Set())
  const [dx, setDx] = useState(0)
  const [gone, setGone] = useState<{ i: number; dir: number; x: number } | null>(null)
  const drag = useRef<{ x0: number; t0: number; moved: boolean } | null>(null)
  const [dragging, setDragging] = useState(false)
  // rare cards arrive face down and glowing; tap to flip them
  const hidden = (i: number) => isShiny(pack[i]) && !flipped.has(i)
  const fling = (dir: number, from = 0) => {
    if (gone) return
    setGone({ i: top, dir, x: from }); setDx(0); sfx.draw()
    setTimeout(() => { setGone(null); if (top + 1 >= pack.length) onDone(); else setTop(t => t + 1) }, still() ? 0 : 260)
  }
  const flip = () => { setFlipped(f => new Set(f).add(top)); if (pack[top].rarity === 'LR') { sfx.burst(); sfx.win() } else sfx.link() }
  const act = () => (hidden(top) ? flip() : fling(-1))
  const card = pack[top]
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col items-center px-4">
      <div className="relative flex min-h-0 w-full flex-1 items-center justify-center">
        <div className="relative aspect-[63/88] w-[min(66vw,260px,40vh)]">
          {/* the next cards peek out below and behind */}
          {[3, 2, 1].map(k => top + k < pack.length && (
            <div key={top + k} className="gb-stack-card absolute inset-0" style={{ transform: `translateY(${k * 9 + (k === 1 ? Math.min(14, Math.abs(dx) / 8) : 0) * -1}px) scale(${1 - k * 0.04 + (k === 1 ? Math.min(0.04, Math.abs(dx) / 3000) : 0)})`, zIndex: 10 - k, filter: `brightness(${1 - k * 0.15})` }}>
              {hidden(top + k) ? <RareBack /> : <Face card={pack[top + k]} />}
            </div>
          ))}
          {gone && <div className="gb-stack-card gb-fling absolute inset-0" style={{ zIndex: 20, ['--dir' as string]: gone.dir, ['--x' as string]: `${gone.x}px`, ['--r' as string]: `${gone.x / 14}deg` }}>{hidden(gone.i) ? <RareBack /> : <Face card={pack[gone.i]} />}</div>}
          {!gone && card && (
            <div key={top} role="button" tabIndex={0} aria-label={hidden(top) ? 'Flip this card' : `${card.name}. Swipe for the next card`}
              className={`gb-stack-card absolute inset-0 touch-none ${dragging ? '' : 'gb-settle'}`} style={{ zIndex: 20, transform: `translateX(${dx}px) rotate(${dx / 14}deg)` }}
              onKeyDown={e => (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') && act()}
              onPointerDown={e => { drag.current = { x0: e.clientX, t0: performance.now(), moved: false }; setDragging(true); (e.target as Element).setPointerCapture?.(e.pointerId) }}
              onPointerMove={e => { const d = drag.current; if (!d || hidden(top)) return; const x = e.clientX - d.x0; if (Math.abs(x) > 6) d.moved = true; setDx(x) }}
              onPointerUp={e => {
                const d = drag.current; drag.current = null; setDragging(false)
                if (!d) return
                const x = e.clientX - d.x0, v = Math.abs(x) / Math.max(1, performance.now() - d.t0)
                if (!d.moved) act()
                else if (Math.abs(x) > 80 || v > 0.6) fling(Math.sign(x), x)
                else setDx(0)
              }}
              onPointerCancel={() => { drag.current = null; setDragging(false); setDx(0) }}>
              {hidden(top) ? <RareBack /> : <span key={flipped.has(top) ? 'f' : 'n'} className={flipped.has(top) ? 'gb-reveal block' : 'block'}><Face card={card} /></span>}
            </div>
          )}
        </div>
      </div>
      <div className="min-h-12 text-center" aria-live="polite">
        {card && !hidden(top) ? <>
          <span className="block font-semibold">{card.name}</span>
          <span className={`block text-xs ${isShiny(card) ? 'font-bold text-fin' : 'text-muted'}`}>{RARITY[card.rarity ?? ''] ?? card.rarity} · {card.id}</span>
        </> : card ? <span className="gb-rare-hint block font-display text-base font-bold text-fin">Something rare… tap to flip</span> : null}
      </div>
      <div className="flex w-full items-center gap-3 py-3">
        <span className="font-display text-sm tabular-nums text-muted">{Math.min(top + 1, pack.length)} / {pack.length}</span>
        <button className="btn-ghost ml-auto min-h-12 px-5" onClick={onDone}>Skip to all</button>
        <button className="btn-primary min-h-12 px-5" onClick={act}>{card && hidden(top) ? 'Flip' : top + 1 >= pack.length ? 'See the pack' : 'Next'}</button>
      </div>
    </div>
  )
}

function RareBack() {
  // the real card back, glowing gold: something rare is underneath
  return <div className="gb-rare-back h-full w-full" aria-hidden />
}

function Screen({ onClose, cards, collection, onAdd }: Props) {
  const [sets, setSets] = useState<CardSet[] | null>(null)
  const [set, setSet] = useState<CardSet | null>(null)
  const [stage, setStage] = useState<Stage>('pick')
  const [pack, setPack] = useState<Card[]>([])
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState<'no' | 'busy' | 'done'>('no')
  const [error, setError] = useState<string | null>(null)
  // new counts are worked out once per pack, so a retry can't add twice
  const pending = useRef<[string, CollectionItem][] | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => { loadSets().then(setSets); preloadPackArt() }, [])
  useEffect(() => { box.current?.focus() }, [])

  const openable = useMemo(() => (sets ?? []).filter(s => packPool(cards, s.code).length >= PACK_SIZE), [sets, cards])

  const start = (s: CardSet) => {
    const next = openPack(packPool(cards, s.code), Math.random, s.group === 'extra' ? 'extra' : 'booster')
    // fetch the card pictures while the pack is being cut
    for (const c of next) { const u = artUrl(c); if (u) { const i = new Image(); i.src = u } }
    // which cards are new to you, worked out now so the labels stay after adding them
    setFresh(new Set(next.filter(c => !collection[c.id]?.owned).map(c => c.id)))
    setSet(s); setPack(next); setSaving('no'); setError(null)
    pending.current = null
    setStage('sealed')
  }

  const add = async () => {
    if (!pending.current) {
      const counts = new Map<string, number>()
      for (const c of pack) counts.set(c.id, (counts.get(c.id) ?? 0) + 1)
      pending.current = [...counts].map(([id, n]) => {
        const item = collection[id] ?? { owned: 0, ordered: 0 }
        return [id, { ...item, owned: item.owned + n }]
      })
    }
    setSaving('busy'); setError(null)
    try { await onAdd(pending.current); setSaving('done') }
    catch (e) { setError((e as Error).message); setSaving('no') }
  }

  // the set's headline card goes on the pack front
  const name = set ? (set.name === set.code ? set.code : `${set.code} · ${set.name}`) : ''

  return (
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Open a pack" onKeyDown={e => e.key === 'Escape' && saving !== 'busy' && onClose()}
      className="fixed inset-0 z-50 flex flex-col bg-base outline-none"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px))' }}>
      <div className="mx-auto flex w-full max-w-md items-center justify-between gap-3 px-4 py-2">
        <h2 className="truncate text-lg font-bold">{stage === 'pick' ? 'Pick a set' : name}</h2>
        <button className="btn-ghost h-11 w-11 shrink-0 p-0 text-xl disabled:opacity-40" onClick={onClose} disabled={saving === 'busy'} aria-label="Close">×</button>
      </div>

      {stage === 'pick' && (
        <div className="mx-auto w-full max-w-md flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          {!sets && <p className="text-muted">Loading sets…</p>}
          {sets && !openable.length && <p className="text-muted">No sets to open right now. Check your connection and try again.</p>}
          {GROUPS.map(([g, title]) => {
            const list = openable.filter(s => s.group === g)
            return list.length > 0 && (
              <div key={g} className="mb-4">
                <p className="mb-1.5 text-xs text-muted">{title}</p>
                <div className="grid grid-cols-2 gap-2">
                  {list.map(s => (
                    <button key={s.code} className="panel min-h-14 px-3 py-2 text-left hover:border-fin" onClick={() => start(s)}>
                      <b className="block font-display text-fin">{s.code}</b>
                      {s.name !== s.code && <span className="block truncate text-xs text-muted">{s.name}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {stage === 'sealed' && set && <SealedPack key={pack.map(c => c.id).join()} set={set} onOpen={() => setStage('reveal')} />}

      {stage === 'reveal' && <CardStack pack={pack} onDone={() => setStage('done')} />}

      {stage === 'done' && set && <>
        <div className="mx-auto w-full max-w-md flex-1 overflow-y-auto overscroll-contain px-4 py-2">
          <ul className="grid grid-cols-3 gap-3 min-[360px]:grid-cols-4">
            {pack.map((c, i) => (
              <li key={i} className="deal-in" style={{ animationDelay: `${i * 40}ms` }}>
                <Face card={c} />
                <p className={`mt-1 text-center text-[11px] ${isShiny(c) ? 'font-bold text-fin' : 'text-muted'}`}>
                  {c.rarity}{fresh.has(c.id) && <span className="ml-1 text-ok">New</span>}
                </p>
              </li>
            ))}
          </ul>
        </div>
        <div className="mx-auto w-full max-w-md px-4 pb-3 pt-2">
          {error && <p role="alert" className="mb-2 text-sm text-bad">Couldn't save: {error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-primary min-h-12" disabled={saving !== 'no'} onClick={add}>
              {saving === 'done' ? 'Added ✓' : saving === 'busy' ? 'Adding…' : 'Add to collection'}
            </button>
            <button className="btn-ghost min-h-12" disabled={saving === 'busy'} onClick={() => start(set)}>Open another</button>
          </div>
          <button className="mt-1 min-h-11 w-full text-sm text-muted" disabled={saving === 'busy'} onClick={() => setStage('pick')}>Change set</button>
        </div>
      </>}
    </div>
  )
}
