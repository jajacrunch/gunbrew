# Open questions in the cards

Card text that is unclear and that no official answer settles. Written 2026-12-24, before looking at the engine.
"Recommendation" is a reading, not a ruling. Every case that depends on one names it in its source column.
SO-1 and SO-8 were settled by the review of 2026-12-24 (REVIEW.md, CS-039 to CS-046); the others stay open, with the evidence found there.
SO-9 to SO-13 come from ST05, GD02 and ST06 (2026-12-25, again before anybody wrote the cards for the engine); their review of the same day
settled SO-10 and left the other recommendations as they are (REVIEW_2.md). SO-14 and SO-15 come from GD02-073 to GD02-130; their review agreed with both recommendations (REVIEW_3.md); SO-15 was decided anew on 2026-12-27.
SO-16 to SO-18 come from ST07, ST08 and GD03-001 to GD03-065, again before the cards were written for the engine; their review agreed with all three (REVIEW_4.md).
SO-19 and SO-20 come from GD03-067 to GD03-132, again before the cards were written for the engine; their review agreed with both (REVIEW_5.md).
SO-21 to SO-23 come from GD04-001 to GD04-065 (2026-12-25), again before the cards were written for the engine; nobody has reviewed them yet.
SO-30 to SO-103 come from GD04-066 on, ST10 to ST14, EB01, GD05 and GD06, again before the cards were written for the engine; the second reading stands under each question.
SO-104 and SO-105 come from the reviews of the card entries (2026-12-25), after the engine was written, and SO-110 to SO-123 from the cases these reviewers had found missing.
SO-124 to SO-126 come from the review of the engine (2026-12-25); all three are decided. They are inferred, no official answer names these cards.
SO-127 to SO-130 come from an outside reader (2026-12-27). SO-128 is decided (reading A); in the others play has stayed as it was.
Until the evening of 2026-12-25 the cases of a set lay in one file for each author (GD04.csv, GD04_b.csv, GD04_m.csv) and the questions in open/; review/ still names those files.
The invented cards that the cases need and rules/fixtures.csv does not have yet stand at the end.
`OQ-n` are the open questions of the core rules, in rules/OPEN_QUESTIONS.md; `Qn` is the official Q&A.

## SO-1 (settled: A) A Unit whose card shows a dash for AP (GD01-048, GD01-061)

- The card database shows no number for the AP of these two Units, en and jp.
- Reading A: AP 0. The database shows the same dash for the EX Base, whose AP is 0 by rule 5-17-3-1-1. Q34 speaks of Units with AP 0.
- Reading B: the Unit has no AP at all, so bonuses have nothing to add to and it could not deal battle damage.
- Settled by the token pages: T-012, T-014 and T-030 show the same dash, and the cards that deploy them (GD02-043, GD02-044, GD03-020, GD03-044, GD06-070)
  state AP 0 for them, en and jp.
- Result: A. cards.csv holds 0 and says so in its note.
- If wrong: a bonus from another card would not let these Units deal damage.

## SO-2 An effect "during this battle" outside a battle (ST02-013, ST03-014, GD01-058, GD01-082, GD01-127)

- These effects are used in action steps. The end phase has an action step too (9-1), and no battle runs there.
- Reading A: they may be used there. The effect has no battle to last for, so it changes nothing; the price is paid.
- Reading B: they cannot be used there, since the effect could do nothing.
- For A: 10-2-1 and 10-2-2 stop an effect only for an unmet condition or a missing target, and neither is the case. Q303, Q304, Q315 and Q324 let a
  player pay for an effect whose rest cannot be done; Q540 refuses a battle effect for want of a target and names no other reason.
- No ruling speaks of such an effect outside a battle.
- Recommendation: A.
- If wrong: a player could not throw such a card away in the end phase. No effect on battles.

## SO-3 When the AP of the enemy Unit is read for a protection from battle damage (ST03-014, GD01-091)

- Both stop battle damage from enemy Units up to a certain AP.
- Reading A: AP at the moment the damage would be dealt.
- Reading B, for ST03-014 only: AP at the moment the Command is played.
- For A: the text names enemy Units in general and not one chosen Unit, and Q133, Q136, Q375 and Q509 re-read conditions during the battle.
  None of them names a protection of this kind.
- Recommendation: A for both.
- The same question comes back with HP: GD02-040 protects one own Unit from enemy Units with few HP. Read alike, the HP when the damage would be dealt
  (GD02-040-04). GD02-006 and ST06-013 ask for the Lv., which nothing in these sets changes.
- If wrong: lowering the attacker's AP after the Command would come too late.

## SO-4 GD01-103, whose two prints do not say the same: does it need an active enemy Unit

- The Command rests one friendly (Earth Federation) Unit and one enemy Unit.
- Reading A: both have to be active. The English card asks for that of each of the two.
- Reading B: only the friendly Unit has to be active; a rested enemy Unit may be chosen and nothing happens to it. The Japanese card asks for it only of the friendly Unit.
- Q153 speaks of the friendly Unit only and settles nothing here.
- The two prints really differ: on EB01-072 and EB01-085, which have the same Japanese construction, the English text asks for it on the own side only.
  No erratum changes this, and no saved document says which language decides.
- Recommendation: each print holds where it is legal. In en only English cards may be used (`f:region-lang-en`): A. In jp only Japanese ones (`f:region-lang-jp`): B;
  a rested enemy Unit stays as it is (1-3-2-1), and both Units have to be there in either print (Q153, 10-1-8-1-1). Decided on 2026-12-27, inferred.
- No reading fits asia-en, zh-tw and th. Both prints may lie in one deck there (`f:region-lang-asia`), and a card number does not say which one a copy is. The engine refuses
  the card in these regions, as a Pilot too, and names this question.
- In the code: two texts of the entry, each with its `regions` and the number of this question.
- Tests: tests/cards_prints.rs; the cases GD01-103-01 to 05 are about the English print.
- It is not the only such card. Every card with a text for each print is listed in docs/GAPS.md ("Cards refused in a region"), which tools/gaps.py makes from the entries; each has a question here.
  Both prints of every card were compared on 2026-12-27, all 871 different wordings: there are three so far, SO-4, SO-15 and SO-105. A new set can bring more.
- If wrong: with only rested enemy Units in play, the Command could be played in en to rest an own Unit, or could not in jp.

## SO-5 The second half of GD01-122 when the first half has no target

- The Command returns an enemy Unit with HP 2 or less; with a Link Unit in play it is an enemy Unit with HP 4 or less in place of that.
- Reading A: the second half replaces the first (10-1-9-1-1). With a Link Unit there is one choice, HP 4 or less, and the card can be played when only that choice has a target.
- Reading B: the first choice has to be possible as well, or the card cannot be played (10-1-8-1-1).
- Reading C: both halves are carried out and two Units go back.
- For A: "instead" is the word of a replacing effect, in en and jp. C would need a "Then".
- C is ruled out by Q247 (GD03-109, built the same way): with the condition met, one Unit is dealt the damage. Q248 and Q251 allow the wider choice only if
  the condition is met as the card is played. Between A and B no ruling decides.
- Recommendation: A. The condition is read when the card is played and again when it is resolved, as in OQ-27.
- If wrong: with B the card is dead against a lone Unit with HP 3 or 4.

## SO-6 When the triggers of the Unit destroyed for GD01-002 are resolved, and when it leaves its place

- GD01-002 may destroy an own Link Unit while it is being played.
- Reading A: the Unit is destroyed before the Lv. is checked, so its place in the battle area is free for GD01-002. Its [Destroyed] effect waits until the card has been played and is resolved together with what the deployment triggers, in the order its owner likes.
- Reading B: the [Destroyed] effect is resolved at once, before GD01-002 is deployed.
- For A: Q349 (GD05-018) puts an effect triggered while paying for a Unit at the same time as the [Deploy] effects of that Unit.
  It does not speak of a Unit destroyed on the way.
- Recommendation: A.
- If wrong: with GD01-005 the Pilot would be back and a card discarded before GD01-002 is in play. In the first set only the order differs, not the result.

## SO-7 AP reductions that were there before GD01-090 starts to protect

- While linked, enemy effects cannot reduce the AP of the Unit. A reduction "during this turn" may already lie on it when the Pilot is paired.
- Reading A: the protection covers every enemy reduction as long as the Unit is linked, older ones too. They count again if the link ends in the same turn.
- Reading B: it only stops reductions that would begin while it is linked.
- For A: it is a constant effect (10-1-5) about the value of the AP, not about an event, and values are worked out anew each time.
- Against A: GD02-009 uses the same word for an event, a reduction by an enemy effect. No ruling exists, and no other card has this protection.
  This is the weakest of the eight; a ruling could change GD01-090-06.
- Recommendation: A.
- If wrong: pairing this Pilot would not win back AP lost earlier in the turn.

## SO-8 (settled by analogy: A) GD01-094 when both Units are destroyed

- While its own Unit attacks, damage that destroys an enemy Link Unit lets it draw.
- Reading A: it draws even if its own Unit is destroyed by the same battle damage.
- Reading B: the Unit has left, so nothing is drawn.
- For A: Q115 (ST02-003), Q144 (ST02-011) and twelve later answers (Q169, Q190, Q215, Q217, Q241, Q343, Q377, Q436, Q438, Q449, Q452, Q508) say so for
  effects of the same kind, none the opposite; the rule is 8-5-3-2-3 with 10-1-6-4. None names this card.
- Result: A.
- If wrong: one card less in an even trade.

## SO-9 (settled by the Japanese page) GD02-053 prints <Suppression> in square brackets

- The English page shows the word in square brackets, as it shows names; every other card has keyword brackets.
- Reading A: it is the keyword effect. Reading B: a name or a slip without effect.
- For A: the Japanese page has keyword brackets, and both pages add the reminder text of the keyword. The errata name no such card.
- Result: A. The table lists the keyword too.
- If wrong: the Unit would destroy one Shield at a time.

## SO-10 (settled: A) Does a Command card with a trait count as "a card" of that trait (ST06-009, GD02-061, GD02-070)

- These three effects ask for a card with a trait, not for a Unit card or a Pilot card: one on top of the deck, two in the trash.
  Command cards with a Pilot part print a trait next to that part.
- Reading A: the trait belongs to the card everywhere, so such a Command card counts.
- Reading B: the trait belongs to the Pilot part and exists only while the card is paired.
- For A: rule 2-5-4 names these Command cards among the cards that carry traits, and 2-5-3 makes no difference by place.
  Later cards look for Command cards of a trait in the trash, the hand or the deck (GD03-080, GD04-020, GD04-075, GD05-033, GD05-069), which only works with A.
- Against A: Q161 and Q162 do not let such a card pass for a Pilot card off the field. They speak of the type, not of the trait.
- Settled by Q240 (GD03-089): it counts GD03-107 and GD03-108 in the trash as cards of a trait, and both are Command cards that print it only next to
  their Pilot part.
- Result: A. GD02-099 counts such cards in the trash as well (GD02-099-02).
- If wrong: ST06-009 could not take ST06-011 or ST06-013, and GD02-061 and GD02-070 would need another card in the trash.

## SO-11 GD02-058, the discard after "Then" when no damage was dealt

- On arrival it damages one own Unit; "if you do" it draws 1; "then" it discards 1.
- The damage can be reduced to none (FIX-URED; none of the cards up to GD02 does so to an own effect). By 5-21-2-1 no damage was dealt.
- Reading A: the discard hangs on the same "if you do" as the draw: neither happens.
- Reading B: "then" stands for itself (5-20-2): no draw, but 1 is discarded.
- For A: Q175 on GD02-021, which has the same order of parts: without the first part the one after "then" does not happen either.
- Against A: in GD02-021 the part after "then" is a draw with a condition of its own, and the answer gives no reason.
- Recommendation: A.
- If wrong: one card less in the hand, in a rare position.

