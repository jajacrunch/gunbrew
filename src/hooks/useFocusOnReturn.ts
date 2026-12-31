import { useEffect, useRef } from 'react'

// after you open a shop page and come back to the app, put the cursor in the price box
export function useFocusOnReturn() {
  const target = useRef<HTMLInputElement | null>(null)
  const armed = useRef(false)
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== 'visible' || !armed.current) return
      armed.current = false
      setTimeout(() => { target.current?.focus(); target.current?.select() }, 250)
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back) }
  }, [])
  return { arm: (el: HTMLInputElement | null) => { target.current = el; armed.current = true } }
}
