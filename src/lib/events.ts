import type { Battle } from '../data/store'

export interface PlayedEvent { key: string; date: string; eventType: string; deckName: string; rounds: Battle[]; record: string }

// battles arrive newest first; an event is one deck at one event type on one day
export function groupEvents(battles: Battle[]): PlayedEvent[] {
  const map = new Map<string, PlayedEvent>()
  for (const b of battles) {
    const key = `${b.playedOn}|${b.eventType}|${b.deckName}`
    let ev = map.get(key)
    if (!ev) { ev = { key, date: b.playedOn, eventType: b.eventType, deckName: b.deckName, rounds: [], record: '' }; map.set(key, ev) }
    ev.rounds.unshift(b)
  }
  for (const ev of map.values()) {
    const n = (r: string) => ev.rounds.filter(b => b.result === r).length
    ev.record = `${n('W')}-${n('L')}${n('D') ? `-${n('D')}` : ''}`
  }
  return [...map.values()]
}