## SO-12 GD02-064 against the [Burst] of a Command card

- In its own turn, with enough cards in the trash, it takes no effect damage from enemy Commands. In that turn the enemy's Bursts come up as well.
- Reading A: "Command" means a command effect, [Main] or [Action]. A [Burst] with a text of its own (ST05-014) still hurts;
  one that activates the [Main] effect of its card (FIX-SMAIN) does not.
- Reading B: whatever a Command card does is stopped, its [Burst] too.
- For A: rule 3-4-1 keeps the bare word for a card whose command effect is being carried out and says "Command card" otherwise. 3-4-6-3-1 treats a command effect
  that something else activates as a Command effect.
- For B: nothing but the plain sense of the word. No ruling exists for this card or this wording.
- Another engine (docs/COMPARISON.md) takes the other reading: the opinion of its authors, no source.
- Recommendation: A.
- If wrong: 1 damage less from ST05-014.

## SO-13 GD02-010 when the damage destroys it

- When it receives enemy effect damage it lets its owner draw 1.
- Reading A: it draws even if this damage destroys it. Reading B: the Unit has left, so nothing is drawn.
- For A: the damage was received before the Unit was destroyed, and 10-1-6-4 carries out an effect that is waiting when its card leaves. The answers in SO-8 follow
  the same rule for battle damage. None names this card.
- Recommendation: A.
- If wrong: one card less.

## SO-14 GD02-096 and GD02-110 when the cost of the chosen card cannot be paid

- Both let the player choose a Unit card in the own trash and deploy it by paying its cost. Neither says what happens if there are too few active Resources.
- Reading A: every card that fits may be chosen, for only the target decides whether the effect can be used (10-1-8-1-1, 10-2-2). If the cost cannot be
  paid, nothing is rested and nothing is deployed (1-3-2); the card stays in the trash.
- Reading B: only a card whose cost can be paid may be chosen; without one, GD02-110 cannot be played.
- For A: nothing in the text limits the choice by the cost. For B: nothing but the wish not to waste a card. The answers on such effects (Q193, Q227,
  Q286) say only that the cost is really paid and that the [Deploy] effect works. GD03-051, GD03-130 and GD04-050 have the same wording; the answers on them
  (Q227, Q255, Q286, Q297, Q400) do not speak of a cost that cannot be paid either.
- A player who can pay has to: only the choice of GD02-096 is optional, and an instruction without "may" is carried out as far as possible (10-1-3).
- The Lv. of the player is not asked for: the card is deployed, not played (5-8-1), and both texts speak of the cost only (GD02-110-05). No answer says so.
- Recommendation: A.
- If wrong: a wasted choice would not be on offer, and GD02-110 would be dead more often. No other effect on the game.

## SO-15 GD02-104, whose two prints do not say the same: the order of the cards it puts on the bottom

- It looks at three cards, puts one back on top and the others on the bottom. The Japanese card says that they go there at random, the English one says nothing
  about the order.
- Reading A: at random, unknown to both players. Reading B: the player chooses the order, and knows it.
- Until 2026-12-27 this entry recommended A for both prints, and the review agreed (REVIEW_3.md, CS-064). Both had overlooked 4-1-6: several cards that are put into one place
  together are ordered by their owner, as long as nothing else is said. So the English card is not silent by mistake for all we know: what it leaves out, that rule says.
- No erratum and no answer names the card. All other cards of these sets that return several looked-at cards to the bottom name chance in both languages.
- Recommendation: each print holds where it is legal, as in SO-4. In en (`f:region-lang-en`) B, in jp (`f:region-lang-jp`) A (5-13-1). Decided on 2026-12-27, inferred.
- The order is a choice only if at least two cards are left for the bottom. With two cards in the deck one is left, and with a single one nothing is divided at all (1-3-2, OQ-8), in either print.
- In en the player knows the two lowest cards and how they lie; nobody else sees them (4-2-2).
- In asia-en, zh-tw and th both prints may lie in one deck (`f:region-lang-asia`). The card is refused there, and the refusal names this question.
- In the code: two texts of the entry, `OneOnTopAnyOrder` in the English one and `OneOnTop` in the Japanese one (`look` in src/effects.rs).
- Cases: GD02-104-01 to 07 are about the English print, 08 to 10 about the Japanese one; the refusal is in tests/cards_prints.rs.
- If wrong: the player would know, or not know, the two lowest cards of the deck, which matters only when it is nearly empty or shuffled no more.

## SO-16 ST07-013 when no enemy Unit is attacking

- The Command, for action steps only, chooses a rested friendly (CB) Unit and makes it the attack target of the enemy Unit that is battling. In the own turn
  the enemy Unit in the battle is the one attacked and has no attack target; in the action step of the end phase there is no battle at all.
- Reading A: it can be played as long as a Unit can be chosen, and then changes nothing.
- Reading B: it cannot be played, since it could do nothing.
- For A: only the condition and the target decide (10-2-1, 10-2-2), as in SO-2, and the only thing chosen is the friendly Unit. Q549 allows a choice that
  changes nothing, and what it describes, a rested own Unit in battle with an enemy Unit, is an attacker of the own turn as well as a target of the enemy's.
  For B: Q540 refuses a battle effect, but for want of a target.
- Recommendation: A.
- If wrong: a player could not throw the card away in the own turn. No effect on battles.

## SO-17 ST08-006, the card to be returned from the hand

- When it attacks the player, one (Earth Federation) Unit card is to be shown and put under the deck; if that is done, its player draws 2. There is no "may".
- Reading A: with such a card in the hand the player has to do it (10-1-3). Without one nothing happens.
- Reading B: the player may leave it, since nobody else can see whether there is such a card in the hand.
- For A: the rule on instructions without "may", and Q474, which allows no refusal beyond the words of the card. All other effects up to GD06 that take a card of
  a kind out of the hand say "may" (GD02-003, GD02-021, GD04-019, EB01-030, EB01-034, ST10-014, ST13-011) or are the price of an effect (GD01-023); this card
  alone does not, in English and Japanese (counted by script). For B: nothing in the rules or the answers; no answer names the card.
- Recommendation: A. If nothing is returned, the other players then know that the hand holds no such card; the engine may show that.
- If wrong: a player could keep the card and the draw would be lost. No card of GD03 takes a card of a kind from the hand.

## SO-18 GD03-038 when it rests itself for <Support>

- In the own turn, when it is rested by an effect, one own (ZAFT) Unit gets AP+2. The card has <Support 1> itself, whose price is to rest it.
- Reading A: that counts, so each use of <Support> brings the bonus as well.
- Reading B: the player pays a price; only an effect that says "rest" about this Unit counts.
- For A: by 10-1-1 the price is a part of the effect, and <Support> is an effect of the card (13-1-3-1); the two texts stand on the same card, too.
  For B: 10-1-7-2 keeps the price before the colon apart from what the player gets for it.
- No answer names the card. Q323 and Q354 only say that a card which is rested already, or arrives rested, is not rested by the effect.
- Another engine (docs/COMPARISON.md) takes the other reading: the opinion of its authors, no source.
- Recommendation: A.
- If wrong: AP+2 less each time <Support> is used. GD04-041 has the same words and the same question (GD04-041-03).
- For GD04-041 the question comes up with <Blocker> too: whoever uses it rests the Unit for it (8-3-1, 13-1-4-1). Reading A holds there as well, so the Unit becomes active
  again after its block. Decided on 2026-12-25, inferred; GD04-041-05 shows it.

## SO-19 GD03-120, a Unit destroyed before the Command or after it

- The Command, for the main phase, sets one rested friendly Unit active. Its condition is a battle of this turn in which the damage of a friendly Unit destroys an enemy one.
- Reading A: a condition on what has happened. Such a battle must have taken place earlier in the turn; before it the effect is not offered (OQ-27, Q245).
- Reading B: the Command waits. It is played at any time of the main phase, and the next such battle of the turn, or each of them, sets a Unit active.
- The languages do not agree well: the English text has the present tense and could be read either way; the Japanese one speaks of something that has been done.
- For A: the Japanese text. ST12-016 has the same Japanese construction and its English text says "has destroyed"; Q453 there asks for the state at the
  time of the battle, so it looks back. Texts that wait for a later battle open with "when" in both languages (GD04-002, GD04-035, GD05-002).
- For B: only the English tense. No erratum and no answer names the card.
- A battle in which both Units are destroyed counts (GD03-120-03): Q452 says so for ST12-016.
- Another engine (docs/COMPARISON.md) takes the other reading: the opinion of its authors, no source.
- Recommendation: A.
- If wrong: the Command could be played before the attack, and the choice would come later.

## SO-20 GD03-129 and a Unit of the teammate

- The Base looks at effect damage to "your friendly" (Tekkadan) or (Teiwaz) Units. For a game of two players this makes no difference.
- Reading A: every friendly Unit counts, that of the teammate too (12-3-10). Reading B: only the Units of the Base's owner (12-3-11).
- For A: the Japanese text has the plain word for friendly and no "own". For B: the English "your".
- Of all cards up to GD06 no other English text joins the two words (counted by script). No erratum and no answer names the card.
- Recommendation: A.
- Looked at again on 2026-12-27, when both prints of every card were read side by side: no text for each print. The Japanese card is clear. The English one is not: 12-3-10 and 12-3-11
  define "friendly" and "your", not the two together, and "friendly to you" is a possible sense. So the Japanese print helps, and for en A is inferred.
- If wrong: in a team battle one card less from the deck when the teammate's Unit receives effect damage.

## SO-21 GD04-024, the trait of the Command card

- The text lets the player take one (Academy) Unit card "/" Command card from the three top cards of the deck.
- Reading A: the trait is asked of both kinds, and one card is taken in all. Reading B: any Command card will do.
- For A: the Japanese text sets the trait off with a comma before the two kinds, so it belongs to both. GD04-049 has
  the same slash for one Unit or one Base; the English text goes on with "it", one card. For B: only that the English text could be read so.
- Q476 speaks of fitting cards and does not say which ones fit.
- Recommendation: A.
- If wrong: a deck with Commands of other traits would find a card more often.
- Second reading (review/GD04.md): agreed, A. The Japanese text of GD04-049 is built the same way: there the Lv. limit before the comma holds for the Unit and
  for the Base, and only one of them is chosen.

## SO-22 GD04-057, when the number of cards in the trash is read

- When it is deployed, one enemy Unit loses AP for the turn, 1 for each Unit card of a certain name in the own trash.
- Reading A: the number is read once, when the effect is carried out. Reading B: it follows the trash for the rest of the turn.
- For A: the effect is triggered and is carried out once; a value that follows the game stands in constant effects (10-1-5-3), as on GD03-089.
  The number of damage in GD03-107 and GD04-036 is read once too. For B: nothing in the rules, the answers or the Japanese text.
- Recommendation: A.
- If wrong: a Unit of that name destroyed later in the turn would lower the AP of the chosen Unit by 1 more.
- Second reading (review/GD04.md): agreed, A. Q105 points the same way: an effect for the turn is settled when it is carried out, and what changes later
  is not taken in.

## SO-23 GD04-065, its effect while it is active

