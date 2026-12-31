// Decks the AI can play: real tournament lists with exact card numbers, copied from the recorded decklist pages
// on gundam.digilab.cards (linked below so anyone can check them). Names are the short ones players use.
// To add one: copy a 50-card list from its decklist page, keep the result and the link, then run the tests.

export interface AiDeck {
  id: string
  name: string // e.g. "RW MF"
  colours: string[]
  result: string // where it placed
  source: string // decklist page
  main: [number, string][] // [copies, card number]
  resources?: [number, string][]
}

export const AI_DECKS: AiDeck[] = [
  {
    id: 'rw-mf', name: 'RW MF', colours: ['red', 'white'],
    result: '1st of 53 (7-0) · Mobile Suit Arena online · 14 Dec 2026',
    source: 'https://gundam.digilab.cards/decklist/165772',
    main: [[3, 'GD06-064'], [4, 'GD05-069'], [4, 'GD05-072'], [4, 'GD05-066'], [2, 'GD04-068'], [1, 'GD05-036'], [4, 'GD05-033'], [2, 'GD06-033'], [4, 'GD05-097'],
      [3, 'GD05-089'], [4, 'GD05-111'], [4, 'GD01-118'], [3, 'GD05-121'], [1, 'ST01-014'], [4, 'GD05-110'], [2, 'GD02-129'], [1, 'GD05-128']],
  },
  {
    id: 'ug-nu', name: 'UG Nu Gundam', colours: ['blue', 'green'],
    result: "1st of 5 (3-0) · The Goblins Den locals · 10 Nov 2026",
    source: 'https://gundam.digilab.cards/decklist/135804',
    main: [[4, 'GD01-008'], [4, 'GD05-027'], [4, 'ST03-008'], [4, 'GD05-029'], [3, 'GD05-023'], [4, 'ST01-001'], [4, 'GD05-019'], [2, 'GD03-001'], [3, 'GD05-020'],
      [4, 'GD05-017'], [4, 'ST01-010'], [4, 'GD05-085'], [2, 'GD01-100'], [2, 'ST02-016'], [2, 'GD05-125']],
  },
  {
    id: 'uw-sf-blockers', name: 'UW SF Blockers', colours: ['blue', 'white'],
    result: '1st of 7 (3-0) · Meruru locals · 12 Dec 2026',
    source: 'https://gundam.digilab.cards/decklist/164620',
    main: [[4, 'GD06-064'], [3, 'GD06-077'], [4, 'GD04-077'], [4, 'GD05-010'], [4, 'ST04-001'], [2, 'GD04-068'], [2, 'GD06-002'], [2, 'GD01-066'], [4, 'GD05-002'],
      [4, 'ST04-010'], [3, 'GD06-082'], [4, 'GD05-081'], [4, 'GD01-118'], [1, 'ST01-014'], [2, 'GD01-100'], [3, 'GD06-130']],
  },
  {
    id: 'uw-orb', name: 'UW Orb Aggro', colours: ['blue', 'white'],
    result: "2nd of 7 · Eagle's Nest online · 19 Nov 2026",
    source: 'https://gundam.digilab.cards/decklist/138393',
    main: [[4, 'GD05-015'], [1, 'GD06-064'], [4, 'GD06-016'], [4, 'GD05-016'], [3, 'GD02-079'], [4, 'GD05-003'], [4, 'GD05-010'], [3, 'GD05-004'], [2, 'GD06-002'],
      [4, 'GD05-002'], [4, 'GD05-082'], [2, 'GD06-082'], [4, 'GD05-081'], [4, 'GD01-118'], [1, 'GD01-100'], [2, 'GD05-123']],
  },
  {
    id: 'rw-aerial-justice', name: 'RW Aerial / Justice', colours: ['red', 'white'],
    result: "1st of 11 (4-0) · Bandito's Cards locals · 12 Nov 2026",
    source: 'https://gundam.digilab.cards/decklist/136342',
    main: [[4, 'GD06-064'], [4, 'GD01-086'], [3, 'ST04-006'], [4, 'GD04-068'], [4, 'ST13-006'], [4, 'GD01-066'], [3, 'GD06-033'], [4, 'ST04-011'], [4, 'ST13-012'],
      [4, 'ST03-013'], [4, 'GD01-118'], [4, 'GD05-110'], [4, 'GD02-129']],
    resources: [[10, 'R-009']],
  },
  {
    id: 'gp-sazabi', name: 'GP Sazabi', colours: ['green', 'purple'],
    result: '1st of 7 (2-1) · El-Kubo TCG locals · 5 Dec 2026',
    source: 'https://gundam.digilab.cards/decklist/162582',
    main: [[4, 'ST03-008'], [4, 'ST03-006'], [4, 'GD02-054'], [4, 'GD06-062'], [4, 'GD03-056'], [1, 'GD05-060'], [4, 'GD02-055'], [4, 'ST13-001'], [4, 'GD05-049'],
      [4, 'ST05-010'], [4, 'GD05-093'], [3, 'ST13-011'], [2, 'GD05-114'], [4, 'GD05-129']],
  },
  {
    id: 'pw-destiny', name: 'PW Destiny', colours: ['purple', 'white'],
    result: "1st of 4 (2-0) · Castillo's Collectibles locals · 5 Dec 2026",
    source: 'https://gundam.digilab.cards/decklist/162420',
    main: [[4, 'GD06-064'], [2, 'GD01-086'], [4, 'ST09-001'], [2, 'GD02-079'], [1, 'GD06-058'], [2, 'ST09-006'], [3, 'ST04-001'], [3, 'ST09-007'], [3, 'ST09-002'],
      [2, 'GD06-050'], [4, 'GD04-050'], [1, 'GD05-055'], [4, 'ST04-010'], [1, 'GD04-093'], [4, 'ST09-008'], [3, 'GD01-118'], [1, 'ST05-014'], [1, 'ST09-009'],
      [2, 'GD05-114'], [3, 'ST09-010']],
  },
]

export const expand = (l: [number, string][]) => l.flatMap(([n, id]) => Array<string>(n).fill(id))
