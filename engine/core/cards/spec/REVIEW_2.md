# Review of the card specification of ST05, ST06 and GD02-001 to GD02-072

Independent check of the cases and table rows of the second group against the card pages and official answers saved in data/, 2026-12-25, as of commit 2bc95b7.
`src/`, `tests/`, `cards/sets/` and `cards/fixtures.ron` were not opened. Notation: rules/README.md. The numbers go on from REVIEW.md; card texts are given in our own words.
The verdict on every case is in `review_log_2.csv`. The reviewer has written the cases of GD02-073 to GD02-130 afterwards: **those are not reviewed yet.**

## What was checked

| Item | Count | Result |
|---|---|---|
| rows of cards.csv (ST05, ST06, GD02, with the tokens and Resources of these sets) | 171 | compared with the en and jp pages by an own script: Lv., cost, AP, HP, colour, type, traits, zone, link condition, keywords, timings, has_effect. No wrong value. Known difference in form: a dash for AP is 0 (SO-1) |
| cases of ST05.csv | 54 | 54 right |
| cases of ST06.csv | 65 | 65 right |
| cases of GD02.csv, 001 to 072 | 178 | 172 right, 6 weak |
| together | 297 | 291 right, 6 weak, 0 unclear, 0 wrong |
| cards with an effect | 80 | every promise of the text looked for among the cases: three were missing |
| en and jp text of the 80 cards | 80 | no difference in play |
| open questions SO-9 to SO-13 | 5 | agreed with all; SO-10 is settled |

For each card both texts and the answers on it were read first and the result worked out before the expected one was read.

**Safe to build the cards on: yes.** No expected result and no table value was wrong.

## Findings

| Finding | Kind | Case | What was the matter | Change |
|---|---|---|---|---|
| CS-048 | weak | GD02-009-01 | the steps did not say which rested Unit takes the first 2 damage; with FIX-U34 the last sentence of the result would have been false | the choice is named, and the result with it |
| CS-049 | weak | GD02-040-02 to -06 | the attacker GD02-037 has <Breach 1>, but the result was silent about it and, but for -02, about the enemy Unit that is destroyed. What a case does not mention counts as unchanged | P2 has a Base in the four cases with an attack of P1, and all results are complete |
| CS-050 | missing | ST06-013-09 | no case showed that the protection ends with the turn | new |
| CS-051 | missing | GD02-058-04 | no case had the 1 damage destroy the chosen Unit: the draw and the discard follow all the same | new |
| CS-052 | missing | GD02-040-08 | <Support> may choose a Unit of the teammate, which no case and no scenario of the rules showed | new |

## The open questions

| Finding | Question | Verdict |
|---|---|---|
| CS-053 | SO-9 | agreed: A |
| CS-054 | SO-10 | agreed: A, and settled. Q240 counts two Command cards in the trash that print the trait only next to their Pilot part. OPEN.md says so now |
| CS-055 | SO-11 | agreed: A. Q175 is on a text of the same build |
| CS-056 | SO-12 | agreed: A. Q376, Q397 and Q530 treat the [Main] of a Command card that something else activates as the effect of a Command |
| CS-057 | SO-13 | agreed: A, by 10-1-6-4. No answer names the card |

New since then: SO-14 (GD02-096, GD02-110) and SO-15 (GD02-104), both in OPEN.md.
