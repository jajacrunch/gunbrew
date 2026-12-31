# Review of the card specification of ST07, ST08 and GD03-001 to GD03-065

Independent check of the cases and table rows of the third group against the card pages and official answers saved in data/, 2026-12-25, as of commit 3d0754e, by
somebody who wrote none of them. `src/`, `tests/`, `cards/sets/` and `cards/fixtures.ron` were not opened. Notation: rules/README.md. The numbers go on from
REVIEW_3.md; card texts are given in our own words. The verdict on every case is in `review_log_4.csv`; "new" there marks a case that this review added and that
nobody else has read yet. The reviewer has written the cases of GD03-067 to GD03-132 and ST09 afterwards: **those are not reviewed yet.**

## What was checked

| Item | Count | Result |
|---|---|---|
| rows of cards.csv (ST07, ST08, GD03, with the tokens and Resources of these sets) | 180 | compared with the en and jp pages by an own script: name, Lv., cost, AP, HP, colour, type, traits, zone, link condition, keywords, timings, Pilot part, has_effect. No wrong value. Known differences in form: a dash for AP is 0 (SO-1); T-013 carries the trait of its erratum |
| cases of ST07.csv | 53 | 53 right |
| cases of ST08.csv | 50 | 50 right |
| cases of GD03.csv, 001 to 065 and T-014 | 197 | 184 right, 13 weak |
| together | 300 | 287 right, 13 weak, 0 unclear, 0 wrong |
| cases added by the review before (CS-061, CS-062) | 6 | 6 right |
| cards with an effect | 80 | every promise of the text looked for among the cases: three cases added |
| en and jp text of the 80 cards | 80 | no difference in play |
| open questions SO-16 to SO-18 | 3 | agreed with all; none is settled |

For each card both texts and the answers on it were read first and the result worked out before the expected one was read.

**Safe to build the cards on: yes.** No expected result and no table value was wrong.

## Findings

| Finding | Kind | Case | What was the matter | Change |
|---|---|---|---|---|
| CS-065 | weak | GD03-037-01 to -04 | the Pilot ST03-011 gives AP+1 and <High-Maneuver> when its Unit attacks, and the results were silent about it. What a case does not mention counts as unchanged | GD03-087 in its place: the same trait and values, no text that works here |
| CS-066 | weak | GD03-003-03, GD03-035-04, GD03-035-05, GD03-036-01 | the text of a helper does something that the result left out: AP+1 of GD04-067, the card that GD03-092 puts into the trash, the choice of ST08-010 | the results say it |
| CS-067 | weak | GD03-053-05 | the damage of the two turns adds up to the HP of GD02-062, but the result did not say that it is destroyed | the result says it |
| CS-068 | weak | GD03-022-04, GD03-029-03, GD03-038-04, GD03-049-04, GD03-060-05 (new) | the text speaks of this Unit only; no case had another own Unit do or suffer the same thing | it does so in the case now; a new case for GD03-060 |
| CS-069 | missing | ST08-011-06 | nothing showed that a draw of the teammate is not one of the player | new |
| CS-070 | missing | GD03-052-07 | no case had GD03-052 destroyed by the same battle damage, nor another own Unit deal the damage | new; the effect is carried out all the same (10-1-6-4, as in Q215) |

## The open questions

| Finding | Question | Verdict |
|---|---|---|
| CS-071 | SO-16 | agreed: A. The rested own Unit in battle with an enemy Unit that Q549 describes may as well be an attacker of the own turn, where the card changes nothing |
| CS-072 | SO-17 | agreed: A. Every other effect up to GD06 that takes a card of a kind out of the hand either says "may" or is a price; this one says neither, en and jp |
| CS-073 | SO-18 | agreed: A. In 10-1-1 the price belongs to the effect, and the rested Unit is named by the same card. Still no answer; GD04-041 is the next card that needs it |
