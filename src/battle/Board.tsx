import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CardImage } from '../components/CardImage'
import { useBottomSheet } from '../hooks/useBottomSheet'
import type { Card } from '../lib/types'
import { canAttack, canPlay, isLinked, level, MAX_UNITS, other, readyResources, unitKeywords, unitStats, type CardDb } from './engine'
import { canPairAsPilot, hasTrigger } from './cardText'
import { attackPreview, fight } from './preview'
import type { Action, GameState, ManualOp, PlayerId, Target, UnitInPlay } from './types'

interface Props {
  db: CardDb
  s: GameState
  me: PlayerId
  act: (a: Action) => void
  error: string
  clearError: () => void
  undo?: { label: string; enabled: boolean; run: () => void }
  oppLabel: string
  oppStatus?: ReactNode
  timer?: string
  extra?: ReactNode
  onLeave: () => void
}

type Sheet =
  | { kind: 'unit'; uid: string }
  | { kind: 'hand'; index: number }
  | { kind: 'card'; cardId: string; title: string }
  | { kind: 'attack'; uid: string }
  | { kind: 'pair'; index: number }
  | { kind: 'replace'; index: number }
  | { kind: 'support'; uid: string }
  | { kind: 'log' }
  | null

const SHEET_LABEL: Record<NonNullable<Sheet>['kind'], string> = {
  unit: 'Unit',
  hand: 'Card in hand',
  card: 'Card',
  attack: 'Choose a target',
  pair: 'Pair with a unit',
  replace: 'Board full',
  support: 'Support',
  log: 'Game log',
}
const Part = ({ when, children }: { when: boolean; children: ReactNode }) => (when ? <>{children}</> : null)

// ---------- small pieces ----------
function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  const panel = useBottomSheet<HTMLDivElement>(open, onClose)
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div ref={panel} role="dialog" aria-label={label} onClick={e => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-t-2xl bg-panel px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-2 shadow-2xl">
        <span aria-hidden className="mx-auto h-1.5 w-10 shrink-0 rounded-full bg-line" />
        {children}
      </div>
    </div>
  )
}

function Mini({ db, u, onTap, ring, s }: { db: CardDb; u: UnitInPlay; onTap: () => void; ring?: 'ready' | 'target' | 'sel'; s: GameState }) {
  const c = db.get(u.cardId)
  const { ap, hp } = unitStats(db, u)
  const left = hp - u.damage
  const kw = unitKeywords(db, u)
  const isNew = u.deployedTurn === s.turn && !isLinked(db, u) && s.players[s.active].units.includes(u)
  const ringCls = ring === 'ready' ? 'ring-2 ring-fin' : ring === 'target' ? 'ring-[3px] ring-bad' : ring === 'sel' ? 'ring-[3px] ring-fin' : ''
  return (
    <button type="button" onClick={onTap}
      aria-label={`${c?.name ?? u.cardId}, AP ${ap}, HP ${left}${u.rested ? ', rested' : ''}${u.pilotId ? ', with pilot' : ''}. Tap to enlarge`}
      className={`relative block aspect-[63/88] w-full rounded-md ring-offset-2 ring-offset-base transition-transform ${u.rested ? 'rotate-[8deg] scale-90 opacity-70' : ''} ${ringCls}`}>
      <CardImage cardId={u.cardId} card={c} className="h-full w-full" />
      <span className="absolute inset-x-0.5 bottom-0.5 rounded bg-base/90 text-center font-display text-xs font-bold leading-4">
        {ap}·<span className={u.damage ? 'text-bad' : ''}>{left}</span>
      </span>
      <span className="absolute bottom-5 left-0.5 flex gap-0.5">
        {kw.blocker && <span className="rounded bg-fin px-1 text-[8px] font-bold leading-3 text-fin-ink">BLK</span>}
        {u.pilotId && <span className="rounded bg-c-blue px-1 text-[8px] font-bold leading-3 text-white">P</span>}
        {isNew && <span className="rounded bg-ink px-1 text-[8px] font-bold leading-3 text-base">NEW</span>}
      </span>
    </button>
  )
}

