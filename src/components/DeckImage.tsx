import { useEffect, useState } from 'react'
import { deckImage } from '../lib/deckImage'
import type { Card, DeckEntry } from '../lib/types'

export function DeckImage({ name, entries, cards }: { name: string; entries: DeckEntry[]; cards: Map<string, Card> }) {
  const [image, setImage] = useState<{ file: File; url: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // drop an old preview when the deck changes
  useEffect(() => setImage(null), [name, entries])
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url) }, [image])

  const make = async () => {
    setBusy(true); setError(null)
    try {
      const blob = await deckImage(name, entries, cards)
      const file = new File([blob], `${name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'deck'}.png`, { type: 'image/png' })
      setImage({ file, url: URL.createObjectURL(file) })
    } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  const canShare = !!image && !!navigator.canShare?.({ files: [image.file] })
  const share = async () => {
    try { await navigator.share({ files: [image!.file], title: name }) } catch { /* cancelled */ }
  }

  return (
    <div className="flex flex-col gap-2">
      <button className="btn-ghost min-h-11 self-start" onClick={make} disabled={busy}>{busy ? 'Drawing…' : 'Save as image'}</button>
      {error && <p className="text-sm text-bad" role="alert">{error}</p>}
      {image && (
        <>
          <div className="flex gap-2">
            <a className="btn-primary min-h-11" href={image.url} download={image.file.name}>Download PNG</a>
            {canShare && <button className="btn-ghost min-h-11" onClick={share}>Share image</button>}
          </div>
          <img src={image.url} alt={`Picture of ${name}`} className="w-64 max-w-full rounded-xl border border-line" />
        </>
      )}
    </div>
  )
}