- For three blue cards from the own trash it becomes active, and it may not attack the player for the rest of the turn.
- Reading A: it may be used while the Unit is active; the price is paid, the first half changes nothing and the second one holds.
- Reading B: it cannot be used, or the second half falls away with the first.
- For A: 10-2-1 and 10-2-2 name no such obstacle; Q322 and Q323 let a player choose a card that is active already. The two halves are not joined by
  "if you do". For B: Q197 says of GD02-002 that to set an active Unit active is not carried out, and that such an effect does not count as used.
  There it is a triggered effect with that one instruction.
- Recommendation: A. It never helps the player, except to fill the removal area.
- If wrong: one useless action less on offer.
- Second reading (review/GD04.md): agreed, A. 1-3-2 asks for what can be done, and the second half can. Q197 only says that the use is not counted there;
  this effect counts no uses.
- Added 2026-12-25: Q371 (GD05-057, the same construction) supports reading A; two reviewers found it independently.

## SO-30 GD04-093 and GD04-108, a "next damage" that is reduced to nothing

- Both lower the next damage a Unit receives in this turn by 2 (GD04-108 by 4 with an EX Resource). The next damage may be 1 only.
- Reading A: the effect is used up, although nothing is received in the end. Reading B: a damage of 0 is not received, so the effect waits for the next one.
- For A: the effect was applied to that damage; to lower it is what it was there for. "Next" names an event that has come.
- For B: rule 5-21-2-1 says that no damage counts as received when it is lowered to 0. That speaks of what follows from the damage, not of the effect that lowered it.
- Recommendation: A.
- If wrong: the Unit would receive nothing from the second attack in GD04-093-05 and GD04-108-04 either.
- Second reading (review/GD04_b.md): agreed, A. By 5-21-1 a damage is lowered before it is received, so the effect has found its "next damage" and has done its work before anybody can say that nothing was received.

## SO-31 GD04-053 with GD04-093, two reductions where one is enough

- The Unit lowers the first enemy damage of a turn by 1, its Pilot the next damage by 2. A damage of 1 arrives.
- Reading A: both apply at once and both are used up. Reading B: the player picks one, and the other stays for a later damage (as with replacements, OQ-9).
- For A: rule 5-21-2 and Q484, Q487 and Q488 add all reductions up before anything is subtracted; no choice is mentioned anywhere.
- For B: once the damage is 0 there is nothing left to lower, and OQ-9 lets the player choose between two effects that replace the same event.
- Recommendation: A. It is also the reading that asks nothing of the player.
- If wrong: GD04-053 would keep one of the two and have 1 damage or none after GD04-093-06, not 2.
- Second reading (review/GD04_b.md): agreed, A. Q488 adds up two reductions on the same Unit without asking for the order; a player who could keep one back would make that sum pointless.

## SO-32 GD04-101 and GD04-107, Units that arrive later in the turn

- GD04-101 keeps friendly Units from being destroyed by enemy effects this turn; GD04-107 binds the attacks of all enemy Units this turn. Neither chooses the
  Units concerned. A Unit may arrive after the card was played.
- Reading A: only the Units in play when the effect is carried out are concerned. Reading B: every Unit there at any time of the turn.
- For A: Q105 says so for an effect on "all" Units. The Japanese text of GD04-101 has "all" too; the English one has only "friendly Units".
- For B: both effects read like a rule for the turn, and Q105 is about a change of AP, a value of each Unit.
- Recommendation: A, for both cards alike.
- If wrong: a Unit deployed after GD04-101 would survive (GD04-101-05), and a new Link Unit or FIX-URUSH would have to attack the chosen Unit (GD04-107-05).
- Second reading (review/GD04_b.md): agreed, A, for both. The answer Q105 goes beyond AP: its second sentence speaks of effects that give "some effect" to all Units,
  and the Japanese text of GD04-107 has "all" as well.

## SO-33 GD04-069, linked only after the payment

- While linked, it sets a Unit active at the end of a turn in which its player has paid for the effect of certain other Units.
- Reading A: at the end of the turn the whole turn is looked back on, also the part before the link. Reading B: the link must have been there at the payment.
- For A: the event is the end of the turn, the payment is a condition about the past; conditions of this kind count what came before (OQ-27, SO-19, Q453).
- For B: only that an effect without a link is not active and could not have noticed the payment.
- Recommendation: A.
- If wrong: nothing becomes active in GD04-069-05.
- Second reading (review/GD04_b.md): agreed, A. By 13-2-12-1 the Unit has the effect as long as it is linked, and the event that triggers it is the end of the turn.

## SO-34 GD04-071, one card with both traits

- Its price is one (Superpower Bloc) card and one (UN) card from the own trash. GD03-098 has both traits.
- Reading A: two different cards are needed. Reading B: one card with both traits serves for both.
- For A: both languages count one card and one card. GD03-098 may stand for either of them, but not for both at once.
- For B: a single card does fulfil both descriptions, and the text does not say "different".
- Recommendation: A.
- If wrong: the effect would be offered in the first position of GD04-071-04 and would cost one card.
- Second reading (review/GD04_b.md): agreed, A. Two choices of one card each, and both chosen cards are exiled; one card cannot be exiled twice.

## SO-35 GD04-087 and GD04-095, the Unit that should take the battle damage is gone

- The battle damage of one Unit goes to another one. The other one leaves play before the damage step.
- Reading A: the damage stays where it would have gone without the effect. Reading B: it is received by nobody.
- For A: a replacement that cannot be carried out does not replace (Q417 and Q425 say this about other replacements).
- For B: the effect has already moved the damage away from the first Unit. No answer names the case; Q280 and Q283 only settle that the damage that has moved is still battle damage.
- Recommendation: A.
- If wrong: the attacking Unit would be undamaged in GD04-087-05 and GD04-095-05.
- Second reading (review/GD04_b.md): agreed, A. Q417 and Q425 are close enough: what should take the place has to be there. It also fits 10-1-9-1, since the event is replaced when it would happen, not before.

## SO-36 GD04-125, the Unit of the teammate as the price

- Its [Activate Main] effect costs one Resource and one friendly (CB) Unit that is rested for it.
- Reading A: the Unit of the teammate may be rested. Reading B: a player pays only with cards of their own.
- For A: both languages say "friendly", and rule 12-3-10 counts the teammate's Units among those. GD04-122 of the same set says "your" for the same kind of price.
- For B: rule 12-3-3 keeps the cards of the teammates apart, and nobody else decides on them.
- Recommendation: A.
- If wrong: the effect would not be offered in GD04-125-05. Only the team battle is concerned.
- Second reading (review/GD04_b.md): A, but less certain than it reads above. 12-3-3 says more than the line for B: no card is lent or borrowed, and nobody can pay a cost for
  the teammate. Against that stand 12-3-10, which defines "friendly" for every text, and Q84. ST13-006 and ST13-010 have a friendly Unit or Unit token as a price
  too: all three should be read alike. No answer shows a teammate's Unit as a price.
- Decision (2026-12-25): **A** for GD04-125, ST13-006 and ST13-010 alike. 12-3-10 defines the word on the cards; by 12-3-3 nobody pays for the teammate, but here the
  player of the card pays their own price, and the card names what may be used for it. Inferred, not confirmed; team battle only.

## SO-40 One Unit of each enemy player, and one of them has none that fits (EB01-002, EB01-041)

- Both let their player choose one Unit of every enemy player. In a game with several enemies one of them may have no Unit, or none that fits.
- Reading A: one is chosen for each enemy player who has a fitting Unit; the others are left out. Without any such player the effect does not activate.
- Reading B: every enemy player must have one, otherwise the effect does not activate at all.
- For A: the number of choices follows the players, so the text is one instruction for each of them, and 1-3-2 asks for as much as possible. Q306 counts
  the players that are there in the same spirit. EB01-009, where the enemies choose themselves, is certainly done player by player (Q313, Q314).
- For B: 10-2-2, and the answers that ask for all targets at once: Q168, Q230, Q327 and Q412 (one own and one enemy Unit), Q121, Q556 and Q557 (a fixed
  number of cards). In all of them the text itself names the full number; here it does not.
- No answer names a card with these words. EB01-082 and EB01-090 have them too. A duel does not show the difference.
- Recommendation: A.
- If wrong: these cards do nothing in battle royale and team battle as soon as one enemy player has no fitting Unit.
- **Review (2026-12-25): not agreed. B has the better evidence, though not by much; no source settles it.**
  - 1-3-2 is no argument for A. It stood behind every effect in the answers too, and they refuse a part of the choice all the same: Q153, Q168, Q230, Q253, Q265,
    Q293, Q327, Q412, Q413, Q451 and Q522 with one card on each of two sides, Q121, Q556 and Q557 with a fixed number. Not one answer allows a part.
  - To read "each" as one instruction for every enemy player does not help either: for Commands 10-1-8-1-2 asks for the targets of a whole portion of text, up to
    "Then" or "If you do", and in Q168, a triggered effect, two choices of one portion are needed together.
  - Q306 speaks for B, if at all: it counts the enemy players still in the game, whatever they have in play. That is a full number, as in ST14-006 and ST14-015,
    whose cases read it as exact (ST14-006-02, ST14-015-05). Where fewer will do the text says so, as EB01-040 of the same set does.
  - Left for A: the plain sense of "each" (the Japanese text: one apiece), and what the cards are for. They are made for several enemies, and by B one empty
    battle area switches them off.
  - EB01-009 is another matter: there every enemy player has an instruction of their own, so 1-3-2 is asked of each. EB01-009-03 should stand in both
    readings, though Q313 and Q314 do not speak of a player without an active Unit.
  - The cases still follow A until that is decided. With B these change: EB01-002-04, EB01-041-04, EB01-090-05 (nothing is chosen, no Unit is rested or
    returned) and the second position of EB01-082-04 (the card cannot be played). In a duel nothing changes.
- Not meant here: texts by which every player chooses for themselves, such as EB01-059 and EB01-009. Each player has an instruction of their own there, so one without a card is passed over and
  the others go on (EB01-059-05; `a_choice_of_the_others_has_to_be_possible` in tests/newer_lines.rs).
- Decision (2026-12-25): **B**, by 10-2-2 and because every official answer on file refuses a part of a choice. Inferred, not confirmed: the question stays open
  until an official answer names one of these cards, and belongs into the report of gaps (battle royale and team battle only).

## SO-41 "Your opponent's next turn" with several opponents (EB01-001)

- The chosen Unit stays rested in the start phase of the next turn of the opponent. In battle royale two or more opponents have their turns before the player's own.
- Reading A: the next turn of the opponent whose Unit it is.
- Reading B: the very next turn of any opponent. Only the active player's cards become active in a start phase (7-2-3-1), so the effect would be lost
  whenever another opponent comes first.
- For A: only the owner's start phase could make the Unit active, so only there do the words have a sense. For B: 12-2-6 makes every other player an
  opponent, and the word "next" has no other limit.
- In team battle both enemies have their turn together (12-3-1) and nothing is open.
- No answer speaks of it. GD02-004, GD04-102, GD05-073, GD06-067, ST08-009 and ST14-001 have the same effect and should be read alike.
- Recommendation: A.
- If wrong: in battle royale the Unit would be active again in its owner's next turn, unless that owner is the next player.
- **Review (2026-12-25): agreed, A.** The Japanese words lean a little to B, since they speak of the next turn of an opponent; but read so the effect would mostly be empty. ST14-001
  does not have the same effect: it names the turn of the player whose Units they are, so nothing is open there. The other five cards do.

## SO-42 Two enemy players with equally many Units (EB01-044)

