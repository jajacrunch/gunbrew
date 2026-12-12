// Yen → the player's currency. Live rate (cached half a day) with a rough fallback if offline.
export const CURRENCIES = ['SGD', 'MYR', 'HKD', 'TWD', 'PHP', 'THB', 'IDR', 'KRW', 'CNY', 'USD', 'AUD', 'NZD', 'CAD', 'EUR', 'GBP'] as const
export type Currency = (typeof CURRENCIES)[number]

// rough values (units per 1 yen), only used when no live rate can be loaded
export const FALLBACK: Record<Currency, number> = {
  SGD: 0.0087, MYR: 0.029, HKD: 0.052, TWD: 0.21, PHP: 0.38, THB: 0.23, IDR: 105, KRW: 9.2, CNY: 0.048,
  USD: 0.0066, AUD: 0.0101, NZD: 0.0113, CAD: 0.0092, EUR: 0.0061, GBP: 0.0052,
}

export interface Rates { rates: Partial<Record<Currency, number>>; updated: number; live: boolean }
const KEY = 'gcg:fx'
const MAX_AGE = 12 * 60 * 60 * 1000
const URL_ = 'https://open.er-api.com/v6/latest/JPY'

export async function loadRates(now = Date.now(), fetcher: typeof fetch = fetch): Promise<Rates> {
  try {
    const cached = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Rates | null
    if (cached?.live && now - cached.updated < MAX_AGE) return cached
  } catch { /* ignore */ }
  try {
    const res = await fetcher(URL_)
    const body = await res.json() as { result?: string; rates?: Record<string, number> }
    if (body.result !== 'success' || !body.rates) throw new Error('bad response')
    const rates: Rates = { rates: Object.fromEntries(CURRENCIES.filter(c => body.rates![c]).map(c => [c, body.rates![c]])), updated: now, live: true }
    try { localStorage.setItem(KEY, JSON.stringify(rates)) } catch { /* ignore */ }
    return rates
  } catch {
    return { rates: FALLBACK, updated: now, live: false }
  }
}

export function formatConverted(yen: number, currency: Currency, rates: Rates): string {
  const rate = rates.rates[currency] ?? FALLBACK[currency]
  const value = yen * rate
  const big = value >= 1000
  const digits = big || currency === 'IDR' || currency === 'KRW' ? 0 : 2
  // "18.36 SGD": the code avoids mixing up $ currencies
  return `${new Intl.NumberFormat('en', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)} ${currency}`
}

export function savedCurrency(): Currency | 'none' {
  try { const c = localStorage.getItem('gcg:currency'); if (c === 'none' || (CURRENCIES as readonly string[]).includes(c ?? '')) return c as Currency | 'none' } catch { /* ignore */ }
  return 'SGD'
}
export function saveCurrency(c: Currency | 'none') { try { localStorage.setItem('gcg:currency', c) } catch { /* ignore */ } }
