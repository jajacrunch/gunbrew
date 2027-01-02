import { useEffect, useRef, useState } from 'react'
import { useBottomSheet } from '../hooks/useBottomSheet'

// full screen QR on white so phone cameras read it easily
export function QrView({ name, link, onClose }: { name: string; link: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [src, setSrc] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  useBottomSheet(true, onClose) // freezes the page behind, and the back gesture closes it
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal?.() }, [])
  useEffect(() => {
    import('qrcode').then(q => q.toDataURL(link, { errorCorrectionLevel: 'M', margin: 2, width: 1024 }))
      .then(setSrc, () => setMsg('This deck is too big for a QR code. Use Copy instead.'))
  }, [link])
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setMsg('Link copied') } catch { setMsg('Copy blocked by the browser') }
  }
  return (
    <dialog ref={ref} onCancel={e => { e.preventDefault(); onClose() }} aria-label="Deck QR code"
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-white p-0 text-[#141a2e]">
      <div className="flex h-full flex-col items-center justify-center gap-3 px-4" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px))' }}>
        <p className="max-w-full truncate font-display text-2xl font-bold">{name}</p>
        {src ? <img src={src} alt={`QR code for ${name}`} className="aspect-square w-[min(94vw,62vh)]" /> : <div className="aspect-square w-[min(94vw,62vh)]" />}
        <p className="text-center text-sm">Scan with a phone camera to import this deck.</p>
        <div className="flex gap-2">
          <button className="btn min-h-11 bg-[#e8ecf7]" onClick={copy}>Copy link</button>
          <button className="btn-primary min-h-11 px-8" onClick={onClose}>Done</button>
        </div>
        <p className="min-h-5 text-sm" role="status">{msg}</p>
      </div>
    </dialog>
  )
}
