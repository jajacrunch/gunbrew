# Review of the card specification of GD03-067 to GD03-132 and ST09

Independent check of the cases against the card pages and official answers saved in data/, 2026-12-25, as of commit e491a3d, by somebody who wrote none of them.
`src/`, `tests/`, `cards/sets/` and `cards/fixtures.ron` were not opened. Notation: rules/README.md. The numbers go on from REVIEW_4.md; card texts are given in
our own words. The verdict on every case is in `review_log_5.csv`; "new" there marks a case that this review added and that nobody else has read yet. The reviewer
has written the rows and the cases of GD04 afterwards: **those are not reviewed yet.**

## What was checked

| Item | Count | Result |
|---|---|---|
| rows of cards.csv (ST09, with its tokens and Resources) | 14 | compared with the en and jp pages by an own script: name, Lv., cost, AP, HP, colour, type, traits, zone, link condition, keywords, timings. No wrong value |
| cases of GD03.csv, 067 to 132 | 267 | 265 right, 2 weak |
| cases of ST09.csv | 30 | 30 right |
| together | 297 | 295 right, 2 weak, 0 unclear, 0 wrong |
| cases added by the review before (CS-068 to CS-070) | 3 | 3 right |
| cards with an effect | 75 | every promise of the text looked for among the cases: one was missing, on three cards |
| en and jp text of the 75 cards | 75 | two differences, both known: GD03-120 (SO-19), GD03-129 (SO-20) |
| open questions SO-19 and SO-20 | 2 | agreed with both; none is settled |

For each card both texts and the answers on it were read first and the result worked out before the expected one was read.

**Safe to build the cards on: yes.** No expected result and no table value was wrong.

## Findings

| Finding | Kind | Case | What was the matter | Change |
|---|---|---|---|---|
| CS-074 | weak | GD03-089-03 | GD03-108 is played twice for its effect, and the result was silent about the two tokens that come with it | the result says it |
| CS-075 | weak | GD03-108-01 | the text gives the token a trait and its page shows another one (fact err-t-013-en); no case said which | the result and the source name it |
| CS-076 | missing | GD03-081-05, GD03-082-05, GD03-120-06 | the text asks for either of two traits, and every case used the first one: (UN) could be left out and nobody would notice. The first Units with it came in GD04 | new, with the Unit GD04-071 |

## The open questions

| Finding | Question | Verdict |
|---|---|---|
| CS-077 | SO-19 | agreed: A. The Japanese text looks back, with nearly the words of ST12-016, whose English text looks back as well and on which Q453 reads the past. An effect that waited for a later battle would say "when" |
| CS-078 | SO-20 | agreed: A. The Japanese text has the plain word for friendly. An engine that is written for a game of two players loses nothing by either reading |
