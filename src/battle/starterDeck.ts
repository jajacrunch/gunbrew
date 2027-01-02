// A simple blue/white deck from the first starter set, used by both sides in the guided game.
import { expand } from './aiDecks'

export const STARTER: [number, string][] = [
  [4, 'ST01-001'], [4, 'ST01-002'], [4, 'ST01-003'], [4, 'ST01-004'], [4, 'ST01-005'], [4, 'ST01-006'], [4, 'ST01-007'],
  [4, 'ST01-008'], [4, 'ST01-009'], [4, 'ST01-010'], [4, 'ST01-011'], [3, 'ST01-012'], [3, 'ST01-015'],
]
export const starterList = (name: string) => ({ name, main: expand(STARTER), resources: expand([[10, 'R-001']]) })
