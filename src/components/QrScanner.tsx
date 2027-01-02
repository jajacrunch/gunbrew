import { useEffect, useRef, useState } from 'react'
import { decodeDeck } from '../lib/deckCode'
import { Sheet } from './Sheet'

interface Detector { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> }
type DetectorClass = new (o: { formats: string[] }) => Detector
const detectorClass = () => (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector
const PHONE_CAMERA = "This browser can't scan here. Open your phone's camera app, point it at the QR code and tap the link to open Gunbrew."

export function QrScanner({ onFound, onClose }: { onFound: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const found = useRef(onFound)
  found.current = onFound
  const supported = !!detectorClass() && !!navigator.mediaDevices?.getUserMedia
  const [msg, setMsg] = useState(supported ? 'Point the camera at a Gunbrew QR code.' : PHONE_CAMERA)

  useEffect(() => {
    const Cls = detectorClass()
    if (!supported || !Cls) return
    let stream: MediaStream | null = null, timer = 0, done = false
    const start = async () => {
      const detector = new Cls({ formats: ['qr_code'] })
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      const v = video.current
      if (done || !v) { stream.getTracks().forEach(t => t.stop()); return }
      v.srcObject = stream
      await v.play()
      const look = async () => {
        const hit = (await detector.detect(v).catch(() => []))[0]?.rawValue
        if (done) return
        if (hit && decodeDeck(hit)) { found.current(hit); return }
        if (hit) setMsg("That QR code isn't a Gunbrew deck.")
        timer = window.setTimeout(look, 250)
      }
      look()
    }
    start().catch(() => { if (!done) setMsg("Couldn't open the camera. Allow camera access, or scan with your phone's camera app instead.") })
    return () => { done = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()) }
  }, [supported])

  return (
    <Sheet title="Scan QR" onClose={onClose}>
      {supported && <video ref={video} muted playsInline className="mb-3 aspect-square w-full rounded-xl bg-base object-cover" />}
      <p className="text-sm text-muted" role="status">{msg}</p>
    </Sheet>
  )
}
