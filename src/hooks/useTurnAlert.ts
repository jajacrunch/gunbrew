import { useEffect, useRef, useState } from 'react'
import { askToPing, closePing, flagMyTurn, markPingAsked, pingAsked, pingPermission, shouldAskToPing, shouldPing, showPing } from '../lib/turnAlert'

// myMove is null while the game is still loading
export function useTurnAlert(roomId: string, myMove: boolean | null, oppName: string, gameLive: boolean) {
  const before = useRef<boolean | null>(null)
  useEffect(() => {
    if (myMove === null) return
    if (shouldPing(before.current, myMove, document.visibilityState === 'hidden', pingPermission())) void showPing(roomId, oppName)
    if (!myMove) void closePing(roomId)
    before.current = myMove
  }, [myMove, roomId, oppName])
  useEffect(() => { if (myMove) return flagMyTurn() }, [myMove])
  useEffect(() => {
    const seen = () => { if (document.visibilityState === 'visible') void closePing(roomId) }
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [roomId])

  const [answered, setAnswered] = useState(false)
  return {
    ask: !answered && shouldAskToPing(gameLive, pingPermission(), pingAsked()),
    yes: () => { setAnswered(true); void askToPing() },
    no: () => { setAnswered(true); markPingAsked() },
  }
}
