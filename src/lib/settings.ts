// app display settings, kept on this device
import { useSyncExternalStore } from 'react'

export type TextSize = 'normal' | 'large' | 'xl'
const SIZE_KEY = 'gcg:textSize', BLIND_KEY = 'gcg:colourBlind'
const listeners = new Set<() => void>()
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }

const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } listeners.forEach(f => f()) }

export function getTextSize(): TextSize {
  const v = read(SIZE_KEY)
  return v === 'large' || v === 'xl' ? v : 'normal'
}
// everything is sized in rem, so changing the root size scales the app
export function applyTextSize(size = getTextSize()) {
  const root = document.documentElement
  root.classList.toggle('text-large', size === 'large')
  root.classList.toggle('text-xl-size', size === 'xl')
}
export function setTextSize(size: TextSize) { write(SIZE_KEY, size); applyTextSize(size) }
export const useTextSize = () => useSyncExternalStore(subscribe, getTextSize)

export const getColourBlind = () => read(BLIND_KEY) === '1'
export const setColourBlind = (on: boolean) => write(BLIND_KEY, on ? '1' : '0')
export const useColourBlind = () => useSyncExternalStore(subscribe, getColourBlind)

export const COLOUR_LETTER: Record<string, string> = { blue: 'B', green: 'G', red: 'R', white: 'W', purple: 'P' }