function Slots({ children, count }: { children: ReactNode[]; count: number }) {
  return (
    <div className="grid grid-cols-6 gap-1.5 landscape:mx-auto landscape:w-full landscape:max-w-[360px]">
      {children}
      {Array.from({ length: Math.max(0, MAX_UNITS - count) }, (_, i) => <div key={i} className="aspect-[63/88] rounded-md border-2 border-dashed border-line" aria-hidden />)}
    </div>
  )
}

function Shields({ n, tone }: { n: number; tone: 'me' | 'opp' }) {
  return (
    <span className="flex gap-0.5" aria-label={`${n} shields`}>
      {Array.from({ length: 6 }, (_, i) => <span key={i} className={`h-4 w-2.5 rounded-sm ${i < n ? (tone === 'me' ? 'bg-fin' : 'bg-c-purple') : 'bg-line'}`} />)}
    </span>
  )
}

function CardDetail({ db, cardId, extra }: { db: CardDb; cardId: string; extra?: ReactNode }) {
  const c = db.get(cardId)
  if (!c) return null
  return (
    <div className="flex flex-col gap-2">
      <div className="mx-auto w-48"><CardImage cardId={cardId} card={c} /></div>
      <div className="flex items-baseline gap-2"><b className="font-display text-lg">{c.name}</b><span className="text-xs text-muted">{c.id} · {c.colour ?? ''} {c.type}</span></div>
      <p className="text-xs text-muted">{c.level != null && `Lv ${c.level} · Cost ${c.cost}`}{c.ap != null && ` · AP ${c.ap} HP ${c.hp}`}{c.link && ` · Link ${c.link}`}</p>
      {c.effect && <p className="whitespace-pre-line text-sm leading-relaxed">{c.effect}</p>}
      {extra}
    </div>
  )
}

