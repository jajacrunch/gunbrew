import { useEffect, useRef, useState } from 'react'
import { decodeDeck } from '../lib/deckCode'
import { readQr } from '../lib/qrImage'
import { Sheet } from './Sheet'

// scan a deck QR with the camera, or from a picture a friend sent (screenshot in the gallery)
export function QrScanner({ onFound, onClose }: { onFound: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const found = useRef(onFound)
  found.current = onFound
  const hasCamera = !!navigator.mediaDevices?.getUserMedia
  const [camera, setCamera] = useState(hasCamera)
  const [msg, setMsg] = useState(hasCamera ? 'Point the camera at a Gunbrew QR code.' : 'Pick a photo of a Gunbrew QR code.')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!camera) return
    let stream: MediaStream | null = null, timer = 0, done = false
    const start = async () => {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      const v = video.current
      if (done || !v) { stream.getTracks().forEach(t => t.stop()); return }
      v.srcObject = stream
      await v.play()
      const look = async () => {
        const hit = await readQr(v).catch(() => null)
        if (done) return
        if (hit && decodeDeck(hit)) { found.current(hit); return }
        if (hit) setMsg("That QR code isn't a Gunbrew deck.")
        timer = window.setTimeout(look, 300)
      }
      look()
    }
    start().catch(() => { if (!done) { setCamera(false); setMsg("Couldn't open the camera. Pick a photo of the QR code instead.") } })
    return () => { done = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()) }
  }, [camera])

  const fromPhoto = async (f: File | undefined) => {
    if (!f) return
    setBusy(true); setMsg('Reading the photo…')
    try {
      const img = await createImageBitmap(f)
      const hit = await readQr(img)
      img.close()
      if (hit && decodeDeck(hit)) { found.current(hit); return }
      setMsg(hit ? "That QR code isn't a Gunbrew deck." : "Couldn't find a QR code in that photo. Try a clearer screenshot.")
    } catch { setMsg("Couldn't open that photo.") }
    finally { setBusy(false); if (file.current) file.current.value = '' }
  }

  return (
    <Sheet title="Scan QR" onClose={onClose}>
      {camera && <video ref={video} muted playsInline className="mb-3 aspect-square w-full rounded-xl bg-base object-cover" />}
      <p className="mb-3 text-sm text-muted" role="status">{msg}</p>
      <input ref={file} type="file" accept="image/*" className="hidden" onChange={e => void fromPhoto(e.target.files?.[0])} />
      <button className="btn-primary h-12 w-full" disabled={busy} onClick={() => file.current?.click()}>From a photo</button>
      <p className="mt-2 text-xs text-muted">Got the QR as a picture? Pick it from your gallery.</p>
    </Sheet>
  )
}
