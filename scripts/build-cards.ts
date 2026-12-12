// Builds public/cards.json from the @deckodex/tcg-data snapshot. Run: npm run cards
import { readFileSync, writeFileSync } from 'node:fs'
import { buildSetList, mapDeckodexCard, type RawCard } from '../src/lib/cardMap.ts'

const data = JSON.parse(readFileSync('node_modules/@deckodex/tcg-data/data/gundam/cards.json', 'utf8')) as { cards: RawCard[] }
const cards = data.cards.map(mapDeckodexCard).sort((a, b) => a.id.localeCompare(b.id))
writeFileSync('public/cards.json', JSON.stringify(cards))
const rawSets = JSON.parse(readFileSync('node_modules/@deckodex/tcg-data/data/gundam/sets.json', 'utf8')).sets
const sets = buildSetList(cards, rawSets)
writeFileSync('public/sets.json', JSON.stringify(sets))
const meta = JSON.parse(readFileSync('node_modules/@deckodex/tcg-data/data/gundam/meta.json', 'utf8'))
writeFileSync('public/meta.json', JSON.stringify({ format: meta.format, snapshotDate: meta.snapshotDate, deckTotal: meta.deckTotal, url: meta.url, archetypes: meta.archetypes }))
console.log(`wrote ${cards.length} cards, ${sets.length} sets, ${meta.archetypes.length} meta archetypes`)
