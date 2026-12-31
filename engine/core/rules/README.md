# How to read the core rules specification

Written before any engine code. Rule numbers are those of comprehensive rules 1.10.0; `1.0/x` is rule x as numbered in version 1.0.
Nothing here is the publisher's text. FIX- cards are invented for tests and are not real cards.

| File | Holds |
|---|---|
| rules.csv | one row per numbered rule: `test`, or `na` with a reason |
| scenarios.csv | setup, steps and expected result, one row per test |
| fixtures.csv | every FIX- card the scenarios use |
| switches.csv | behaviour that differs between rules versions, old and new |
| qa_coverage.csv | one row for each official answer: the tests that ask it, or the reason why none is needed; counted by tools/check_coverage.py |
| fires.csv | one row for each effect of a real card and for each piece of it: a game in which it does something; written by `gundam fires search`, held by tests/fires.rs (docs/VALIDATION.md) |
| wording_changes.csv | rules-text changes judged to change nothing in play |
| qa_na.csv | official rule Q&A that needs no scenario, with the reason |
| OPEN_QUESTIONS.md | unsettled readings and those settled since, each with the scenarios that depend on it |
| REVIEW.md, review_log.csv | the independent review of 2026-12-24 and, at its end, what was changed because of it |

`python tools/check_rules.py` checks the links between them and prints all counts.

## Defaults of a scenario

Whatever a setup does not mention has these values.

- Two players, P1 and P2, rules 1.10.0, every switch at its new behaviour. P1 is Player One, the active player. Turn 7, main phase, nothing waiting to resolve, no battle running.
- Each player has: hand empty; deck 20 FIX-FILL; resource deck 4 FIX-RES; resource area 6 active FIX-RES (so the player's Lv. is 6); base section empty; shield section 3 FIX-FILL; battle area, trash and removal area empty; no tokens listed.
- A listed Unit or Base is active, undamaged, without a Pilot, and entered on an earlier turn. `new` means it entered this turn, `rested` and `dmg 2` say what they say, `U+P` is Unit U with Pilot P under it.
- `shields: A, B, C` lists from the top (first to be hit) to the bottom. `deck: A, B, ...` lists from the top; `...` means FIX-FILL below.
- States need not be reachable from a legal deck.
- Battle royale: three players P1, P2, P3 in turn order, P1 active, last-player-standing rules; each with the defaults above.
- Team battle: Team One is P1 (leader, right seat) and P2 (left seat), Team Two is P3 (leader, right seat) and P4 (left seat); Team One is the active team. The shield area belongs to the team: base section empty, eight Shields FIX-FILL taken in turn from both decks. Everything else is per player as above.
- "Battle at the X step" means a Unit attack that has got that far, with nothing used on the way.

## Words used in steps and results

| Word | Meaning |
|---|---|
| play, pair, attack, block, activate, pass, end main | the player actions; each one is an explicit engine action |
| resource choice | which Resources to rest for a cost is a choice when they differ (normal or EX) |
| choose | a target or card choice, its own action |
| order | choosing which of several waiting effects resolves next |
| offered / not offered | is, or is not, in `legal_actions` at that moment |
| destroyed | goes to the owner's trash and counts as destroyed. An effect that puts a card from the field into the trash destroys it too (5-10-1); only what rules management removes, because the area is full, is not destroyed (5-10-4) |
| sees / hidden | what `observation(state, player)` may show |
| refused | the engine returns an error and the state is unchanged |

Unless a result says otherwise, everything it does not mention is unchanged.

## Columns

- `rules`: rule numbers the scenario tests, separated by spaces.
- `switches`: `name=old` or `name=new`; empty means all new.
- `source`: rule, Q&A numbers (`Q56`), documents, and `OQ-n` when the result depends on an open question or on one that has been settled since. "Shape of" names a real card whose text the fixture imitates.
- `first_version` in rules.csv: `1.0` means the same number since 1.0; `1.0 as 3-1-2` means renumbered in 1.1.0.
- `from_version` in switches.csv: the first rules version with the new behaviour, or `page` and a date when an official page made the change and the rulebook did not.
- `confidence` in switches.csv is about the old and new behaviour in play, not about the date of the text: `unknown` means the old behaviour is a guess or contradicted, see OPEN_QUESTIONS.md. "Not observable" in `evidence` means that no card legal at the time can show the old behaviour.
- `na_reason` starts with its class: heading, covered, renumbered, definition, physical, example, print.