// ---------- the board ----------
export function Board({ db, s, me, act, error, clearError, undo, oppLabel, oppStatus, timer, extra, onLeave }: Props) {
  const [sheet, setSheet] = useState<Sheet>(null)
  const close = () => setSheet(null)
  const my = s.players[me], opp = s.players[other(me)]
  const myTurn = s.active === me
  const pend = s.pending
  const myPrompt = pend && 'player' in pend && pend.player === me ? pend : null
  const free = myTurn && !pend && !s.battle && s.phase === 'main'
  const resolving = myPrompt?.kind === 'effect'
  const discarding = myPrompt?.kind === 'discard'
  const name = (id: string) => db.get(id)?.name ?? id

  // error toast
  useEffect(() => { if (!error) return; const t = setTimeout(clearError, 3500); return () => clearTimeout(t) }, [error, clearError])

  const send = (a: Action) => { act(a); close() }
  const findAny = (uid: string) => my.units.find(u => u.uid === uid) ?? opp.units.find(u => u.uid === uid)

  // what the turn bar says
  const status = s.phase === 'over' ? 'Game over'
    : pend?.kind === 'block' ? (myPrompt ? 'Block or not?' : `${opp.name} is deciding whether to block`)
      : pend?.kind === 'burst' ? (myPrompt ? 'Shield destroyed: Burst?' : `${opp.name} is checking a Burst`)
        : pend?.kind === 'effect' ? (myPrompt ? 'Resolve the card effect' : `${opp.name} is resolving an effect`)
          : pend?.kind === 'action' ? (myPrompt ? 'Action step' : `${opp.name} may play an Action`)
            : pend?.kind === 'discard' ? (myPrompt ? `Discard ${pend.count} (hand limit 10)` : `${opp.name} is discarding`)
              : myTurn ? 'Your turn · Main phase' : `${opp.name}'s turn`

  const lastMoves = s.log.filter(l => l.player === other(me) || l.player === null).slice(-3)
  const readyIds = new Set(free ? my.units.filter(u => canAttack(db, s, u)).map(u => u.uid) : [])

  const handTap = (i: number) => {
    if (discarding) return send({ type: 'discard', player: me, handIndex: i })
    setSheet({ kind: 'hand', index: i })
  }

  return (
    <div className="fixed inset-0 z-30 flex flex-col overflow-hidden bg-base text-ink landscape:flex-row landscape:px-[env(safe-area-inset-left)]">
      {/* opponent */}
      <div className="flex min-h-0 flex-1 flex-col landscape:min-w-0">
        <section aria-label="Opponent" className="flex flex-col gap-2 bg-[#1a1430] px-2 pb-2.5" style={{ paddingTop: 'calc(0.5rem + env(safe-area-inset-top))' }}>
          <div className="flex items-center gap-2 text-xs">
            <button onClick={onLeave} aria-label="Leave battle" className="grid h-9 w-9 place-items-center rounded-full text-muted">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
            <div className="min-w-0">
              <b className="text-sm">{oppLabel}</b>
              <div className="text-[11px] text-muted">{oppStatus ?? <>Hand {opp.hand.length} · Lv {level(opp)} · Deck {opp.deck.length}</>}</div>
            </div>
            <div className="ml-auto flex flex-col items-end gap-1">
              <Shields n={opp.shields.length} tone="opp" />
              <span className="text-[#c9d0e4]">{opp.shields.length} shields · {opp.base ? `Base ${(opp.base.cardId === 'EX' ? 3 : db.get(opp.base.cardId)?.hp ?? 0) - opp.base.damage}` : 'No base'}</span>
            </div>
          </div>
          <Slots count={opp.units.length}>
            {opp.units.map(u => (
              <Mini key={u.uid} db={db} s={s} u={u} ring={s.battle?.target.kind === 'unit' && s.battle.target.uid === u.uid ? 'target' : undefined}
                onTap={() => setSheet({ kind: 'unit', uid: u.uid })} />
            ))}
          </Slots>
        </section>

        <div className="flex items-center gap-2 border-y border-line bg-base px-3 py-2">
          <span className={`h-2 w-2 rounded-full ${s.phase === 'over' ? 'bg-muted' : myTurn ? 'bg-ok' : 'bg-bad'}`} />
          <b className="font-display text-[15px]">{status}</b>
          <span className="text-xs text-muted">Turn {s.turn}</span>
          {timer && <span className="ml-auto rounded-md bg-raised px-2 py-0.5 font-display text-sm font-bold tabular-nums" aria-label="time left">{timer}</span>}
        </div>

        {/* you */}
        <section aria-label="You" className="flex flex-1 flex-col gap-2 overflow-y-auto px-2 py-2">
          <Slots count={my.units.length}>
            {my.units.map(u => (
              <Mini key={u.uid} db={db} s={s} u={u} ring={readyIds.has(u.uid) ? 'ready' : s.battle?.attacker === u.uid ? 'sel' : undefined}
                onTap={() => setSheet({ kind: 'unit', uid: u.uid })} />
            ))}
          </Slots>
          {free && readyIds.size > 0 && <p className="text-xs text-[#c9d0e4]">Yellow edge: ready to attack. Tap a unit to attack or see it.</p>}
          {resolving && <p className="rounded-lg bg-fin/10 px-3 py-2 text-xs">Tap units to apply the effect (damage, rest, return…), then tap <b>Done</b>.</p>}
          {lastMoves.length > 0 && (
            <button onClick={() => setSheet({ kind: 'log' })} className="flex flex-col gap-1 rounded-xl border border-line bg-[#141a2e] px-3 py-2 text-left text-xs">
              <b className="text-[13px]">Latest moves</b>
              {lastMoves.map((l, i) => <span key={i} className="text-[#c9d0e4]">{l.text}</span>)}
              <span className="text-[11px] text-muted">Tap for the full log</span>
            </button>
          )}
          {extra}
          <div className="mt-auto grid grid-cols-4 gap-1.5 text-center">
            {[['Shields', my.shields.length], ['Base', my.base ? (my.base.cardId === 'EX' ? 3 : db.get(my.base.cardId)?.hp ?? 0) - my.base.damage : 'None'], ['Deck', my.deck.length], ['Trash', my.trash.length]].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-panel py-1.5"><b className="font-display text-[16px]">{v}</b><div className="text-[11px] text-muted">{k}</div></div>
            ))}
          </div>
          <div className="flex items-center gap-1.5 rounded-lg bg-panel px-3 py-2">
            <span className="text-xs text-muted">Lv</span><b className="mr-1.5 font-display text-lg text-fin">{level(my)}</b>
            {Array.from({ length: level(my) }, (_, i) => <span key={i} className={`h-4 w-4 rounded-full ${i < readyResources(my) ? 'bg-fin' : 'bg-fin/30'} ${i >= my.resources ? 'border-2 border-white' : ''}`} />)}
            <span className="ml-auto text-xs text-muted">{readyResources(my)} of {level(my)} ready{my.ex ? ` · ${my.ex} EX` : ''}</span>
          </div>
        </section>
      </div>

      {/* hand + actions */}
      <div className="flex flex-col landscape:w-72 landscape:justify-end landscape:border-l landscape:border-line">
        <section aria-label={`Your hand, ${my.hand.length} cards`} className="px-2">
          <div className="flex justify-between px-1 pb-1 text-[11px] text-muted">
            <span>{discarding ? 'Tap a card to discard it' : `Hand ${my.hand.length}${my.hand.length > 5 ? ' · swipe to see all' : ''}`}</span>
            <span>Max 10 at end of turn</span>
          </div>
          <div className="flex overflow-x-auto pb-1 pt-2">
            {my.hand.map((id, i) => {
              const ok = free && canPlay(db, my, id) && db.get(id)?.type !== 'resource'
              return (
                <button key={`${id}-${i}`} onClick={() => handTap(i)} aria-label={`${name(id)}${ok ? ', playable' : ''}. Tap to enlarge`}
                  className={`relative w-[72px] shrink-0 rounded-md border-2 ${i ? '-ml-5' : ''} ${ok ? 'border-fin -translate-y-1' : discarding ? 'border-bad' : 'border-base'} shadow-[-4px_0_8px_#0006]`}>
                  <CardImage cardId={id} card={db.get(id)} />
                  <span className="absolute left-1 top-1 rounded bg-base/90 px-1 font-display text-xs font-bold">{db.get(id)?.cost ?? ''}</span>
                </button>
              )
            })}
          </div>
        </section>
        <nav aria-label="Turn actions" className="grid grid-cols-3 gap-1.5 px-2.5 pt-2" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
          <button className="btn-ghost h-12" onClick={() => setSheet({ kind: 'log' })}>Log</button>
          {undo ? <button className="btn-ghost h-12" disabled={!undo.enabled} onClick={undo.run}>{undo.label}</button> : <span />}
          {resolving ? <button className="btn-primary h-12" onClick={() => send({ type: 'effectDone', player: me })}>Done</button>
            : <button className="btn-primary h-12" disabled={!free} onClick={() => send({ type: 'endTurn', player: me })}>End turn</button>}
        </nav>
      </div>

      {error && <div role="alert" className="fixed inset-x-4 top-[calc(env(safe-area-inset-top)+4rem)] z-50 rounded-xl bg-bad px-4 py-3 text-sm font-semibold text-white shadow-lg">{error}</div>}

      {/* ---------- prompts ---------- */}
      <Prompt db={db} s={s} me={me} act={send} onCard={(cardId, title) => setSheet({ kind: 'card', cardId, title })} hidden={sheet !== null} />

      {/* ---------- sheets: one sheet that swaps content, so moving between them doesn't close it ---------- */}
      <Sheet open={sheet !== null} onClose={close} label={sheet ? SHEET_LABEL[sheet.kind] : ''}>
      <Part when={sheet?.kind === 'unit'}>
        {sheet?.kind === 'unit' && (() => {
          const u = findAny(sheet.uid)
          if (!u) return null
          const mine = my.units.includes(u)
          const st = unitStats(db, u)
          const kw = unitKeywords(db, u)
          return (
            <>
              <CardDetail db={db} cardId={u.cardId} extra={
                <>
                  <p className="text-sm"><b className="font-display">AP {st.ap} · HP {st.hp - u.damage}</b>{u.damage > 0 && <span className="text-bad"> ({u.damage} damage)</span>} <span className="text-muted">· {u.rested ? 'Rested' : 'Active'}{isLinked(db, u) ? ' · Link Unit' : ''}</span></p>
                  {u.pilotId && (
                    <div className="border-t border-line pt-2">
                      <b className="text-sm">Pilot: {name(u.pilotId)}</b> <span className="text-xs text-muted">AP+{db.get(u.pilotId)?.ap ?? 0} HP+{db.get(u.pilotId)?.hp ?? 0}</span>
                      <p className="mt-1 whitespace-pre-line text-sm">{db.get(u.pilotId)?.effect}</p>
                    </div>
                  )}
                </>
              } />
              {mine && free && (
                <div className="grid grid-cols-2 gap-2">
                  {canAttack(db, s, u) && <button className="btn-primary h-12" onClick={() => setSheet({ kind: 'attack', uid: u.uid })}>Attack</button>}
                  {kw.support > 0 && !u.rested && <button className="btn-ghost h-12" onClick={() => setSheet({ kind: 'support', uid: u.uid })}>Support {kw.support}</button>}
                  {[u.cardId, u.pilotId].some(id => id && hasTrigger(db.get(id), 'Activate･Main')) && <button className="btn-ghost h-12" onClick={() => send({ type: 'activate', player: me, uid: u.uid })}>Activate ability</button>}
                  {!canAttack(db, s, u) && <p className="col-span-2 text-xs text-muted">{u.rested ? 'Rested units can\'t attack.' : 'Deployed this turn: it can attack next turn.'}</p>}
                </div>
              )}
              {myPrompt?.kind === 'action' && mine && [u.cardId, u.pilotId].some(id => id && hasTrigger(db.get(id), 'Activate･Action')) && (
                <button className="btn-primary h-12" onClick={() => send({ type: 'activate', player: me, uid: u.uid })}>Activate ability</button>
              )}
              {(resolving || free) && <ManualTools onOp={(op, n) => send({ type: 'manual', player: me, op, uid: u.uid, amount: n })} />}
            </>
          )
        })()}
      </Part>

      <Part when={sheet?.kind === 'hand'}>
        {sheet?.kind === 'hand' && (() => {
          const id = my.hand[sheet.index]
          if (!id) return null
          const c = db.get(id)
          const ok = canPlay(db, my, id)
          const why = !free ? "You can play cards in your main phase." : level(my) < (c?.level ?? 0) ? `Needs Lv.${c?.level} (you're Lv.${level(my)}).` : !ok ? `Needs ${c?.cost} active resources (you have ${readyResources(my)}).` : ''
          const inAction = myPrompt?.kind === 'action'
          return (
            <>
              <CardDetail db={db} cardId={id} />
              {why && !inAction && <p className="text-sm text-muted">{why}</p>}
              <div className="grid grid-cols-1 gap-2">
                {free && ok && c?.type === 'unit' && (
                  <button className="btn-primary h-12" onClick={() => my.units.length >= MAX_UNITS ? setSheet({ kind: 'replace', index: sheet.index }) : send({ type: 'deploy', player: me, handIndex: sheet.index })}>Deploy</button>
                )}
                {free && ok && canPairAsPilot(c) && my.units.some(u => !u.pilotId) && <button className={c?.type === 'pilot' ? 'btn-primary h-12' : 'btn-ghost h-12'} onClick={() => setSheet({ kind: 'pair', index: sheet.index })}>Pair with a unit</button>}
                {free && ok && c?.type === 'command' && hasTrigger(c, 'Main') && <button className="btn-primary h-12" onClick={() => send({ type: 'command', player: me, handIndex: sheet.index })}>Play</button>}
                {inAction && ok && c?.type === 'command' && hasTrigger(c, 'Action') && <button className="btn-primary h-12" onClick={() => send({ type: 'command', player: me, handIndex: sheet.index })}>Play as Action</button>}
                {free && ok && c?.type === 'base' && <button className="btn-primary h-12" onClick={() => send({ type: 'base', player: me, handIndex: sheet.index })}>Play Base{my.base && my.base.cardId !== 'EX' ? ` (replaces ${name(my.base.cardId)})` : ''}</button>}
              </div>
            </>
          )
        })()}
      </Part>

      <Part when={sheet?.kind === 'card'}>
        {sheet?.kind === 'card' && <><p className="text-xs text-muted">{sheet.title}</p><CardDetail db={db} cardId={sheet.cardId} /></>}
      </Part>

      <Part when={sheet?.kind === 'attack'}>
        {sheet?.kind === 'attack' && (() => {
          const u = my.units.find(x => x.uid === sheet.uid)
          if (!u) return null
          const st = unitStats(db, u)
          const targets: { t: Target; label: string }[] = [
            { t: { kind: 'player' }, label: `${opp.name} (the player)` },
            ...opp.units.filter(x => x.rested).map(x => ({ t: { kind: 'unit', uid: x.uid } as Target, label: `${name(x.cardId)} · rested · AP ${unitStats(db, x).ap} · HP ${unitStats(db, x).hp - x.damage}` })),
          ]
          const blk = unitKeywords(db, u).highManeuver ? [] : opp.units.filter(x => !x.rested && unitKeywords(db, x).blocker)
          return (
            <>
              <b className="font-display text-lg">Attack with {name(u.cardId)}</b>
              <p className="-mt-2 text-xs text-muted">AP {st.ap} · HP {st.hp - u.damage} · rests when it attacks</p>
              {targets.map(({ t, label }, i) => (
                <button key={i} className="rounded-xl bg-raised p-3 text-left" onClick={() => send({ type: 'attack', player: me, uid: u.uid, target: t })}>
                  <b>{label}</b>
                  <span className="mt-0.5 block text-xs text-[#c9d0e4]">{attackPreview(db, s, u, me, t)}</span>
                </button>
              ))}
              {opp.units.some(x => !x.rested) && <p className="text-xs text-muted">Active enemy units can't be attacked.</p>}
              {blk.length > 0 && (
                <p className="rounded-xl bg-fin/10 px-3 py-2 text-xs leading-relaxed">
                  {blk.map(b => name(b.cardId)).join(', ')} can block. {blk.map(b => `If ${name(b.cardId)} blocks: ${fight(db, st.ap, st.hp - u.damage, unitKeywords(db, u).firstStrike, b)}`).join(' ')}
                </p>
              )}
              <button className="btn-ghost h-12" onClick={close}>Cancel</button>
            </>
          )
        })()}
      </Part>

      <Part when={sheet?.kind === 'pair'}>
        {sheet?.kind === 'pair' && (
          <>
            <b className="font-display text-lg">Pair {name(my.hand[sheet.index])} with…</b>
            <div className="grid grid-cols-4 gap-2">
              {my.units.filter(u => !u.pilotId).map(u => (
                <button key={u.uid} onClick={() => send({ type: 'pair', player: me, handIndex: sheet.index, unitUid: u.uid })} className="flex flex-col items-center gap-1 text-xs">
                  <CardImage cardId={u.cardId} card={db.get(u.cardId)} className="w-full" />
                  <span className="line-clamp-2 text-center">{name(u.cardId)}</span>
                  {db.get(u.cardId)?.link && <span className="text-[10px] text-fin">Link {db.get(u.cardId)?.link}</span>}
                </button>
              ))}
            </div>
          </>
        )}
      </Part>

      <Part when={sheet?.kind === 'replace'}>
        {sheet?.kind === 'replace' && (
          <>
            <b className="text-[16px]">Your board is full. Swap a unit to deploy {name(my.hand[sheet.index])}?</b>
            <p className="text-xs leading-relaxed text-[#c9d0e4]">The unit you pick goes to the trash with its pilot. It doesn't count as destroyed, so its 【Destroyed】 effects won't trigger.</p>
            <div className="grid grid-cols-3 gap-2">
              {my.units.map(u => (
                <button key={u.uid} onClick={() => send({ type: 'deploy', player: me, handIndex: sheet.index, replaceUid: u.uid })} className="flex flex-col items-center gap-1 text-xs">
                  <CardImage cardId={u.cardId} card={db.get(u.cardId)} className="w-full" />
                  <span>Trash {name(u.cardId)}</span>
                </button>
              ))}
            </div>
            <button className="btn-ghost h-12" onClick={close}>Cancel</button>
          </>
        )}
      </Part>

      <Part when={sheet?.kind === 'support'}>
        {sheet?.kind === 'support' && (
          <>
            <b className="font-display text-lg">Give AP to which unit?</b>
            <div className="grid grid-cols-4 gap-2">
              {my.units.filter(u => u.uid !== sheet.uid).map(u => (
                <button key={u.uid} onClick={() => send({ type: 'support', player: me, uid: sheet.uid, targetUid: u.uid })} className="text-xs">
                  <CardImage cardId={u.cardId} card={db.get(u.cardId)} />{name(u.cardId)}
                </button>
              ))}
            </div>
          </>
        )}
      </Part>

      <Part when={sheet?.kind === 'log'}>
        <b className="font-display text-lg">Game log</b>
        <LogList s={s} />
      </Part>
      </Sheet>
    </div>
  )
}

