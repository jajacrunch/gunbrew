# Review of the card specification of GD02-073 to GD02-130

Independent check of the cases against the card pages and official answers saved in data/, 2026-12-25, as of commit 08b89a4, by somebody who wrote none of them.
`src/`, `tests/`, `cards/sets/` and `cards/fixtures.ron` were not opened. Notation: rules/README.md. The numbers go on from REVIEW_2.md; card texts are given in
our own words. The verdict on every case is in `review_log_3.csv`; "new" there marks a case that this review added and that nobody else has read yet.

## What was checked

| Item | Count | Result |
|---|---|---|
| cases of GD02.csv, 073 to 130 | 217 | 213 right, 4 weak, 0 unclear, 0 wrong |
| cases added by the review before (ST06-013-09, GD02-040-08, GD02-058-04) | 3 | 3 right |
| cards with an effect | 54 | every promise of the text looked for among the cases: two were missing, and on four cards nothing showed that "your" leaves out the teammate |
| en and jp text of the 54 cards | 54 | one difference: GD02-104 (SO-15) |
| open questions SO-14 and SO-15 | 2 | agreed with both |

For each card both texts and the answers on it were read first and the result worked out before the expected one was read.

**Safe to build the cards on: yes.** No expected result was wrong.

## Findings

| Finding | Kind | Case | What was the matter | Change |
|---|---|---|---|---|
| CS-058 | weak | GD02-103-01, GD02-117-01 | the [Burst] takes one card from the trash, but only one fitting card lay there: taking two would not have shown | two fitting cards and a third Shield; one card is taken each time, and the third [Burst] finds none |
| CS-059 | weak | GD02-111-02 | P1 had no Unit, so nothing showed that the Unit to destroy has to be an enemy one | P1 has a Unit, which is not offered |
| CS-060 | weak | GD02-125-02 | only one red card was in the hand: discarding two would not have shown | a second red card |
| CS-061 | missing | GD02-083-05, GD02-089-05, GD02-092-05, GD02-105-05 | the text asks for a card of the player ("your"); no case had one of the teammate, which "friendly" would include | new |
| CS-062 | missing | GD02-085-06, GD02-093-06 | the effect watches the paired Unit only; no case had another own Unit recover HP or destroy the enemy Unit | new |

## The open questions

| Finding | Question | Verdict |
|---|---|---|
| CS-063 | SO-14 | agreed: A. Three later cards have the same wording (GD03-051, GD03-130, GD04-050), and none of the answers on them (Q227, Q255, Q286, Q297, Q400) speaks of a cost that cannot be paid |
| CS-064 | SO-15 | agreed: A. Of all cards up to GD06 it is the only one whose English text sends several looked-at cards to the bottom without naming chance, which looks like an omission of the translation. Overruled on 2026-12-27: 4-1-6 had been overlooked, see SO-15 |
