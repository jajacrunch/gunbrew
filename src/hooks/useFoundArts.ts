import { useEffect, useState } from 'react'
import { artImage, missingArtIds } from '../lib/prices'
import type { Card } from '../lib/types'

// versions the card list is missing (promos, extra AAs) that Bandai's image server has
export function useFoundArts(card: Card | undefined): string[] {
  const [found, setFound] = useState<string[]>([])
  useEffect(() => {
    setFound([])
    if (!card) return
    let live = true
    for (const id of missingArtIds(card)) {
      const img = new Image()
      img.onload = () => live && img.naturalWidth >= 200 && setFound(f => (f.includes(id) ? f : [...f, id].sort()))
      img.src = artImage(card, id)
    }
    return () => { live = false }
  }, [card])
  return found
}