function LogList({ s }: { s: GameState }) {
  const end = useRef<HTMLLIElement>(null)
  useEffect(() => { end.current?.scrollIntoView() }, [])
  return (
    <ol className="flex flex-col gap-1 text-sm">
      {s.log.map((l, i) => <li key={i} ref={i === s.log.length - 1 ? end : undefined} className={l.text.startsWith('Turn ') ? 'mt-2 font-semibold' : 'text-[#c9d0e4]'}>{l.text}</li>)}
    </ol>
  )
}

function ManualTools({ onOp }: { onOp: (op: ManualOp, n: number) => void }) {
  const [n, setN] = useState(1)
  const ops: [ManualOp, string][] = [['damage', `Deal ${n}`], ['recover', `Heal ${n}`], ['apUp', `AP +${n}`], ['apDown', `AP −${n}`], ['rest', 'Rest'], ['setActive', 'Set active'], ['toHand', 'Return to hand'], ['destroy', 'Destroy']]
  return (
    <details className="rounded-xl border border-line p-3">
      <summary className="cursor-pointer text-sm font-semibold">Apply a card effect to this unit</summary>
      <p className="mt-1 text-xs text-muted">For card text Gunbrew doesn't run itself. Both players see it in the log.</p>
      <div className="mt-2 flex items-center gap-2 text-sm">Amount
        <button className="btn-ghost h-9 w-9" onClick={() => setN(v => Math.max(1, v - 1))} aria-label="Less">−</button>
        <b className="w-6 text-center font-display">{n}</b>
        <button className="btn-ghost h-9 w-9" onClick={() => setN(v => v + 1)} aria-label="More">+</button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1.5">{ops.map(([op, l]) => <button key={op} className="btn-ghost h-10 text-sm" onClick={() => onOp(op, n)}>{l}</button>)}</div>
    </details>
  )
}