- With two or more enemy players it returns one Unit of an enemy player who has the most Units.
- Reading A: with a tie each of the tied players has the most; the player of EB01-044 may choose any of their Units.
- Reading B: with a tie nobody has the most, and nothing is chosen.
- For A: the English text says "an" enemy player, which allows for several; the Japanese one names the greatest number, and a tie reaches it twice. For B: nothing in
  either text.
- No answer names the card.
- Recommendation: A.
- If wrong: in a tie, which is frequent at the start of a game, the effect would do nothing.
- **Review (2026-12-25): agreed, A.** ST14-001 uses the same kind of word for the lowest Lv. and speaks of several Units there, so a tie does not empty it.

## SO-43 The Lv. of EB01-039 after it was played like a card of Lv.3

- With three enemy Units in play it is played as though its Lv. and cost were 3. EB01-035 looks for the arrival of another friendly (G Generation) Unit of Lv.3.
- Reading A: the smaller numbers hold for playing it alone. The Unit that arrives has the printed Lv.6, and EB01-035 gains nothing.
- Reading B: it arrives as a Unit of Lv.3, and EB01-035 gains <Breach 1>.
- For A: the text speaks of playing the card, not of the Unit; Q120 (GD01-002, the same construction) explains the words only with the Lv. condition and
  the cost of the play. For B: nothing but the wish for a combination inside one colour of the set.
- Recommendation: A.
- If wrong: one more <Breach 1> for EB01-035 in the turn EB01-039 arrives.
- **Review (2026-12-25): agreed, A.** Both languages tie the smaller numbers to playing the card from the hand.

## SO-44 EB01-028 and an attack by a Unit of another player

- While rested, it gives <Breach 2> to another Unit that attacks an enemy Unit, once per turn. The text does not say whose Unit the attacker has to be.
- Reading A: any other Unit. In battle royale a Unit of P2 that attacks one of P3 gains the keyword from P1's card, whether P1 likes it or not, and the use of the turn is spent.
- Reading B: only friendly Units.
- For A: the other cards of this set say "friendly" where they mean it (EB01-018, EB01-035, EB01-043), in both languages; Q307, Q309, Q311 and Q318 take words
  without it as covering the Units of all players; by 12-2-6 the Unit of P3 is an enemy of P1. For B: nothing in the text.
- No answer names the card. In a duel both readings are the same, since the enemy's attacks never go against a Unit that is an enemy of the card's player.
- Recommendation: A.
- If wrong: in battle royale the shield area of the attacked player would be spared.
- **Review (2026-12-25): agreed, A.** The teammate's Unit counts in both readings (EB01-028-06, new).

## SO-50 EB01-080 on an enemy Unit: whose enemies may it attack

- The Command lets one (G Generation) Unit attack an active enemy Unit this turn, and by Q332 that Unit may belong to the enemy.
- Reading A: "enemy" is meant from the chosen Unit: played on a Unit of P2 in P2's turn, that Unit may attack active Units of P1.
- Reading B: "enemy" is meant from the player of the card, as everywhere else: a Unit of P2 may then attack active Units of P2. It cannot attack its own side, so nothing changes.
- For A: the right is given to the Unit, which is the subject of the sentence in both languages. With B the choice that Q332 allows would never do anything.
- For B: 12-2-6 and the use of the word in all other texts. Q322 and Q326 also allow choices that are of little or no use.
- Recommendation: A. It only helps the opponent, so hardly anybody will play the card that way.
- If wrong: P2's Unit would have one kind of attack less in that turn. In battle royale B would let it attack the active Units of a third player only.
- Review (review/EB01_b.md): agreed, A. The attacker names the target from among its own enemies (8-2-1), and the card only widens that choice.

## SO-51 ST12-013 when one of the two sides has no Unit

- The Command chooses an enemy player; then its player and that player choose one of their own Units each, and the two Units battle.
- Reading A: both Units have to be there. Without a Unit of one's own the card cannot be played, and an enemy player without a Unit cannot be chosen.
- Reading B: only the player is a target. The card can be played, and without two Units there is no battle (1-3-2).
- For A: the text has no "Then" and no "If you do", so all its choices stand in the first part (10-1-8-1-2); 5-22-4 needs two Units; Q327 and Q413 refuse an
  effect that finds only one of its two Units.
- For B: in those answers one player chooses both Units. Here the second choice belongs to the opponent, as in EB01-074, where an enemy player without an active Unit
  is passed over; but there the choice stands after "If you do".
- No answer names the case.
- Recommendation: A.
- If wrong: the card could be thrown away for nothing. No effect on battles.
- Review (review/ST12.md): agreed, A. Q168, Q230 and Q412 say the same as Q327 and Q413; none has the second Unit chosen by the opponent.

## SO-52 ST11-006 after it has left play in the turn of the opponent

- At the start of the opponent's turn it looks for another friendly (Marine) Unit; if there is one, effect damage to the own shield area is reduced for that turn.
- Reading A: the effect is triggered at the start and carried out once. The reduction lasts for the turn, whatever happens to ST11-006 or to the other Unit.
- Reading B: it is a constant effect of ST11-006 with a condition that is read at the start of the turn; it ends when ST11-006 leaves.
- For A: the text names a moment, a condition and a duration, as triggered effects do (10-1-6-1), and an effect "during this turn" ends in the cleanup step (7-6-6-1).
  Q431 speaks of a turn in which the effect is active, not of a Unit in play.
- For B: 10-1-5-2 for constant effects, and the text does not say "when".
- That the other (Marine) Unit may leave is certain in both readings, since only the start of the turn is named (ST11-006-06).
- Recommendation: A.
- If wrong: the opponent could destroy ST11-006 first and then deal the full damage.
- Review (review/ST11.md): agreed, A. No other card up to GD06 has an effect at the start of the opponent's turn.

## SO-53 Blocking with a Unit that enemy Units cannot choose as target (ST11-014, ST11-001)

- Enemy Units may not choose the Unit as the target of their attack. It may have <Blocker>, like ST11-010, or gain it.
- Reading A: it may still block. Reading B: it may not become the target in any way.
- For A: the text forbids a choice of the enemy Unit (8-2-1). With <Blocker> the change is made by the player of the blocking Unit (8-3-1, 13-1-4-1). The same holds for
  Commands that move an attack, like EB01-077. For B: nothing but the wish to protect the Unit.
- No answer speaks of it.
- Recommendation: A.
- If wrong: a protected Unit could not protect its player in the same turn.
- Review (review/EB01_b.md): agreed, A. To name a target (8-2-1) and to change it (13-1-4-1) are different words in the rules; only the first is forbidden.

## SO-60 GD05-041, a discard that the opponent chose

- In a turn in which the opponent has discarded because of one of the player's effects, the card costs 2 less in the hand. GD05-034 lets the enemy player discard
  if they want to.
- Reading A: such a discard counts. The effect is the player's, whoever decides. Reading B: only an effect that makes the opponent discard counts.
- For A: the English text asks only what the discard is due to. GD05-034 is printed in the same set for the same trait, and with it the player gets something either
  way: a Unit, or a cheaper GD05-041.
- For B: the Japanese text is written from the side of the player, as if it were the player who throws the card away. It names no difference, though.
- No erratum and no answer names the card, and no other card up to GD06 has this condition (counted by script).
- Recommendation: A.
- If wrong: GD05-041 costs 3 in place of 1 after a discard for GD05-034.
- Verdict of the review (2026-12-25): agreed, A. Both languages ask whose effect it was, not who decided.

## SO-61 GD05-053, destroyed by effect damage from an own (Neo Zeon) card

- When it is destroyed by the effect of an own (Neo Zeon) card, it goes from the trash to the hand. Such an effect can also deal damage: a (Neo Zeon) Unit that is
  paired with ST05-010 deals 1 damage to an own Unit, and by Q88 this is an effect of the Unit.
- Reading A: destroyed by an effect means that the effect itself destroys the Unit; effect damage does not count. Reading B: whatever an effect causes counts.
- For A: Q368 decides exactly this for GD05-054, a card of the same set and trait whose text has the same expression, in English and in Japanese.
- For B: nothing but the wider sense of the words. GD05-129 has the same expression, and its two answers (Q421, Q422) do not touch the question.
- Recommendation: A.
- If wrong: GD05-053 would come back in a rare position. Up to GD06 no (Neo Zeon) Unit damages own Units by a text of its own (searched by script).
- Verdict of the review (2026-12-25): agreed, A. Q368 reads the same words.

## SO-62 GD05-059, what hangs on resting the (Gjallarhorn) Unit

- When it attacks, an own active (Gjallarhorn) Unit is rested. If that is done the player draws 1, and the Unit has <High-Maneuver> in this turn.
- The languages differ: in English the keyword stands in a sentence of its own after the draw, in Japanese both stand in one sentence after "if you do".
- It could be seen only if the resting were chosen and then not done. Without a (Gjallarhorn) Unit to choose the whole effect does not activate (10-2-2), in both
  languages.
- Reading A: the draw and the keyword both hang on the resting. Reading B: only the draw does.
- For A: the Japanese text; and Q371 on GD05-057, whose English text is cut into sentences in the same way, counts the last sentence among what follows "if you do".
  For B: the English text as it stands.
- A Base that is rested in the place of the Unit (FIX-BSUB) does not show it either: the substitute counts as the resting. GD02-069 rests a Base and goes on with "if
  you do"; Q425 names the missing Base as the only reason why GD03-079 cannot be rested in its place, so with the Base there the effect works. Q417 and Q418 say the
  same of a cost and GD05-124. OQ-35 is about a destruction that is replaced; no answer exists for that.
- Recommendation: A.
- If wrong: nothing that is known to show up to GD06.
- The same for GD03-039 and EB01-057, which go on after resting a Unit of their own: with an invented Base in its place they go on too.
  And for GD04-046, which rests itself for its damage: with the Base in its place the damage is dealt and the Unit stays active.
- Verdict of the review (2026-12-25): agreed with A, not with the argument the question had before. It took the substitute for a resting that was not done, against
  Q425 and GD03-079-01; the result of GD05-059-04 was wrong for this reason and is corrected.

## SO-63 GD05-049 when it destroys itself while it attacks a Unit

- The [Attack] effect lets the player destroy an own Unit, GD05-049 itself included; then each enemy chooses one of its Units that is not battling. If GD05-049 was
  attacking a Unit, is that Unit still battling when the enemy chooses?
- Reading A: yes, until the battle ends; the enemy has to choose another Unit, or none if it has no other. Reading B: no; without an attacker nobody battles it, and
  the enemy may choose it, or has to if it is the only one.
- For A: a declared attack leads into a battle of five steps (8-1), and only the end of the battle end step ends it (8-6-2). An attacker that has left does not end it
  on the spot: this is looked at when the attack step closes, and then the battle end step still follows (8-2-4, Q33). The effect is resolved before that (8-2-2). The
  only way out of a battle that the rules name for a target is a change of the target (5-22-2).
- For A as well: GD02-011 destroys itself as its price and then deals damage to the Base or Shield that it is battling. Under B that card could never do anything; Q173
  takes for granted that it works. OQ-28 reads there what the Unit battled just before it left, which leads to the same result here.
- For B: 5-22-1 describes a battle as the state in which a Unit is attacking its target, in Japanese too. Taken by the letter this state is over once the attacker is gone.
- No erratum and no answer names the card, and no other card up to GD06 speaks of Units that are not battling (searched by script, en and jp).
- Recommendation: A.
- If wrong: the attacked Unit is offered as well, and it is destroyed if the enemy has no other. GD05-049-06.

## SO-70 GD05-097 discards a (Special Move) card that can be paired from the trash

