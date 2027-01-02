// Finished games kept on this phone, and the short codes used to share them.
import type { Action, EngineDeck, MatchRecord } from '../battle/eng/types'

export interface Replay {
  id: string
  date: string // ISO time the game ended
  mode: 'ai' | 'online'
  side: 0 | 1 // your seat
  result: 'W' | 'L' | 'D'
  turns: number
  deckNames: [string, string] // by seat
  record: MatchRecord
}

export const REPLAY_KEY = 'gcg:replays'
export const KEEP = 30

export function listReplays(): Replay[] {
  try {
    const all = JSON.parse(localStorage.getItem(REPLAY_KEY) ?? '[]') as Replay[]
    return Array.isArray(all) ? all.filter(r => r?.record?.engine === 1) : []
  } catch { return [] }
}

/** Newest first; saving the same game again replaces it. */
export function saveReplay(r: Replay) {
  const { engine, seed, decks, names, actions } = r.record // drops extras like online takeback counts
  let list = [{ ...r, record: { engine, seed, decks, names, actions } }, ...listReplays().filter(x => x.id !== r.id)].slice(0, KEEP)
  // storage full: keep fewer rather than none
  while (list.length) {
    try { localStorage.setItem(REPLAY_KEY, JSON.stringify(list)); return } catch { list = list.slice(0, Math.floor(list.length / 2)) }
  }
}

// ---------- share codes: GB1 = deflated, GB0 = plain, both base64url ----------
type Runs = [number, string][]
const pack = (ids: string[]) => ids.reduce<Runs>((out, id) => { const last = out[out.length - 1]; if (last?.[1] === id) last[0]++; else out.push([1, id]); return out }, [])
const unpack = (runs: Runs) => runs.flatMap(([n, id]) => { if (!Number.isInteger(n) || n < 1 || n > 60 || typeof id !== 'string') throw new Error('bad deck'); return Array<string>(n).fill(id) })
// order inside a deck matters for the shuffle, so runs keep it exactly
const packDeck = (d: EngineDeck) => [pack(d.main), pack(d.resources)] as const
const unpackDeck = (d: [Runs, Runs]): EngineDeck => ({ main: unpack(d[0]), resources: unpack(d[1]) })

const toB64 = (b: Uint8Array) => btoa(Array.from(b, x => String.fromCharCode(x)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const pipe = async (b: Uint8Array, t: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(t)).arrayBuffer())

export async function encodeReplay(r: Replay): Promise<string> {
  const rec = r.record
  const body = [r.date, r.mode === 'online' ? 1 : 0, r.side, r.result, r.turns, r.deckNames, rec.seed, rec.names, rec.decks.map(packDeck), rec.actions.map(a => [a.player, a.act])]
  const bytes = new TextEncoder().encode(JSON.stringify(body))
  if (typeof CompressionStream === 'undefined') return `GB0.${toB64(bytes)}`
  return `GB1.${toB64(await pipe(bytes, new CompressionStream('deflate-raw')))}`
}

/** Throws a plain message if the code is cut off or isn't a replay. */
export async function decodeReplay(code: string): Promise<Replay> {
  try {
    const clean = code.replace(/\s+/g, '')
    const m = clean.match(/^GB([01])\.([\w-]+)$/)
    if (!m || clean.length > 100_000) throw new Error('not a code')
    let bytes = fromB64(m[2])
    if (m[1] === '1') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'))
    const [date, online, side, result, turns, deckNames, seed, names, decks, actions] = JSON.parse(new TextDecoder().decode(bytes))
    if (typeof seed !== 'number' || (side !== 0 && side !== 1) || decks.length !== 2 || !Array.isArray(actions)) throw new Error('bad shape')
    const record: MatchRecord = { engine: 1, seed, names: [String(names[0]), String(names[1])], decks: [unpackDeck(decks[0]), unpackDeck(decks[1])],
      actions: (actions as [number, Action['act']][]).map(([player, act]) => ({ player, act })) }
    return { id: `code-${seed}-${actions.length}`, date: String(date), mode: online ? 'online' : 'ai', side, result: result === 'W' || result === 'L' ? result : 'D', turns: Number(turns) || 0,
      deckNames: [String(deckNames[0]), String(deckNames[1])], record }
  } catch {
    throw new Error("That replay code doesn't work. Check you copied all of it.")
  }
}
