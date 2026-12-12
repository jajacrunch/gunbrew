import { describe, it, expect, beforeEach, vi } from 'vitest'
import { loadRates, formatConverted, FALLBACK, savedCurrency, saveCurrency } from './currency'

beforeEach(() => localStorage.clear())
const ok = (rates: Record<string, number>) => vi.fn(async () => ({ json: async () => ({ result: 'success', rates }) })) as unknown as typeof fetch

describe('loadRates', () => {
  it('uses the live rate and caches it for half a day', async () => {
    const f = ok({ SGD: 0.009, USD: 0.0065, XYZ: 1 })
    const r = await loadRates(1000, f)
    expect(r).toEqual({ rates: { SGD: 0.009, USD: 0.0065 }, updated: 1000, live: true })
    await loadRates(1000 + 60_000, f)
    expect(f).toHaveBeenCalledTimes(1)
    await loadRates(1000 + 13 * 3600_000, f)
    expect(f).toHaveBeenCalledTimes(2)
  })
  it('falls back when offline', async () => {
    const r = await loadRates(0, vi.fn(async () => { throw new Error('offline') }) as unknown as typeof fetch)
    expect(r.live).toBe(false)
    expect(r.rates).toEqual(FALLBACK)
  })
})

describe('formatConverted', () => {
  it('formats with the currency symbol', () => {
    const r = { rates: { SGD: 0.009 }, updated: 0, live: true }
    expect(formatConverted(2040, 'SGD', r)).toBe('18.36 SGD')
    expect(formatConverted(2040, 'USD', r)).toMatch(/^13\.4\d USD$/) // fallback rate
  })
})

describe('currency preference', () => {
  it('defaults to SGD and remembers a choice', () => {
    expect(savedCurrency()).toBe('SGD')
    saveCurrency('MYR'); expect(savedCurrency()).toBe('MYR')
    saveCurrency('none'); expect(savedCurrency()).toBe('none')
  })
})
