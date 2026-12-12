import { useCallback, useEffect, useState } from 'react'

// loads async data and exposes a reload; errors become a message
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(() => {
    fn().then(d => { setData(d); setError(null) }).catch(e => setError((e as Error).message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(run, [run])
  return { data, error, reload: run, setData }
}
