// Battle sounds, made on the fly with Web Audio (no sound files to load), plus phone vibration.
// Both can be turned off in the game menu; settings live in localStorage.
import { useEffect, useState } from 'react'

export type FeelSettings = { sound: boolean; haptics: boolean }
const KEY = 'gcg:feel'
const listeners = new Set<(s: FeelSettings) => void>()

export function getFeel(): FeelSettings {
  try { return { sound: true, haptics: true, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return { sound: true, haptics: true } }
}
export function setFeel(s: FeelSettings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private mode */ }
  listeners.forEach(f => f(s))
}
export function useFeel(): [FeelSettings, (s: FeelSettings) => void] {
  const [s, set] = useState(getFeel)
  useEffect(() => { listeners.add(set); return () => { listeners.delete(set) } }, [])
  return [s, setFeel]
}

let ctx: AudioContext | null = null
// iPhones only allow sound after a tap, so wake the audio on the first touch
if (typeof window !== 'undefined') {
  const unlock = () => { audio(); window.removeEventListener('pointerdown', unlock) }
  window.addEventListener('pointerdown', unlock)
}
function audio(): AudioContext | null {
  if (!getFeel().sound || typeof window === 'undefined') return null
  try {
    ctx ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch { return null }
}

// one tone with a quick attack and a fade
function tone(freq: number, dur: number, type: OscillatorType, vol: number, at = 0, slideTo?: number) {
  const a = audio(); if (!a) return
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain()
  o.type = type; o.frequency.setValueAtTime(freq, t)
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02)
}
// filtered noise: whooshes, crunches, glass
function noise(dur: number, vol: number, freq: number, q = 1, at = 0, type: BiquadFilterType = 'bandpass') {
  const a = audio(); if (!a) return
  const t = a.currentTime + at, len = Math.floor(a.sampleRate * dur)
  const buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain()
  src.buffer = buf; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol
  src.connect(f).connect(g).connect(a.destination); src.start(t)
}

function buzz(pattern: number | number[]) {
  if (!getFeel().haptics) return
  try { navigator.vibrate?.(pattern) } catch { /* not supported (iPhone) */ }
}

export const sfx = {
  draw() { noise(0.09, 0.18, 3200, 0.8) },
  deploy() { noise(0.22, 0.25, 900, 0.7); tone(140, 0.18, 'sine', 0.35, 0.05, 70); buzz(18) },
  attack() { noise(0.28, 0.22, 1800, 1.2, 0, 'highpass'); tone(520, 0.2, 'sawtooth', 0.06, 0, 1400) },
  hit() { tone(110, 0.22, 'sine', 0.55, 0, 45); noise(0.12, 0.35, 500, 0.6); buzz(35) },
  destroy() { tone(80, 0.45, 'sine', 0.6, 0, 30); noise(0.5, 0.45, 700, 0.5); noise(0.3, 0.2, 4000, 2, 0.05); buzz([30, 30, 60]) },
  shield() { noise(0.4, 0.35, 5200, 3); noise(0.25, 0.3, 2400, 2, 0.03); tone(1900, 0.25, 'triangle', 0.08, 0, 900); buzz([50, 40, 50]) },
  hurt() { buzz([80, 50, 120]) },
  link() { [660, 880, 1320].forEach((f, i) => tone(f, 0.35, 'triangle', 0.12, i * 0.07)); buzz([15, 40, 15]) },
  burst() { [440, 660, 990, 1320].forEach((f, i) => tone(f, 0.4, 'square', 0.05, i * 0.05)); noise(0.4, 0.2, 6000, 1, 0, 'highpass') },
  turn() { tone(392, 0.12, 'triangle', 0.1); tone(587, 0.18, 'triangle', 0.1, 0.1) },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i === 4 ? 0.9 : 0.25, 'triangle', 0.14, i * 0.11)); buzz([40, 60, 40, 60, 160]) },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 'sine', 0.14, i * 0.2)); buzz(200) },
  tap() { tone(1200, 0.04, 'sine', 0.05) },
}
