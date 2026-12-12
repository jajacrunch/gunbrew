// Builds public/cards.json from the @deckodex/tcg-data snapshot. Run: npm run cards
import { readFileSync, writeFileSync } from 'node:fs'
import { mapDeckodexCard, type RawCard } from '../src/lib/cardMap.ts'

const data = JSON.parse(readFileSync('node_modules/@deckodex/tcg-data/data/gundam/cards.json', 'utf8')) as { cards: RawCard[] }
const cards = data.cards.map(mapDeckodexCard).sort((a, b) => a.id.localeCompare(b.id))
writeFileSync('public/cards.json', JSON.stringify(cards))
console.log(`wrote ${cards.length} cards`)