- The Pilot lets its player use the [Main] effect of the (Special Move) Command card just discarded. GD05-112, GD05-113, GD05-121 and GD05-122 add that
  after their [Main] effect they may be paired from the trash with an own (MF) Unit.
- Reading A: that works here as well. The [Main] effect was activated, and the card lies in the trash.
- Reading B: it works only for a card that was played from the hand.
- For A: the texts ask only that the [Main] effect has been activated, in both languages, and Q391 and Q397 count one that another card activates.
  When GD05-076 activates it the card stays paired (Q384), so there the addition finds nothing in the trash.
- For B: Q409, Q410, Q414 and Q415 explain the addition with a card that has been played and then put into the trash. They describe the usual case and exclude no other.
- Recommendation: A.
- If wrong: a Pilot less on the board when GD05-097 discards one of these four cards. GD05-097-05.
- Review (2026-12-25): agreed, A. The four answers explain what the words mean and set no limit, and the discarded card lies in the trash before its [Main] effect begins,
  so nothing of what the text asks for is missing. No answer names this pair of cards.
- Corrected on 2026-12-28 after a blind test: the card does not stay in the trash while its [Main] effect runs. 3-4-3 puts a Command whose effect is active in no place,
  whichever way it was activated, and 3-4-4 sends it to the trash when the effect is over; only a paired one has a rule of its own (3-4-6-3-1, Q384). Until then the engine
  left it there, so that a card which counts Command cards in the trash (GD01-076) saw one too many in the meantime: GD05-097-06. For reading A nothing changes: the
  addition is looked at after the effect, when the card lies in the trash again, as after one from the hand.
- Whether the effect can be used is asked while the card still lies in the trash, so a [Main] that takes a card from there would find itself. None of the seven (Special Move)
  Commands does that.

## SO-71 GD05-088 on a Unit that also has one of the two names

- The Pilot gives AP+1 to its own Unit and to all Units of its player with one of two names. A paired Gundam Lfrith is both.
- Reading A: one bonus for a group of Units; a Unit is in the group once, so AP+1. Reading B: two bonuses, AP+2.
- For A: one sentence with one verb and one number, in both languages; nothing says that the parts add up. Rule 10-1-5-5 adds up several effects, and this is one.
  Two of these Pilots do add up (GD05-088-04).
- For B: nothing. No answer names the card.
- Recommendation: A.
- If wrong: 1 AP more on a paired Gundam Lfrith or Gundnode.
- Review (2026-12-25): agreed, A. In Japanese as well one verb with one number governs the whole list, and a list names each Unit once.

## SO-72 GD05-124 and the effect of a teammate's Unit

- In the own turn the Base may be rested in the place of a Unit that the effect of a friendly (League Militaire) Unit would rest.
- The languages differ: the English text says that "you" would rest the Unit; the Japanese one names nobody who rests it. No erratum changes this.
- Reading A: the effect of the teammate's Unit counts too, and the owner of the Base decides. Reading B: only effects that the owner of the Base carries out.
- For A: the Japanese text, and "friendly" in both languages: the effects of a teammate's Units are carried out by the teammate, so under B the word would say
  no more than "your". In a team battle it is the turn of both (12-3-1).
- For B: the English "you", which means the owner of the card alone (12-3-11). GD03-079 stays out of a teammate's effect, but its text says "your" throughout.
- Recommendation: A, with some doubt. A game of two players shows no difference.
- The text also leaves open whose Unit would be rested: an enemy Unit that GD04-006 chooses would fit the words as well. Nobody gains by saving it, and no case needs an
  answer; the engine may offer it.
- If wrong: in a team battle the teammate has to rest a Unit. GD05-124-07.
- Looked at again on 2026-12-28, because a blind test read B from the English text alone. All 837 texts were searched in both languages. Only this card and GD04-129 join a
  player who acts with the effect of a "friendly" Unit. Where the owner's Units alone are meant the same sentence says so, in both languages: GD03-079, GD04-100 and GD05-101,
  the second of them from the set of GD04-129. The two words are kept apart inside a cost as well (GD04-122 and GD04-125), and no text was found in which the wide word is
  idle. Under B it would be idle here. So A stays, inferred; the English "you" remains the one point against it.
- Review (2026-12-25): agreed, A, with the same doubt. The wide word on the Unit and the narrow one on the player stand in one English sentence; the Japanese one has only
  the wide word. On the last point: neither text says whose Unit it is, so offering the Base for an enemy Unit as well is the literal reading. GD05-124-08, the first
  case in which the effect itself rests Units and not its price, leaves that open.

## SO-80 ST14-001, the lowest Lv. among which Units

- In the start phase of an enemy player's turn some of that player's rested Units stay rested: those with the lowest Lv.
- Reading A: only the rested Units are compared. Reading B: all Units of that player are compared, and one of the lowest Lv. stays rested only if it is rested.
- The two differ when the player has an active Unit of a lower Lv. than every rested one: with A the lowest rested Units stay rested, with B none does.
- For A: the Japanese text puts "rested" in front of the whole group and "lowest" behind it, so the lowest is looked for among the rested ones. The English
  order of words is the same. Q464 repeats it in that order.
- For B: only that Q462 speaks of the Units on the field and does not say that all of them are rested; it cannot mean much else, since an active Unit has
  nothing to lose there.
- The same shape: GD03-049 and GD05-002 look for the lowest HP or Lv. among all enemy Units, but name no state; their answers (Q224, Q225, Q338) do not help.
- Recommendation: A.
- If wrong: a player who keeps a small Unit active would get all the others back.
- Review 2026-12-25: agreed, A. Q464 names the rested Units first and the lowest Lv. second, as both texts do; no answer brings an active Unit in.

## SO-81 GD06-001, "attacked" when it becomes the target later

- Once in a turn its player draws 1 when it is attacked. It can become the target of an attack without having been named: by <Blocker>, which it does not
  have itself but can get from EB01-042 or GD03-118, or in a battle that an effect begins (GD06-022, ST13-001).
- Reading A: only the declaration of an attack on this Unit counts. Reading B: it is enough that it is the attack target.
- For A: an attack target is named in the attack step (8-2-1); <Blocker> changes the target of an attack that has been declared (8-3-1, 5-22-2). In a battle
  begun by an effect that step is left out, and what waits for an attack does not trigger (5-22-3-1, 5-22-4-1; Q454, Q499).
- For B: the rules call a Unit in battle an attacked one when they speak of its damage (5-5-3), and EB01-033 asks for a Unit that is being attacked, which is a
  state and may well include a blocker.
- No answer names the card, and no other card up to GD06 has this trigger (searched by script).
- The other way round is clear: attacked and then relieved by a blocker, it has been attacked (GD06-001-02).
- Recommendation: A.
- If wrong: one card more for its player, in a rare position.
- Review 2026-12-25: agreed, A, but it is not settled. One more point for A: Q173 keeps the two apart, a Unit attacks the player and a blocker becomes the target
  afterwards. One more for B: Q32 calls a Base or a Shield attacked although only the player was named. A ruling could change GD06-001-03 and GD06-001-04.

## SO-82 GD06-033 and damage of 0

- Damage that the player's (AEUG) cards deal to enemy Units is 1 higher.
- Reading A: a Unit with AP 0 deals no damage, so there is nothing to raise. Reading B: 0 becomes 1.
- For A: 5-5-5 says that damage of 0 is not dealt, and the text of the card begins with the dealing. Q503 and Q504 only raise damage that is there.
- For B: nothing in the rules; one could raise the number first and then ask whether it is 0.
- Recommendation: A.
- If wrong: an (AEUG) Unit whose AP was lowered to 0 would still deal 1 to a Unit in battle.
- Review 2026-12-25: agreed, A, and better founded than it says: Q273, Q284, Q294, Q367 and Q535, on five other cards, all state that a Unit with AP 0 deals no
  damage. So the event that this effect waits for does not take place.

## SO-90 GD06-043 and (Gjallarhorn) Units of the enemy

- While linked, in its player's turn, it gives AP+1 to all other Units of the trait. Neither language says whose Units: "your" or "friendly" is missing.
- Reading A: every other such Unit in play, that of an enemy or of the teammate as well. Reading B: only the own ones.
- For A: Q126, Q128, Q154, Q258 and Q411 read a bare "all Units" as both sides, and Q307, Q310 and Q316 do the same with bare conditions. Cards that mean
  one side say so (GD06-085 in the same set, GD03-033). EB01-036 has the same construction as this card.
- For B: only the wish of the player. All those answers are about damage, destruction, resting or counting, none about a bonus.
- Recommendation: A.
- If wrong: in a game between two such decks the defending Units would deal 1 less.
- Second reading, 2026-12-25: agreed, A. There are answers about a bonus: Q309, Q326 and Q333 let "1 Unit" that gets AP be one of either side, because the text names none.
  GD03-112 (a bonus for every Unit with a Pilot) and EB01-036 have been read the same way (GD03-112-02, EB01-036-01).

## SO-91 GD06-065 and Units that were active before

- It sets all own (Dianna Counter) and (Militia) Units with <Blocker> active, and "they" may not attack this turn. Some of them may be active already.
- Reading A: the ban is on all Units the first sentence names. Reading B: only on those that the effect really made active.
- For A: "they" points to the Units named, in both languages, and Q529 (GD06-068) gives the second part of an effect to a Unit on which the first part changed
  nothing. Q525 keeps the ban on a Unit that no longer fits, so it is fixed when the effect is carried out.
- For B: by 1-3-2-1 nothing happens to an active Unit, and Q525 speaks of a Unit that was set active.
- Recommendation: A.
- If wrong: a player could attack with the other blockers after using the effect; with A they attack first.
- Second reading, 2026-12-25: A, and settled as far as an answer on another card can do it. Q371 (GD05-057, with the same Japanese construction) has the ban hold for a Unit
  that was active before, because as much as possible of the effect is carried out. ST04-015-07 reads it so too. The same answer speaks for A in SO-23 (GD04-065).

## SO-92 How long GD06-071 keeps its AP+2

- A (Special Move) Command lets it take AP-2 from an enemy Unit for the turn. The sentence after that, about its own AP+2, names no duration, en and jp.
- Reading A: the duration of the first part holds for the whole effect, so the bonus ends in the cleanup step.
- Reading B: without a duration it lasts as long as the Unit is in play, and it grows by 2 each turn.
- For A: up to GD06 only constant effects change AP without a duration (looked for by script). The one other sentence of an activated effect without its own is the
  second one of GD06-121, which plainly takes over that of the first. A bonus that grows for the rest of the game would be the only one of its kind.
- For B: the text as it stands; no rule gives a duration to an effect that has none. Q530, the only answer on the card, is about something else.
- Recommendation: A.
- If wrong: the Unit would be stronger by 2 for each earlier turn with such a Command. A big difference, so an answer or erratum should be looked for.
- Second reading, 2026-12-25: agreed, A, but still open. Looked through on disk: all card pages, en and jp, the 437 answers on cards, the Chinese list of answers up to
  GD06, the errata in history/facts.csv and the rules up to 1.10.0. No erratum names the card, and Q530 is the only answer on it, in Chinese as well.
- The evidence above needs a correction: GD06-121 is not the only other one. ST07-009 (an AP bonus of an [Attack] effect) and GD03-115 also have a second sentence without a
  duration of its own, en and jp, after a first one with it; ST07-009-03 lets that bonus end in the cleanup step. In all three the second sentence replaces the first
  ("instead"); only here does it add something ("if you do"), so they help but do not decide.
