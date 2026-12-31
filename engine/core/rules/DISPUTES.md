# Disputes

Cases and scenarios that turned out to be wrong, or that somebody believes to be wrong. One paragraph each: what it is, what is wrong, the source, the date.
A setup is corrected only where a rule or an official answer leaves no doubt. Everything else stays as it is, with its test red, until it is decided.

## GD01-121-02 (corrected 2026-12-25)

The case lets P2 decline the [Burst] of GD01-121. That [Burst] uses the [Main] effect of the card, which has to choose a rested Unit with <Blocker>, and the
setup had none: the only Unit in play was the attacking FIX-U22, rested but without the keyword. An effect that cannot choose its target does not activate
(10-2-2, Q100), so P2 is not asked, and nothing can be declined; scenario c13-41 says the same of FIX-SPING. The setup now has a rested FIX-U25+Blocker for P2, as in
GD01-121-01. Steps and expected result are unchanged. All other cases and scenarios were searched for the same mistake on that day, and none has it.

## FIX-CSAC does destroy: EB01-068-04, GD03-078-03, GD04-011-02, GD04-017-03, GD04-058-02, GD04-086-04, ST09-002-03 (corrected 2026-12-25)

These seven cases said of a Unit that an own effect had put from the field into the trash that it was not destroyed. By 5-10-1, as it reads since 1.1.0, it was:
only a card that rules management removes because its area is full is not (5-10-4). Scenario c5-17 says the same of exactly this fixture. The mistake came from the list of
words in rules/README.md, which said that being put into the trash alone does not count; that line is corrected too. Cards and engine followed the rule all along.
The new results come from the card texts and the rules, and they agree with those of the reviewer of gd03d. What the cases wanted to show, a Unit that leaves
without being destroyed, stays in each of them: with FIX-CBNC, or with FIX-CBNCB where the Pilot would come to the hand with its Unit anyway (3-3-6).

| case | old result for FIX-CSAC | new result for FIX-CSAC | without being destroyed |
|---|---|---|---|
| EB01-068-04 | nothing offered, both cards in the trash | EB01-068 may go on top of the deck, and does | FIX-CBNC, as before: nothing offered; now played first |
| GD03-078-03 | both cards in the trash | GD03-122 back in the hand | new, FIX-CBNCB: both at the bottom of the deck |
| GD04-011-02 | no token | one T-021, for GD04-014 is another friendly Unit of the trait | new, FIX-CBNC: no token |
| GD04-017-03 | no token | one T-023, rested | new, FIX-CBNC: no token |
| GD04-058-02 | GD03-096 in the trash | GD03-096 back in the hand: own turn, (Vulture) Pilot | new, FIX-CBNCB: both at the bottom of the deck |
| GD04-086-04 | no EX Resource | a new EX Resource | new, FIX-CBNC: none |
| ST09-002-03 | ST09-005 stays in the trash | ST09-005 has to be taken into the hand | FIX-CBNC, as before: it stays; now played first |

The setup of GD04-011-02 also says now that GD04-014 stands there without a Pilot, as its test always had it. All other cases and scenarios were searched for the same mistake on
that day, also with Bases, tokens and Resources, and none has it: wherever else a card goes from the field into the trash without being destroyed, it makes room (5-10-4).
FIX-CSAC is the only invented card that puts a card from the field into the trash without the word "destroy", and up to GD06 no printed text does (searched by script).

## GD05-057-04 and ST13-014-03: a replaced destruction before "if you do" (corrected 2026-12-25)

Both cases let FIX-USUB go back to the hand in place of being destroyed and said that the part behind "if you do" is then not done. There is no source for that. 5-20-1 drops this
part if the first one cannot be carried out, but not a word says whether a destruction that something else took the place of was carried out. The answers on substitutes (Q417, Q418,
Q425) are about resting, and no real card up to GD06 replaces a destruction. The reviewer of GD05 had called it unclear (R5-7). What is unknown stays unknown: both cases
now expect that the game stops with an error that names OQ-35, as it does for GD01-002, and OQ-35 covers every such text. That FIX-USUB can be chosen does not hang on the question
and stays in both cases. The two tests are red until the engine has the error. Scenario c10-49 has no "if you do" and is unchanged.