// prompts that need an answer from you: block, Burst, card effects, Action step
function Prompt({ db, s, me, act, onCard, hidden }: { db: CardDb; s: GameState; me: PlayerId; act: (a: Action) => void; onCard: (id: string, title: string) => void; hidden: boolean }) {
  const p = s.pending
  if (!p || !('player' in p) || p.player !== me || hidden) return null
  const name = (id: string) => db.get(id)?.name ?? id
  const box = 'fixed inset-x-0 bottom-0 z-40 mx-auto flex max-w-lg flex-col gap-3 rounded-t-2xl border-t-2 bg-panel px-4 pt-4 shadow-2xl'
  const pad = { paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }

  if (p.kind === 'block') {
    const att = s.players[other(me)].units.find(u => u.uid === p.battle.attacker)
    if (!att) return null
    const st = unitStats(db, att)
    const mine = s.players[me]
    const blockers = mine.units.filter(u => !u.rested && unitKeywords(db, u).blocker && !(p.battle.target.kind === 'unit' && p.battle.target.uid === u.uid))
    const tgt = p.battle.target.kind === 'unit' ? name(mine.units.find(u => u.uid === (p.battle.target as { uid: string }).uid)?.cardId ?? '') : 'you'
    return (
      <section role="alertdialog" aria-label="Block?" className={`${box} border-bad`} style={pad}>
        <b className="font-display text-lg">{name(att.cardId)} attacks {tgt}</b>
        <p className="text-sm text-[#c9d0e4]">AP {st.ap}. {p.battle.target.kind === 'player' ? attackPreview(db, s, att, other(me), { kind: 'player' }).replace('Their', 'Your').replace('their', 'your').replace('They may', 'You may') : ''}</p>
        {blockers.map(b => <p key={b.uid} className="text-xs text-[#c9d0e4]">If {name(b.cardId)} blocks: {fight(db, st.ap, 0, false, b).split('.')[0]}. {name(att.cardId)} takes {unitStats(db, b).ap}.</p>)}
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-ghost h-12" onClick={() => act({ type: 'block', player: me, uid: null })}>Don't block</button>
          {blockers.map(b => <button key={b.uid} className="btn-primary h-12" onClick={() => act({ type: 'block', player: me, uid: b.uid })}>Block with {name(b.cardId)}</button>)}
        </div>
      </section>
    )
  }
  if (p.kind === 'burst') {
    const id = p.cards[0]
    return (
      <section role="alertdialog" aria-label="Burst" className={`${box} border-fin`} style={pad}>
        <b className="font-display text-lg">Shield destroyed: {name(id)}</b>
        <div className="flex gap-3">
          <button className="w-24 shrink-0" onClick={() => onCard(id, 'Revealed shield')}><CardImage cardId={id} card={db.get(id)} /></button>
          <p className="text-sm leading-relaxed">{(db.get(id)?.effect ?? '').split('\n').find(l => l.includes('【Burst】'))}</p>
        </div>
        {p.cards.length > 1 && <p className="text-xs text-muted">{p.cards.length - 1} more Burst after this one.</p>}
        <p className="text-xs text-muted">Bursts are free. Skipped cards go to the trash.</p>
        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <button className="btn-ghost h-12" onClick={() => act({ type: 'burst', player: me, use: false })}>Skip</button>
          <button className="btn-primary h-12" onClick={() => act({ type: 'burst', player: me, use: true })}>Use Burst</button>
        </div>
      </section>
    )
  }
  if (p.kind === 'effect') {
    return (
      <section aria-label="Card effect" className={`${box} border-fin`} style={pad}>
        <div className="flex gap-3">
          <button className="w-16 shrink-0" onClick={() => onCard(p.cardId, 'Card')}><CardImage cardId={p.cardId} card={db.get(p.cardId)} /></button>
          <div className="min-w-0">
            <b className="font-display">{name(p.cardId)}</b>
            <p className="mt-1 rounded-lg bg-base p-2 text-sm leading-relaxed">{p.text}</p>
          </div>
        </div>
        <p className="text-xs text-muted">Do what the card says: tap units to deal damage, rest, return and more. {p.text.includes('Draw') && 'Use Draw below for draws.'}</p>
        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <button className="btn-ghost h-12" onClick={() => act({ type: 'manual', player: me, op: 'draw', amount: 1 })}>Draw 1</button>
          <button className="btn-primary h-12" onClick={() => act({ type: 'effectDone', player: me })}>Done</button>
        </div>
      </section>
    )
  }
  if (p.kind === 'action') {
    return (
      <section aria-label="Action step" className={`${box} border-line`} style={pad}>
        <b className="font-display">Action step</b>
        <p className="text-sm text-[#c9d0e4]">You can play an 【Action】 card from your hand or use an 【Activate･Action】 ability before damage.</p>
        <button className="btn-primary h-12" onClick={() => act({ type: 'pass', player: me })}>Pass</button>
      </section>
    )
  }
  return null
}

export type { Card }