- More for A: no card up to GD06 writes the duration of a change twice in one effect (by script, en and jp), so its absence in the second sentence is the usual style and no sign.
  By 7-6-6-1 it is the effect that carries the limit and ends, and both sentences are one effect. For damage there are counters (5-18-1-1); nothing on the table would show a bonus
  that stays for good.
- GD06-071-01 and GD06-071-02 show the difference: with B the Unit would have AP 6 after the first turn and 8 in the next.

## SO-93 GD06-084, Units that come or go after the pairing

- When paired, the Unit gains <Breach 1> for this turn as many times as its player has (Neo Zeon) or (Long-Range Weapon) Units.
- Reading A: the Units are counted once, when the effect is carried out. Reading B: the number follows the Units in play until the turn ends.
- For A: it is a triggered effect that gives something (5-16-1), and what it gives is fixed when it is carried out; constant effects are the ones that are
  worked out anew (10-1-5-3). GD05-006 has the same words about its number as a constant effect, without "during this turn".
- For B: nothing but the present tense of the text. No answer names the card.
- Recommendation: A.
- If wrong: a Unit deployed after the pairing would add 1 to the damage, and one that has left would take 1 away.
- Second reading, 2026-12-25: agreed, A. Q105 settles what an effect gives for the turn at the moment it is carried out; SO-22 (GD04-057) is the same question.

## SO-100 GD06-118, choosing none, and no white Unit with <Blocker>

- The player picks enemy Units, at most as many as they have white Units with <Blocker>. Two things are not said: whether none may be picked, and whether the card can
  be played when the number is zero.
- Reading A: with one such Unit or more, and an enemy Unit to pick, any number from none to the limit is allowed. With a limit of zero, or without an enemy Unit, the
  card cannot be played.
- Reading B: at least one has to be picked, as with the cards that name a range from one to two or three. Reading C: the card can always be played, also for nothing.
- For A: of all cards up to GD06 only this one sets an upper limit without a lower one, in English and in Japanese; the others that allow several targets start their range
  at one (counted by script). The difference in wording has to mean something. By 10-2-2 and 10-1-8-1-1, and Q100, a card whose target cannot be chosen is not playable.
- For B: 10-2-2 speaks of choosing a target, and none is no target. For C: zero is a number too.
- No erratum and no answer names the card.
- Recommendation: A.
- If wrong: only the offer changes. Under B the choice of none goes; under C the card can be played for the trash or for its cost alone.
- Verdict of the review (2026-12-25, GD06c-R1): not agreed, **B**. Rule 1-3-5 was overlooked: where a card has a number chosen, it is at least one unless
  something else is specified. The core rules test it with a Command that names only an upper limit (c1-23: none is not offered), the same shape as here. The rulebook of
  One Piece, by the same publisher, starts at zero in that rule and adds that an upper limit alone allows zero (1-3-5-1 there); this one has neither.
  The different wording has a reason without a zero: a range that starts at one cannot be printed when the limit itself changes and may be one or zero.
  With a limit of zero, or without an enemy Unit, no number can be chosen, so the card cannot be played, as under A. The cases follow B now.
  If wrong: the choice of none is missing from the offer; it would hardly ever help the player.
- Decision (2026-12-25): **B**, at least one, by 1-3-5. It stays a reading until an official answer names the card.

## SO-101 GD06-102 after a battle that an effect began

- The card asks that no enemy Unit has attacked this turn. An effect can start a battle without an attack step: FIX-CBAT, and on a real card GD06-022.
- Reading A: such a battle is no attack in this sense, and the card may still be played. Reading B: the enemy Unit was the attacker of a battle, so it has attacked.
- For A: an attack is declared in the attack step (8-2-1). A battle by effect leaves this step out, and nothing that waits for an attack is triggered (5-22-3-1, 5-22-4-1).
- For B: 5-22-1 and 5-22-3 use the words for attacker and target for these battles as well.
- No erratum and no answer names the card.
- Recommendation: A.
- If wrong: GD06-102 is not offered in a turn in which an enemy Unit fought by effect only.
- Verdict of the review: agreed, A. The Japanese card has the plain word for an attack, too.

## SO-102 GD06-115 when the chosen Unit is not destroyed

- The enemy Unit may be protected from being destroyed by effects (FIX-UNDES; GD04-101 gives this to all friendly Units for a turn). After that the player gets a T-033,
  and the owner of the destroyed Unit a T-034.
- Reading A: T-033 arrives all the same, T-034 does not. Reading B: the owner of the chosen Unit gets T-034 as well. Reading C: neither arrives.
- For A: the two parts are joined by "then", which does not ask that the first part worked (5-20-2). The second token goes to a player who is named through a destroyed
  Unit; without one there is no such player, and what cannot be done is left out (1-3-2).
- For B: the words may only serve to say which of two enemies is meant in a team battle; Q542 speaks of the ordinary case alone.
- Against C: it would need "if you do" (5-20-1).
- Recommendation: A.
- If wrong: under B the enemy has a T-034 more.
- Verdict of the review: agreed, A. The Japanese text names the owner of the Unit that was destroyed as well, and has the same word for "then" in front of both tokens.

## SO-103 (settled by the Japanese page) GD06-123, whose Lv. is meant

- In English the limit of Lv.3 can be read for the (Neo Zeon) Unit or for the Pilot paired with it. The Japanese text ties it to the Pilot alone.
- Recommendation: the Lv. of the Pilot counts, that of the Unit does not. No erratum and no answer names the card.
- If wrong: GD01-051 (Lv.4) with a Pilot of Lv.3 would not meet the condition, and a Unit of Lv.3 or lower with a Pilot of Lv.4 would.
- Verdict of the review: agreed.

## SO-104 GD02-009 when its AP is 0 already

- When an enemy effect reduces its AP, it deals 2 damage. Its AP never reads less than 0, but the real value goes on falling and counts again as soon as another effect
  changes it (1-3-6).
- Reading A: AP that is 0 already and is reduced further was not reduced. Reading B: the lower real value is enough.
- For A: Q94 treats such a Unit as one with 0 AP, not with the real value. For B: 1-3-6 keeps that value for later effects.
- No erratum and no answer names the card.
- Recommendation: A. Inferred, not settled.
- In the code: `Op::Give` in src/effects.rs compares the AP as it reads before and after, so it follows A (GD02-009-05).
- If wrong: the 2 damage would come in that position as well, and the use of the turn would be spent.

## SO-105 GD06-125, whose two prints do not say the same: when the rested (AEUG) Unit has to be in play

- When the Base receives battle damage, it deals 1 damage to an enemy Unit, provided that its owner has a rested (AEUG) Unit.
- Reading A: that Unit has to be in play when the damage is received; it belongs to the event (10-1-6-1, 10-1-6-2), and what happens to it afterwards does not matter.
- Reading B: it has to be in play when the effect is carried out (10-2-1), as with other triggered effects whose text goes on with an "if" (Q550 to Q552).
- The two prints really differ. The English card puts the Unit into the event: A. In the Japanese one it is a condition behind the event: B. No erratum and no answer speaks of it; Q547 is about
  <Breach> only.
- Recommendation: each print holds where it is legal, as in SO-4: in en A, in jp B. In asia-en, zh-tw and th the card is refused, and the refusal names this question. A for the English card was decided on
  2026-12-25, the text for jp on 2026-12-27, inferred. Until then A was played in every region.
- In both prints the use of the turn is spent only when the effect is activated (13-2-13-1): without such a Unit the next damage of the same turn counts again.
- In the code: two texts of the entry, `cond` in the English one and an `If` in the Japanese one.
- Cases: GD06-125-01 to 08 are about the English print, 09 to 16 about the Japanese one. In 07 and 09 the Unit leaves between the damage and the effect, in 08 and 10 it is rested there, by GD06-073;
  `the_unit_belongs_to_the_event` in tests/blocks_b.rs, and tests/cards_prints.rs for the refusal.
- If wrong: the effect would come or stay away when the Unit leaves, or is rested, between the damage and the effect.

## SO-110 GD02-037 and GD03-048, the number of enemy Shields with several enemies

- Both ask whether at most three enemy Shields are there. In a battle royale each enemy player has a shield area of their own.
- Reading A: the Shields of all enemy players are counted together. Reading B: one enemy player with three Shields or fewer is enough.
- For A: by 12-2-6 "enemy" means every other player, and the text counts the Shields, not the Shields of one player; the Japanese text is the same. Texts that count
  enemy Units are read in this way already (EB01-029-03, EB01-039-03), and Q328 adds up whatever the text names. In a team battle the shared Shields cannot be
  divided between the two enemies anyway.
- For B: OQ-33 is content with one enemy player who has the number of cards in the hand. But GD01-097 names the opponent and what that player has; here no player is named.
- No answer was found: Q177 is about the Base in a game for two.
- Recommendation: A.
- If wrong: the effects would work in GD02-037-06 and GD03-048-03 as well. A game for two and a team battle do not show the difference.
- Verdict of the review (2026-12-25): agreed, **A**. One more reason: where the publisher wants a single player with few Shields, or with many cards, the text names a player,
  in English and in Japanese (ST12-009 and ST12-012 for at most three Shields, EB01-013 for the cards in the hand). GD02-037 and GD03-048 name no player, only Shields of the enemy.
  A doubt stays, since ST12-009 also needs that wording to let the own Shields count (Q442). The Shields of a player who has left the game are gone and no longer count (12-2-5-2).

## SO-111 ST08-006, the use of the turn after an attack without a fitting card

- Once per turn, when it attacks the player, a (Earth Federation) Unit card goes from the hand under the deck; if that is done, its player draws 2.
  It attacks the player without such a card in the hand, gets one, becomes active and attacks the player again in the same turn.
- Reading A: at the first attack nothing was carried out, so the use of the turn is not spent, and the second attack works.
- Reading B: the effect was activated at the first attack and did nothing; the use is spent.
- For A: Q197 (GD02-002): where the only thing an effect would do is not carried out, the effect was not activated and its use for the turn is still there.
  Here the first part cannot be done (1-3-2) and the second hangs on it (5-20-1), so nothing at all is carried out.
- For B: the condition of the text is met and no target is missing, since a card in the hand is none (10-2-2-1), so no rule keeps the effect from being activated.
  In Q197 the state of a card in play is the obstacle, here it is the content of a hidden hand.
- No answer names the card. SO-17 is about the same card and does not decide this.
- Recommendation: A.
- If wrong: in ST08-006-06 GD01-018 stays in the hand and P1 draws nothing.
- Verdict of the review (2026-12-25): agreed, **A**. The same measure as in SO-121: an effect was activated when at least one of its orders was carried out; here none was, as in Q197, whose
  Unit had met its condition too. That the obstacle lies in a hidden hand changes nothing: by SO-17 A the player has no choice, so an attack at which nothing is returned
  tells every other player that the hand holds no such card. They learn that under B as well, and whether the use is spent follows from what all have seen; no card of the hand is shown.
  The use kept this way can only be spent on a card that arrives later in the turn. Doubt: at a table nobody can check the claim, and under A a false one would keep the effect for a later attack
  instead of losing it; the rules say nothing about this. The case now says what P2 learns.
- 2026-12-28: the blind test (round 4) had expected B. Asked again without naming our reading, together with SO-138: not decided by the texts, a slight lean to A. The nearest answer is Q121: twelve cards that
  have to go back before "if you do", and only ten are there; the effect does not activate. But those are chosen from an open place. A stays, less certain than SO-138.

## SO-120 ST13-009 and ST14-003, an enemy player with fewer than two Unit cards in the trash

