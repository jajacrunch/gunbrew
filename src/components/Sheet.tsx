import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useBottomSheet } from '../hooks/useBottomSheet'

// bottom sheet: swipe down, back gesture or tap outside closes it
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const panel = useBottomSheet<HTMLDivElement>(true, onClose)
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal?.() }, [])
  // play the slide-away before closing; swipe and back gesture close straight away
  const [closing, setClosing] = useState(false)
  const shut = () => {
    if (closing) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { onClose(); return }
    setClosing(true)
    window.setTimeout(onClose, 190)
  }
  return (
    <dialog ref={ref} onCancel={e => { e.preventDefault(); shut() }} onClick={e => { if (e.target === ref.current) shut() }}
      className={`m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/60 sm:m-auto sm:max-w-lg ${closing ? 'is-closing' : ''}`} aria-label={title}>
      <div ref={panel} className="gb-sheet max-h-[92vh] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-line bg-panel px-4 pt-3 text-ink sm:rounded-2xl sm:border"
        style={{ paddingBottom: 'calc(1rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-line sm:hidden" />
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <button className="btn-ghost min-h-11" onClick={shut}>Close</button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
