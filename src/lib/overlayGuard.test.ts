import { describe, it, expect, beforeEach } from 'vitest'
import { measureOverlay } from './overlayGuard'

function addFixed(top: number, height: number, inShadow = false) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const el = inShadow ? document.createElement('div') : host
  if (inShadow) host.attachShadow({ mode: 'open' }).appendChild(el)
  el.style.position = 'fixed'
  el.getBoundingClientRect = () => ({ top, bottom: top + height, height, width: 100, left: 0, right: 100, x: 0, y: top, toJSON: () => ({}) })
  return host
}

beforeEach(() => { document.body.innerHTML = '<div id="root"></div>'; Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true }) })

describe('measureOverlay', () => {
  it('0 when nothing is injected', () => expect(measureOverlay()).toBe(0))
  it('measures a fixed badge at the bottom', () => { addFixed(744, 56); expect(measureOverlay()).toBe(56) })
  it('finds a toolbar inside a shadow root', () => { addFixed(730, 60, true); expect(measureOverlay()).toBe(70) })
  it('ignores fixed things at the top of the screen', () => { addFixed(0, 60); expect(measureOverlay()).toBe(0) })
  it('caps a full-screen overlay', () => { addFixed(0, 800); expect(measureOverlay()).toBe(0) })
})

describe('netlify badge', () => {
  it('counts the badge iframe wherever it sits', () => {
    const wrap = document.createElement('div'); document.body.appendChild(wrap)
    const f = document.createElement('iframe'); f.id = 'nl-badge-frame'; wrap.appendChild(f)
    f.getBoundingClientRect = () => ({ top: innerHeight - 56, bottom: innerHeight - 10, height: 46, width: 200, left: 0, right: 200, x: 0, y: 0, toJSON() {} }) as DOMRect
    expect(measureOverlay()).toBeGreaterThanOrEqual(56)
    wrap.remove()
  })
})