- P1 chooses an enemy player, who then has to choose two Unit cards from the own trash; both are removed from the game. In a battle royale P2 has one Unit card in the trash
  and P3 has two or more.
- Reading A: only a player who can choose two is offered; P2 cannot be chosen. Reading B: P2 can be chosen as well, and then nothing is removed.
- For A: by 10-2-2 an effect that needs a target is not activated when the target cannot be chosen, and by 10-2-2-1 a card in a trash is a target, whichever player does the
  choosing. Choosing P2 would lead into an effect that could not have been activated. ST12-013 has the same shape, and there only a player with a Unit is offered (SO-51); SO-40 goes the same way.
- For B: the first choice, a player, is possible for its own part, and 1-3-2 carries out as much as can be done. The answers Q556 and Q557 settle that one card alone is not removed;
  they are about one opponent and do not say whether that opponent can be chosen.
- No answer is about several enemy players.
- Recommendation: A.
- If wrong: P2 is offered as well in ST13-009-04 and ST14-003-04. In a game for two both readings end the same way.
- Verdict of the review (2026-12-25): agreed, **A**. The text is one portion without "Then" or "If you do", and its second sentence needs two targets; where a choice of one portion cannot be made in full,
  the effect is not activated (10-2-2, 10-3-3-1; decided in the same way in SO-40 and SO-51). Two more points for B: by 10-3-3 a target is chosen only when its instruction comes up, so P2 could be named before
  anybody looks at the trash; and GD05-046 writes down which enemy player may be chosen, this text does not. Neither says that an effect may be started which cannot be finished. English and Japanese agree.

## SO-121 GD05-034 and EB01-062, the use of the turn when the enemy player declines

- Both effects work once per turn and leave a choice to an enemy player: with EB01-062 the chosen player may draw, and P1 draws only if that player does; with GD05-034 the enemy
  may discard, and only if nothing is discarded may P1 deploy a Unit. The enemy declines, P1 gets nothing out of it, and the same thing happens again in the same turn.
- Reading A: the effect was activated, the use of the turn is spent, and the second event does nothing. Reading B: nothing was carried out, so the use is still there.
- For A: 13-2-13-1 counts activations, not results. EB01-062 begins with an order, the choice of a player, and that was carried out. Q467 and the row of answers of the same kind (Q471, Q482,
  Q502, Q507, Q514, Q515) call an effect activated up to the part that is an order, although its owner then declines the part that is free. With GD05-034 the refusal is no failure
  of the effect but the condition of its second half (Q486). 10-1-3 lets the player who is told "you may" leave an effect inactive; the first decision here is not that player's but the enemy's.
- For B: Q197 leaves the use untouched where nothing at all was carried out, and GD04-100-06 does so where the owner declines. After two refusals GD05-034 has changed nothing in the game either.
  But in Q197 the state of the Unit stands in the way before anybody is asked, and in GD04-100-06 the whole effect hangs on the owner's own decision.
- When P2 declines and P1 does deploy, the use is spent in either reading (GD05-034-04).
- No answer names the two cards in this position.
- Recommendation: A. For EB01-062 it is well supported, for GD05-034 less so.
- If wrong: in EB01-062-06 P2 is asked again at the second attack; in GD05-034-07 P2 is asked again at the second Shield and P1 may deploy GD05-047 if P2 declines.
- Verdict of the review (2026-12-25): EB01-062 agreed, **A**: the choice of a player is an order, and it was carried out.
- GD05-034: **unclear**, A kept by a narrow margin. No source decides it, and the measure "at least one order was carried out" (verdict under SO-111) does not help A here: the text has no order at all,
  only two parts with "may", one for the enemy and one for P1. By that measure, by Q197 and by 10-1-3 it would be B.
  What still speaks for A: P1 cannot leave this effect alone, as the owner of GD04-100 can, for the first decision belongs to the enemy; the answers like Q467 call an effect activated up to the last part
  that its player cannot refuse; and in Q486 the second half is resolved after the enemies have declined, so the effect is running by then. The words "with this effect" stand in the English text only.
- The same doubt covers the more frequent position in which P1 has no fitting card at the first Shield and gets one before the second. Belongs into the report of gaps. GD05-034-08 (new) shows what is certain:
  if P2 does discard, the use is spent.

## SO-122 GD05-033 in a battle royale, whose shield area is hit

- After two cards were exiled, the 5 damage goes to whatever comes first in the opposing shield area. Nobody is chosen, and in a battle royale there are several opponents.
- Reading A: the first card in the shield area of every enemy player. Reading B: one enemy player only, the one attacked. Reading C: one enemy player whom P1 chooses.
- For A: by 12-2-6 "opponent" stands for all other players, and the text has no choice and does not mention the attack target; the effect also works when a Unit is attacked. Cards that mean
  one player among several say so and have the player chosen (GD05-107, ST13-009, EB01-062).
- For B or C: the text speaks of one card in one shield area, in Japanese with the number one. OQ-33 is content with one opponent, but there a condition is read and nothing is done to anybody.
- Q356 explains only which card is the first one.
- Recommendation: A.
- If wrong: in GD05-033-05 P3 keeps its three Shields. A game for two does not show the difference, and in a team battle there is one shield area for both enemies.
- Verdict of the review (2026-12-25): **unclear**, A kept as the only reading that adds nothing to the text. The Japanese rule 12-2-6 is plainer than the English one: the word for the opponent means all other players.
  The number one in the Japanese card text does not decide against A: "the first card" exists only within one shield area, and the reminder text of <Breach> uses the same words for a single area.
- Two points against A were missing. Where the publisher means every enemy player the text says so, in both languages (EB01-009, EB01-074 and GD05-049, the last from the same set). And in "1 enemy Unit" the number
  one is always a total, never one for each enemy. Together they speak for one card only, but no text or rule says who would name the player, so neither B nor C can be derived.
- Battle royale only. Belongs into the report of gaps.

## SO-123 GD06-129 in a team battle when only Shields of the teammate are left

- The [Destroyed] effect asks whether its player has Shields in play. Team One has two Shields left, both from P2's deck; the Base belonged to P1.
- Reading A: the Shields of the shared area count for both players, and T-037 is deployed. Reading B: only cards of P1 count, and no token comes.
- For A: the shield area is that of the team (12-3-3), and a player who adds one of the own Shields to the hand takes the top one of the shared area, whoever owns it (12-3-8). OQ-34 reads
  the same words in this way for the protection by ST02-013.
- For B: 12-3-11 takes "your" as the player alone, and each Shield keeps its owner, to whose trash or hand it goes.
- No answer names the card in a team battle.
- Recommendation: A.
- If wrong: in GD06-129-06 the base section of Team One is empty. In a game for two there is no difference.
- Verdict of the review (2026-12-25): agreed, **A**. The words "your Shields" have to mean the same on one card: the [Deploy] effect of GD06-129 takes the top Shield of the shared area, whoever owns it (12-3-8, c12-31).
  Under B a player could take a Shield into the hand of the teammate and yet have none in play. The Japanese text has the same words in both places.

## SO-124 GD04-128 and EB01-017, both players draw their last card

- An effect lets every player draw 1 (GD04-128), or its player and the one who destroyed the Unit (EB01-017). The last card of a deck is among them.
- Reading A: the players draw one after the other in turn order, the active player first, and it counts as done at the same time. Rules management looks at the decks when all have drawn, so all whose deck is empty are
  defeated together. Reading B: rules management comes after each draw, so the first player with an empty deck is out before the next one draws, and the other one wins.
- For A: Q319, Q320, Q321 and Q331 say this of four cards on which all players do something, and nothing in the text of GD04-128 is different in kind. 12-2-4 gives the order, 11-2-1 defeats together all who
  fulfil the condition when it is looked at.
- For B: 11-1-2 lets rules management come in the middle of an effect, and none of these answers names GD04-128 or EB01-017. The text of EB01-017 speaks of two players, not of all.
- Recommendation: A. Decided so on 2026-12-25.
- If wrong: in GD04-128-06 and EB01-017-05 one player would win.

## SO-125 GD04-053 with GD04-093 and GD04-113, a reduction for the whole battle beside those for one time

- GD04-113 lowers battle damage to the Unit by 3 during this battle. GD04-053 lowers the first enemy damage of a turn by 1, GD04-093 the next damage by 2. A damage of 1 arrives.
- Reading A: all reductions meet the damage together, so the two for one time are used up. Reading B: what lasts is subtracted first; nothing is left then, so the others have met no damage and wait for a later one.
- For A: 5-21-2, Q484, Q487 and Q488 add up all reductions before anything is subtracted. SO-30 has a reduction used up by a damage of which nothing is received, and SO-31 has two for one time used up together.
- For B: by 5-21-2-1 a damage lowered to nothing is not received, and an effect that waits for damage it can lower would find none.
- Recommendation: A. Reading B needs an order among reductions that no source has. Decided so on 2026-12-25. What is forbidden altogether ("can't") still comes before all of them and
  uses up none (10-1-5-6).
- If wrong: a damage of 2 later in the turn would do nothing in `open1_a_standing_reduction_does_not_save_the_others` (tests/review_engine_a.rs).
- Reaches GD04-029, GD04-053, GD04-093, GD04-108, GD05-021, GD05-055 together with GD04-113, GD05-018, GD05-022, GD05-125, GD06-114, GD06-128 or ST11-012.

## SO-126 GD04-095 with GD05-055, damage that goes to another Unit and the reductions of the first one

- GD04-095 lets its Unit take the battle damage that a chosen Unit would receive. GD05-055 is chosen; it lowers its battle damage by 2, once per turn. 3 damage arrive.
- Reading A: first what forbids the damage to GD05-055, then its reductions; the 1 that is left goes to the other Unit, where what forbids and lowers damage to that one is applied. The effect of GD05-055 is used.
  Reading B: all 3 go over, and GD05-055 keeps its effect, for it has received nothing. Reading C: both replace the same event, so the player picks the order (OQ-9).
- For A: 5-21-1 lowers damage before it is received, and GD04-095 speaks of the damage that the Unit "would receive"; that is what is left.
- For B: GD05-055 lowers damage "when it receives" it. For C: Q494 speaks of the passing as an effect that is applied once.
- Recommendation: A. It follows 5-21-1 to the letter and asks no question that no text mentions. Decided so on 2026-12-25.
- Two details follow from it, inferred as well. If the damage comes back to a Unit in the end (Q494), it has been lowered there already and is not lowered a second time. What makes a card deal more
  damage to a Unit (GD06-033) is added once, for the Unit that was hit, and goes over with the rest.
- If wrong: `open2_what_is_left_after_its_own_reduction_is_passed_on` (tests/review_engine_a.rs) would end with 3 damage on the other Unit.
- Reaches GD04-095 with GD04-053, GD05-055 and every (Minerva Squad) Unit under GD04-093 or GD04-113; GD04-087 with GD04-108 or GD05-022; GD06-018 with GD04-113 or GD05-094.

## SO-127 GD05-018 and two payments in one turn

- It works when an EX Resource of yours is exiled. One is paid for a Unit and later another one for a Command, both in the same turn, with one GD05-018 in play.
- Reading A: it works both times. Reading B: once a turn for each copy.
- For A: the card has no [Once per Turn], and without such a limit an effect works each time its condition is met (10-1-6-1-1). Q485 explains the limit it does have: two that leave together are one event (10-1-6-3).
- For B: Q483, about several copies in one turn, says that each of them can activate the effect one time. Neither language says whether that means one payment or the turn.
- Recommendation: A, as in the engine. Q483 is asked about the copies, and its "one time" fits the one event it has in mind; a limit for the turn would stand on the card.
- If wrong: the second payment of a turn protects no Unit. GD05-018-04 (one event, two copies), GD05-018-05 (two payments).

