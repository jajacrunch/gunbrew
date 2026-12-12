import { useEffect, useState } from 'react'
import { loadRates, saveCurrency, savedCurrency, type Currency, type Rates } from '../lib/currency'

export function useFx() {
  const [currency, setCur] = useState<Currency | 'none'>(savedCurrency)
  const [rates, setRates] = useState<Rates | null>(null)
  useEffect(() => { if (currency !== 'none' && !rates) loadRates().then(setRates) }, [currency, rates])
  return { currency, rates, setCurrency: (c: Currency | 'none') => { setCur(c); saveCurrency(c) } }
}
