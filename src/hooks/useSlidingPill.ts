import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'

// measures the selected tab so a pill can slide behind it
export function useSlidingPill<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const seen = useRef<{ box: T | null; key: string; ro?: ResizeObserver }>({ box: null, key: '' })
  const [style, setStyle] = useState<CSSProperties>({ opacity: 0 })

  // checked after every render; only updates when the selected tab moved
  useLayoutEffect(() => {
    const box = ref.current, s = seen.current
    const place = (animate: boolean) => {
      const on = box?.querySelector<HTMLElement>('[aria-selected="true"],[aria-current="page"]')
      const key = on ? `${on.offsetLeft},${on.offsetTop},${on.offsetWidth},${on.offsetHeight}` : ''
      if (key === s.key) return
      s.key = key
      setStyle(on
        ? { width: on.offsetWidth, height: on.offsetHeight, transform: `translate(${on.offsetLeft}px, ${on.offsetTop}px)`, ...(animate ? {} : { transition: 'none' }) }
        : { opacity: 0 })
    }
    if (box !== s.box) {
      // new tab bar: jump into place, then follow size changes
      s.ro?.disconnect()
      s.box = box
      s.key = ''
      s.ro = box ? new ResizeObserver(() => place(false)) : undefined
      if (box) s.ro!.observe(box)
      place(false)
    } else place(true)
  })
  useLayoutEffect(() => () => seen.current.ro?.disconnect(), [])
  return [ref, style] as const
}
