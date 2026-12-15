import { useEffect, useState } from 'react'
import { artImageCandidates, missingArtIds, rememberArtImage } from '../lib/prices'
import type { Card } from '../lib/types'

// versions the card list is missing (promos, extra AAs): checks the usual image server, then Bandai's
export function useFoundArts(card: Card | undefined): string[] {
  const [found, setFound] = useState<string[]>([])
  useEffect(() => {
    setFound([])
    if (!card) return
    let live = true
    for (const id of missingArtIds(card)) {
      const tryUrl = (urls: string[]) => {
        if (!urls.length || !live) return
        const img = new Image()
        img.onload = () => {
          if (!live) return
          if (img.naturalWidth < 200) return tryUrl(urls.slice(1))
          rememberArtImage(id, urls[0])
          setFound(f => (f.includes(id) ? f : [...f, id].sort()))
        }
        img.onerror = () => tryUrl(urls.slice(1))
        img.src = urls[0]
      }
      tryUrl(artImageCandidates(card, id))
    }
    return () => { live = false }
  }, [card])
  return found
}
