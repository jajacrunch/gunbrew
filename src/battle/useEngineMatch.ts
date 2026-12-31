// A game against the AI on this phone, run by the rules engine.
import { useCallback, useEffect, useRef, useState } from 'react'
import { chooseAction, type Difficulty } from './eng/ai'
import { Match, prettyLog, spotlightEvents } from './eng/client'
import type { Spot } from './BoardE'
import type { Action, EngineDeck, MatchRecord, View } from './eng/types'

const AI = 1, ME = 0
// a move can't be taken back once it showed you something new (a draw, a look, a revealed or shuffled card)
const REVEALS = /from Deck|Reveal|reveal|look|Look|shuffl|Shields to Hand|Burst/

export function useEngineMatch(decks: [EngineDeck, EngineDeck], level: Difficulty, seed: number, names: (n: string) => string) {
  const match = useRef<Match | null>(null)
  const [view, setView] = useState<View | null>(null)
  const [actions, setActions] = useState<Action[]>([])
  const [log, setLog] = useState<string[]>([])
  const [spots, setSpots] = useState<Spot[]>([])
  const [error, setError] = useState('')
  const [failed, setFailed] = useState('')
  const [thinking, setThinking] = useState(false)
  // my moves that can still be undone: action counts before each of them
  const undoable = useRef<number[]>([])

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
      const a = chooseAction(mm, AI, level)
      if (a) { try { mm.apply(a) } catch { /* engine refused; ask again next render */ } }
      undoable.current = []
      setThinking(false)
      refresh()
    }, 650)
    return () => clearTimeout(t)
  }, [view, level, refresh])

  const send = useCallback((a: Action) => {
    const m = match.current
    if (!m) return
    const before = m.record.actions.length, lines = m.log(ME).length
    try { m.apply(a) } catch { setError("That move isn't allowed right now"); refresh(); return }
    const shown = m.log(ME, lines).some(l => REVEALS.test(l))
    undoable.current = shown ? [] : [...undoable.current, before]
    refresh()
  }, [refresh])

  const undo = useCallback(async () => {
    const m = match.current, to = undoable.current.at(-1)
    if (!m || to == null) return
    const record = { ...m.record, actions: m.record.actions.slice(0, to) }
    const next = await Match.create(record)
    m.free()
    match.current = next
    undoable.current = undoable.current.slice(0, -1)
    refresh()
  }, [refresh])

  return { view, actions, log, spots, error, clearError: () => setError(''), failed, thinking, send, undo, canUndo: undoable.current.length > 0 && !thinking }
}
