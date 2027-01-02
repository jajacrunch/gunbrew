// "Your turn" pings for online games: notification, flashing title, app badge.
// Only works while the app is still running; real push is planned in docs/push-notifications.md.
import type { Room } from '../data/store'

const ASKED = 'gcg:pingAsked'
const TITLE = 'Your turn · Gunbrew'

export const roomPath = (roomId: string) => `/battle?room=${roomId}`

// is this room waiting on me? (state.waiting is saved with every move)
export function roomNeedsMe(room: Room, meId: string): boolean {
  if (room.status !== 'playing') return false
  const me = room.host === meId ? 0 : 1
  if (room.takeback && room.takeback.version === room.version && room.takeback.by !== me) return true
  return (room.state as { waiting?: number | null } | null)?.waiting === me
}

// ping only when it turns into my move while I'm not looking (null = still loading)
export function shouldPing(before: boolean | null, now: boolean | null, hidden: boolean, permission: string): boolean {
  return before === false && now === true && hidden && permission === 'granted'
}

export function shouldAskToPing(gameLive: boolean, permission: string, asked: boolean): boolean {
  return gameLive && permission === 'default' && !asked
}

export const pingPermission = (): string => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)
export const pingAsked = () => { try { return !!localStorage.getItem(ASKED) } catch { return true } }
export const markPingAsked = () => { try { localStorage.setItem(ASKED, '1') } catch { /* blocked */ } }
export async function askToPing() {
  markPingAsked()
  try { await Notification.requestPermission() } catch { /* not allowed here */ }
}

const registration = async () => ('serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined)

export async function showPing(roomId: string, oppName: string) {
  const title = TITLE, opts = { body: `${oppName} is waiting for you.`, tag: `turn:${roomId}`, icon: '/icon-192.png', data: { url: roomPath(roomId) } }
  try {
    const reg = await registration()
    if (reg) { await reg.showNotification(title, opts); return }
    const n = new Notification(title, opts)
    n.onclick = () => { window.focus(); n.close() }
  } catch { /* some browsers refuse: the title and badge still show */ }
}

export async function closePing(roomId: string) {
  try { for (const n of (await (await registration())?.getNotifications({ tag: `turn:${roomId}` })) ?? []) n.close() } catch { /* ignore */ }
}

type Badger = Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }

// flashes the title and badges the icon while hidden; returns the clean-up
export function flagMyTurn(): () => void {
  const plain = document.title
  const nav = navigator as Badger
  let timer: ReturnType<typeof setInterval> | null = null
  const stop = () => {
    if (timer === null) return
    clearInterval(timer); timer = null
    document.title = plain
    void nav.clearAppBadge?.().catch(() => {})
  }
  const sync = () => {
    if (document.visibilityState !== 'hidden') { stop(); return }
    if (timer !== null) return
    document.title = TITLE
    timer = setInterval(() => { document.title = document.title === TITLE ? plain : TITLE }, 1200)
    void nav.setAppBadge?.(1).catch(() => {})
  }
  document.addEventListener('visibilitychange', sync)
  window.addEventListener('focus', stop)
  sync()
  return () => { document.removeEventListener('visibilitychange', sync); window.removeEventListener('focus', stop); stop() }
}
