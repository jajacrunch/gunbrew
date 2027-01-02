import { useEffect, useRef, useState } from 'react'
import { useBottomSheet } from '../hooks/useBottomSheet'
import { makeQrCard, saveBlob, shareOrSave } from '../lib/qrImage'

// full-screen QR card; share it as a picture so a friend can scan it from their gallery
export function QrView({ name, link, onClose }: { name: string; link: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [src, setSrc] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  useBottomSheet(true, onClose) // freezes the page behind, and the back gesture closes it
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal?.() }, [])
  useEffect(() => {
    let url = '', off = false
    makeQrCard(link, name).then(b => { if (off) return; setBlob(b); url = URL.createObjectURL(b); setSrc(url) },
      () => { if (!off) setMsg('This deck is too big for a QR code. Use Copy link instead.') })
    return () => { off = true; if (url) URL.revokeObjectURL(url) }
  }, [link, name])

  const file = `${name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'deck'} QR.png`
  const share = async () => {
    if (!blob) return
    const r = await shareOrSave(blob, file, `${name}: scan to add this deck in Gunbrew`)
    if (r === 'saved') setMsg('Picture saved. Send it to your friend to scan.')
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setMsg('Link copied') } catch { setMsg('Copy blocked by the browser') }
  }
  return (
    <dialog ref={ref} onCancel={e => { e.preventDefault(); onClose() }} aria-label="Deck QR code"
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-base p-0 text-ink">
      <div className="flex h-full flex-col items-center justify-center gap-3 px-4" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px))' }}>
        {src
          ? <img src={src} alt={`QR code for ${name}`} className="gb-qr-in max-h-[68vh] w-auto max-w-full rounded-2xl shadow-2xl" style={{ aspectRatio: '1080 / 1350' }} />
          : <div className="max-h-[68vh] w-[min(92vw,54vh)] animate-pulse rounded-2xl bg-panel" style={{ aspectRatio: '1080 / 1350' }} />}
        <div className="grid w-full max-w-sm grid-cols-2 gap-2">
          <button className="btn-primary col-span-2 h-12" disabled={!blob} onClick={share}>Share picture</button>
          <button className="btn-ghost h-11" disabled={!blob} onClick={() => { if (blob) { saveBlob(blob, file); setMsg('Picture saved') } }}>Save picture</button>
          <button className="btn-ghost h-11" onClick={copy}>Copy link</button>
          <button className="btn-ghost col-span-2 h-11" onClick={onClose}>Done</button>
        </div>
        <p className="min-h-5 text-center text-sm text-muted" role="status">{msg}</p>
      </div>
    </dialog>
  )
}
