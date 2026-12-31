import { useCallback, useEffect, useRef, useState } from 'react'
import { apply, newGame, type CardDb, type DeckList } from './engine'
import { aiAction, type Difficulty } from './ai'
import type { Action, GameState, PlayerId } from './types'
import { IllegalMove } from './types'

// A game against the AI, kept on this phone. You're player 0.
export function useLocalGame(db: CardDb, mine: DeckList, theirs: DeckList, level: Difficulty) {
  const [state, setState] = useState<GameState>(() => {
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) | 0
    return newGame(db, mine, theirs, seed, Math.random() < 0.5 ? 0 : 1)
  })
  const [error, setError] = useState('')
  // snapshots before each of your moves since the AI last acted
  const history = useRef<GameState[]>([])
  const live = useRef(state)
  live.current = state

  const act = useCallback((a: Action) => {
    try {
      const prev = live.current
      const next = apply(db, prev, a)
      if (a.player === 0) history.current.push(prev)
      else history.current = []
      setError('')
      setState(next)
    } catch (e) {
      if (e instanceof IllegalMove) setError(e.message)
      else throw e
    }
  }, [db])

  // undo can't go back past anything hidden that was shown (draws, shields)
  const last = history.current.at(-1)
  const canUndo = !!last && last.reveals === state.reveals && state.phase !== 'over'
  const undo = useCallback(() => {
    const prev = history.current.pop()
    if (prev && prev.reveals === live.current.reveals) { setState(prev); setError('') }
  }, [])

  // the AI takes its turn one step at a time so you can follow it
  useEffect(() => {
    const a = aiAction(db, state, 1 as PlayerId, level)
    if (!a) return
    const t = setTimeout(() => act(a), state.phase === 'setup' ? 300 : 700)
    return () => clearTimeout(t)
  }, [state, db, level, act])

  return { state, act, error, clearError: () => setError(''), canUndo, undo }
}
