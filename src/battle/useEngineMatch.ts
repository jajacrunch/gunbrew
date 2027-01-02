// A game against the AI on this phone, run by the rules engine.
import { useCallback, useEffect, useRef, useState } from 'react'
import { chooseAction, type Difficulty } from './eng/ai'
import { Match, prettyLog, REVEALS, spotlightEvents } from './eng/client'
import type { Spot } from './BoardE'
import type { Action, EngineDeck, MatchRecord, View } from './eng/types'

const AI = 1, ME = 0
// a move can't be taken back once it showed you something new (a draw, a look, a revealed or shuffled card)

export function useEngineMatch(decks: [EngineDeck, EngineDeck], level: Difficulty, seed: number, names: (n: string) => string) {
  const match = useRef<Match | null>(null)
  const [view, setView] = useState<View | null>(null)
  const [actions, setActions] = useState<Action[]>([])
  const [log, setLog] = useState<string[]>([])
  const [spots, setSpots] = useState<Spot[]>([])
  const [error, setError] = useState('')
  const [failed, setFailed] = useState('')
  const [thinking, setThinking] = useState(false)
  // my last few moves that can still be undone: the action count before each, and what it did
  const undoable = useRef<{ at: number; label: string }[]>([])

  const refresh = useCallback(() => {
    const m = match.current
    if (!m) return
    setView(m.view(ME))
    setActions(m.actions(ME))
    const raw = m.log(ME)
    setLog(prettyLog(raw, names, ['You', 'AI']))
    setSpots(spotlightEvents(raw, 0))
  }, [names])

  useEffect(() => {
    let off = false
    const record: MatchRecord = { engine: 1, seed, decks, names: ['You', 'AI'], actions: [] }
    Match.create(record).then(m => { if (off) { m.free(); return } match.current = m; refresh() })
      .catch(e => setFailed(e instanceof Error ? e.message : String(e)))
    return () => { off = true; match.current?.free(); match.current = null }
  }, [decks, seed, refresh])

  // the AI answers whenever the engine asks it something
  useEffect(() => {
    const m = match.current
    if (!m || !view || view.outcome) return
    const aiActs = m.actions(AI).filter(a => a.act !== 'Concede')
    if (!aiActs.length) return
    setThinking(true)
    const t = setTimeout(() => {
      const mm = match.current
      if (!mm) return
      // test hook: the AI gives up at once, to reach the game-over screen quickly
      const quit = (() => { try { return localStorage.getItem('gcg:testAiConcede') === '1' } catch { return false } })()
      const a = quit ? mm.actions(AI).find(x => x.act === 'Concede') ?? null : chooseAction(mm, AI, level)
      const n0 = mm.log(ME).length
      if (a) { try { mm.apply(a) } catch { /* engine refused; ask again next render */ } }
      // the AI acting, or its pass settling a fight you've now seen, ends your undo
      if (a && (a.act !== 'Pass' || mm.log(ME, n0).some(l => REVEALS.test(l) || /damage|destroy/i.test(l)))) undoable.current = []
      setThinking(false)
      refresh()
    }, view.ask?.why === 'GoFirst' ? 2600 : 650) // let the coin land first
    return () => clearTimeout(t)
  }, [view, level, refresh])

  const send = useCallback((a: Action) => {
    const m = match.current
    if (!m) return
    const before = m.record.actions.length, lines = m.log(ME).length
    try { m.apply(a) } catch { setError("That move isn't allowed right now"); refresh(); return }
    const fresh = m.log(ME, lines)
    const shown = fresh.some(l => REVEALS.test(l))
    // plain passes ride along with the move before them
    if (shown) undoable.current = []
    else if (a.act !== 'Pass' && a.act !== 'Done') {
      const label = prettyLog(fresh, names, ['You', 'AI']).find(l => !l.startsWith('—')) ?? 'Your move'
      undoable.current = [...undoable.current, { at: before, label }].slice(-3)
    }
    refresh()
  }, [refresh, names])

  // go back to just before one of your last moves (0 = the oldest one still on the list)
  const undo = useCallback(async (i?: number) => {
    const m = match.current, list = undoable.current
    const k = i ?? list.length - 1
    const to = list[k]?.at
    if (!m || to == null) return
    const record = { ...m.record, actions: m.record.actions.slice(0, to) }
    const next = await Match.create(record)
    m.free()
    match.current = next
    undoable.current = list.slice(0, k)
    refresh()
  }, [refresh])

  // the game so far, read straight from the engine (for saving replays)
  const snapshot = useCallback(() => (match.current ? { record: match.current.record, view: match.current.view(ME) } : null), [])

  return { snapshot, view, actions, log, spots, error, clearError: () => setError(''), failed, thinking, send, undo, undoSteps: thinking ? [] : undoable.current.map(u => u.label), canUndo: undoable.current.length > 0 && !thinking }
}