## SO-128 GD04-129 and a payment by the teammate

- The Base recovers 2 HP in your turn when you pay for the effect of a friendly Unit. In a team battle the teammate pays for the effect of a Unit of their own, GD04-073 for example.
- Reading A: that counts too. Reading B: only what the owner of the Base pays.
- For A: nobody can pay for a teammate (12-3-3), so what is paid for the teammate's Unit is always paid by the teammate, and under B the word "friendly" (12-3-10) would say no more than "your".
  The Japanese text has the plain word for friendly and names nobody who pays. SO-20 and SO-72 were decided by the same two marks, both for A, and SO-72 has the same English words side by side.
- For B: the English "you", which means the owner of the card alone (12-3-11). Q297 is about the kind of payment only.
- For A as well: the three other cards that hear a payment (GD04-069, GD04-100, GD05-101) speak of "your" Units; GD04-129 alone says "friendly".
- Result: A, decided on 2026-12-27; inferred. `Subject::Us`, GD04-129-05. Until then the engine followed B, and nobody had put it beside SO-72.
- On 2026-12-28 all texts were searched for the two words: see SO-72. It speaks for A.
- If wrong: in a team battle the Base recovers 2 HP too often, at most once a turn. A game of two players shows no difference.

## SO-129 GD01-046 and a <Support> that leaves the AP at 0

- When its <Support> raises the AP of a (ZAFT) Unit, it becomes active. GD01-061 has AP 0 and has got AP-3 from ST01-014; the <Support 3> brings the value back to 0, and it reads 0 before and after (1-3-6, Q94).
- Reading A: the bonus was given, so GD01-046 becomes active. Reading B: the AP reads the same, so nothing was raised.
- For A: the Japanese text asks whether AP+ was applied with the <Support>. The bonus is there: the next one counts from 0 and no longer from -3.
- For B: the English text asks for a rise, and SO-104 compares what can be read for a reduction (GD02-009).
- Recommendation: A, as in the engine. In SO-104 the text speaks of the AP of the Unit itself, here of what the player has done with the <Support>.
- If wrong: GD01-046 stays rested in such a position. `support_cancels_a_penalty_while_both_readings_are_zero` (tests/deep_dive.rs).

## SO-130 ST10-001 when the damage of its attack on a Unit goes to a Base

- In a battle royale it attacks GD06-018 of P2, and P2 passes the damage on to GD06-123, their Base. The Base falls to battle damage (Q493), and ST10-001 becomes active. It may not attack "the same" player again this turn.
  P2 has lost a Base, but was never the target of an attack.
- Reading A: the same player is the one whose card was destroyed, so P2 cannot be attacked; their Units can. Reading B: it is the player who has been attacked, and nobody has been, so P2 may be attacked directly.
- For A: the only player the text has spoken of before is the owner of the card that was destroyed. For B: Q302 calls the players who are still open those it has not attacked yet.
- Recommendation: A, as in the engine. In Q302 the two are the same player, so its words do not choose between them. OQ-38 is about one event that destroys cards of several enemies, which cannot happen here.
- If wrong: in a battle royale one more attack on the player whose Base has just been destroyed. `zeta_remembers_the_base_owner_after_a_diversion` (tests/deep_dive.rs).

## SO-131 GD02-011 outside of a battle

- It destroys itself as the price and then deals damage to the enemy Base or Shield that it is battling. The English print says "choose", the Japanese one names the target without that word.
- Reading A: not offered while it battles neither, for either print. Reading B: by the Japanese print the price may be paid for nothing, since there is no target to be chosen (10-2-2-1).
- For A: the text needs a battle, and what an effect needs has to be there first (10-3-1-1). Q173 refuses the activation as soon as another Unit has become the target of the attack.
- For B: only the missing word. No answer speaks of the end phase or of the main phase.
- Recommendation: A, inferred.
- If wrong: in jp a player could put it into the trash at any action step. Cases GD02-011-03 to -05.

## SO-132 GD03-069, in which turns it becomes active

- It becomes active at the end of a turn, if it is linked. Which turn: the English print says the one "when this Unit is paired".
- Reading A: the turn in which the Pilot was paired. Reading B: every turn in which it has a Pilot.
- For A: the Japanese print, which speaks of the turn of the pairing. The English one singles out a turn too, and [During Link] would say already what B wants to say.
- For B: "is paired" can name a state.
- Recommendation: A for both prints; certain for jp, inferred for en.
- If wrong: in en it could attack in every turn and still be ready to block. Case GD03-069-03.
- Whose turn it is does not matter in either reading: both prints name the turn of the pairing only. Until 2026-12-28 the entry looked at the own turn alone (found by the third
  round of the blind test); no card so far can pair this Pilot in the turn of an enemy. Case GD03-069-04.

## SO-133 GD05-119, whose Lv. is meant

- It lowers the AP of an enemy Unit that battles one of your Units of Lv.5 or higher.
- Reading A: the Lv. of the own Unit. Reading B: that of the enemy Unit.
- For A: the Japanese print, where the Lv. stands with the own Unit; in the English one it follows the own Unit directly. Q426 reads GD03-110, which is built alike, by the nearest noun.
- For B: the two halves "that is" of the English sentence could both belong to the enemy Unit.
- Recommendation: A for both prints; certain for jp, inferred for en.
- If wrong: in en the other Unit would have to be big. Cases GD05-119-01 and -03.

## SO-134 GD05-002, one card in the hand where two have to be discarded

- When it attacks, its player may discard 2 cards; if they do, an enemy Unit of the lowest Lv. goes to the bottom of the deck.
- Reading A: with one card nothing is offered. Reading B: the one card may be discarded, and then nothing follows (1-3-2, 5-20-1).
- For A: "may" asks for the whole; a part of it would be a discard for nothing. The number of cards in the hand is public (4-8-2), so nothing is given away by not asking.
- For B: 1-3-2 carries out as much as possible, and an offer "you may" is no choice of targets, so 10-2-2 does not speak of it.
- Recommendation: A, inferred. No answer on file.
- If wrong: a player could put their last card into the trash with it. Case GD05-002-06.

## SO-135 GD05-001, a price for a Unit that is active already

- Its player rests two of their Units and sets it active, once per turn. May they do so while it is active and none of the two is itself? The same for ST02-006, whose price is Resources.
- Reading A: yes; the price is paid, the use of the turn is spent, and the last part changes nothing (1-3-2-1). Reading B: an effect that can do nothing is not activated, or at least not counted.
- For A: 10-3-1-1 asks for conditions, and the text has none; once the price is paid the effect is activated (10-1-7-2). Q322 lets an active Resource be chosen to become active, with no
  result. For B: Q197 (GD02-002) says that to set an active Unit active is not carried out, and that the use is not counted then. But that effect triggers by itself; here a price has been paid.
- Recommendation: A, inferred. The blind test of 2026-12-27 names both readings and decides for none.
- If wrong: a player could not rest two Units on purpose in this way, or could do it twice in a turn. Case GD05-001-07; in GD05-001-04 the active Unit is a part of the price.

## SO-136 GD04-036, a Base that is rested in the place of one of its Units

- It rests one or two other (CB) Units and deals as much damage as Units were rested "with this effect".
- Reading A: a Base that stands in for a Unit is no Unit, so it does not count: one Unit and the Base make 1 damage, the Base alone none. Reading B: what stands in counts as the thing itself.
- For A: the words of the text; what is replaced has not happened (10-1-9-1). For B: SO-62 lets the substitute count as the resting where only the resting is asked for.
- The same for GD01-112, which rests two Units and goes on with "if you do": if one of them is replaced, the rest goes on, as in SO-62.
- Recommendation: A. No real card does this: GD05-124 speaks of the effects of (League Militaire) Units only, so an invented Base (FIX-BSUB) is needed.
- If wrong: 1 damage too little. Case GD04-036-04.
- EB01-003 counts in the same way whether three Units were rested. Until 2026-12-28 the engine still counted a Unit whose resting the Base had taken over; a blind test
  found it. EB01-003-06. No other card counts what it has rested.

## SO-137 The use of the turn when the chosen card stays as it is (EB01-087, GD01-014, GD01-098, GD03-124, GD06-073)

- Once per turn a Unit is chosen that recovers HP or is rested, and the player takes one without damage or one that is rested already. Nothing changes on the table.
- Reading A: the use is spent. Reading B: nothing was carried out, so the use is still there.
- For A: the choice is an order of the text and was carried out, the measure of SO-111 and SO-121. Another card could have been chosen.
- For B: Q197 leaves the use untouched where the only thing an effect does cannot be done to its Unit; Q188 says that nothing recovers without damage. But in Q197 the text names the Unit
  itself and nobody chooses.
- GD01-098 chooses nothing either: its Unit recovers. For A speaks there only that its player declares the effect (Q73) and could have left it alone, while the one of Q197 triggers by itself;
  13-2-13-1 counts activations. Less certain than the others.
- No answer is about a chosen card or a declared effect.
- Recommendation: A.
- If wrong: in EB01-087-07 P1 chooses once more after the second destruction.

## Invented cards wanted

For rules/fixtures.csv, in our own words. No real card of ST01 to GD02 and no fixture serves. GD02-073 to GD02-130 need no further one.

- FIX-PZR: Pilot, red, Lv.2, cost 1, AP+1, HP+1, trait (Zeon), name "Zer", no text. For GD02-020-01: every (Zeon) Pilot card of these sets is green, so
  only an invented one shows that the effect asks for the colour.
- FIX-UVDEP: Unit, purple, Lv.2, cost 1, AP 2, HP 2, trait (Vagan), "[Deploy] Draw 1." For GD03-130-05 (Q255): no (Vagan) Unit card of Lv.4 or lower
  up to GD06 has a [Deploy] effect.

## SO-138 ST12-003 and ST12-001, the use of the turn when no enemy Unit fits

- Once per turn, when the Unit destroys an enemy Unit with damage, all enemy Units up to a certain AP receive damage. At the first destruction of the turn there is none. Later in the turn there is one, and another
  Unit is destroyed.
- Reading A: nothing could be done the first time, so the effect was not activated; it works the second time. Reading B: it was activated and hit nobody; the use of the turn is spent.
- For A: Q197 (GD02-002): what the effect orders is not carried out, so it was not activated, and the answer adds that the use of the turn is still there. Q54 and 13-1-2-4: <Breach> also deals damage after a
  destruction without a choice, and it does not activate when nothing is there to be hit. Q51: <Repair> does not activate on an undamaged Unit. 1-3-2-2: an action to be done zero times is not performed.
- For B: 10-1-6-1 lets such an effect activate as soon as its event comes; nothing is chosen here, so 10-2-2 does not forbid it, and GD06-035 beside it does say "choose". Q197 can be read as being about a
  state that is there already (1-3-2-1), Q54 as a rule for <Breach> alone.
- Q438 and Q439 are about how the enemy Unit is destroyed, not about who is left.
- Found by the blind test, round 4, which had expected B. Then a new reader, who had only the official texts and was not told whose reading is which, went through all 556 answers: the texts do not decide it, A is
  better supported, moderately sure.
- Recommendation: A, inferred. It is the engine's rule for every effect that triggers by itself (docs/DESIGN.md, "Once per turn"); the same measure as in SO-111 and SO-121.
- If wrong: in ST12-003-06 FIX-U45 has no damage.
