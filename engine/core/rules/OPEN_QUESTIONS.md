# Open questions in the core rules

Where the official text is ambiguous, silent, or not the same in English and Japanese. Written 2026-12-24.
"Reading" is a recommendation, not a ruling. A scenario that depends on one names it in its source column, so a later ruling shows at once which tests to change; a question that came up after the scenarios were written names its tests instead.
A question marked settled keeps its number, its reading and its scenarios; the source that settles it stands first.
Rule numbers are those of 1.10.0. Q numbers are the official Q&A.

## OQ-1 When does a triggered effect choose its targets (10-3-3)

- **Settled 2026-12-24: at resolution.** Source: Q550, Q551 and Q552 (2026-10-16) with the card text of GD01-050. Its [Attack] effect asks for 5 AP and then chooses a target; it may activate although the Unit reached 5 AP only through another [Attack] effect resolved before it. The condition was false when the effect triggered, so the target can only be chosen at resolution. The jp text of 10-3-3 says the same.
- Texts: up to 1.2.0 both languages tie the choice to the moment of triggering. 1.3.0 ties it to the resolution, en and jp. In 1.4.0 the en text goes back to triggering; the jp text keeps resolution, up to 1.10.0.
- Change logs: the jp log lists 10-3-3 under 1.3.0 and again under 1.4.0, both times as brought in line with what really happens in play. In 1.4.0 the jp change only concerns which wordings count as choosing. The en log leaves the 1.3.0 change out.
- Both texts add that the choice is made when the instruction comes up in the effect. That happens during resolution.
- Q&A: Q484 (2026-09-11) speaks of choosing when two triggered effects are activated, not when they trigger. Q349 and Q109 to Q111 keep triggering and resolving apart.
- Reading: choose at resolution, under every version. The en wording of 1.4.0 looks like an old sentence brought back by mistake.
- If wrong: with two waiting effects the second could be aimed at a Unit the first one removes. The engine should keep the moment of choice in one place.
- Scenarios: c10-42, c10-43. The condition itself: c10-64, c10-65.

## OQ-2 Both players defeated at the same moment (11-2-1)

- 11-2-1 defeats everyone who meets a condition. 1-2-1 gives the win to the one who is not defeated. Nobody is left.
- The floor rules only settle single elimination, where the turn player loses.
- Reading: the game ends without a winner; the tournament layer applies the floor rule.
- Scenario: c1-09.

## OQ-3 Is a Command in the trash when the effects it triggered are resolved (3-4-4, 13-2-5-3)

- The Command goes to the trash when its effect has ended. Q349 resolves triggers after the Command's effect. No text says whether the move to the trash comes before them.
- Supported by Q267 (GD04-021), Q409, Q410, Q414, Q415 and Q546: a Command that may be paired "after activating" is taken from the trash, so it lies there before what follows its effect. Nothing on a Burst card.
- Reading: effect, then the card moves, then the waiting triggers. The same for a Burst card. A trigger is not part of the effect that caused it.
- If wrong: effects that count cards in the trash are off by one.
- Scenario: c10-53.

## OQ-4 Does a Base with AP deal damage to its attacker (8-5-2-4)

- For: 3-5-4-1 calls a Base's AP its strength in battle; 13-1-5-2 spares a First Strike attacker the damage from a destroyed Base; 8-5-2-4-2 gives First Strike a use against Bases.
- Against: 8-5-2-4 only lets the Unit deal damage; for two Units, 8-5-3-2 says expressly that both do; 5-5-3 speaks only of Units dealing battle damage to each other.
- None of the 111 en and 109 jp Base pages in data/ on 2026-12-24 shows an AP; the EX Base has 0 by 5-17-3-1-1.
- Reading: it deals its AP back. No known card can show the difference; refuse a real Base with AP above 0 until a ruling exists.
- Scenarios: c3-32, c8-22.

## OQ-5 Effect of a paired Command before 1.8.0 (3-4-6-3-1)

- Since 1.8.0 such an effect is a Command effect. Before, 3-4-6-3 and 3-4-6-4 make the paired card a Pilot, which speaks against it; nothing says so outright.
- Not observable: the first card that does it is GD05-035 (2026-07-24), after 1.8.0.
- Reading: before 1.8.0 not a Command effect. Confidence unknown. Before and after, the card that acts is the paired one, never the Unit above it:
  its text stands above the Pilot's name, so 3-3-9-2 does not give it to the Unit. Test: `a_paired_command_acts_for_itself`.
- Scenario: c3-29.

## OQ-6 From which day does part of a name satisfy a link condition (3-2-6-4)

- The jp log puts the rule under 1.2.0 (2025-09-12). The en and jp files of 1.2.0 do not have it, those of 1.3.0 do, and the en log does not list it.
- Before it, no rule says that a bracketed name must match in full; 2-2-2 (jp) asks for an exact match of names in general.
- Not observable: the first Units and Pilots that differ came with GD02 and ST06 (2025-10-24), after 1.3.0.
- Reading: from 1.3.0, following the texts.
- Scenario: sw-link-old.

## OQ-7 A triggered effect whose first part has no target, and a part after "Then" (10-2-2, 5-20-2)

- **Settled 2026-12-24: nothing activates.** Source: Q100 (no target, no activation) with Q233 (GD03-072, 2026-01-16): an effect that does not activate does nothing after "Then" either. No ruling shows exactly this case, a triggered effect whose first target is missing and a part after "Then".
- 5-20-2 allows the part after "Then" even if the part before cannot be resolved. 10-2-2, 10-3-3-1 and Q100 say that an effect without a possible target does not activate. For Commands 10-1-8-1-2 decides: no target for the first part, no play.
- Reading: the same for triggered effects: nothing activates. 5-20-2 is for effects that did activate and whose first part then does nothing.
- If wrong: the part after "Then" is carried out. Three cards have this shape: GD02-058, GD03-084 and ST14-005. The first two can usually choose; in the last the part after "Then" needs the chosen Unit anyway.
- Scenario: c5-45.

## OQ-8 Looking at more cards than the deck holds, and whether looked-at cards are still in the deck (10-3-5)

- 1-3-2 asks for as much as possible. No text says whether cards being looked at have left the deck, which matters because an empty deck loses at once.
- Reading: they stay in the deck until the effect moves them. Looking at a whole deck does not lose; taking its last card does.
- Scenario: c10-48.

## OQ-9 Two substitution effects for one event (10-1-9)

- No text on the order, on who chooses, or on whether a replaced event can be replaced again.
- Q494 (GD06-018): two effects that pass damage to each other apply once each. That supports "never twice by the same one"; who chooses is still open.
- Reading: the player whose card is affected chooses one; the new event may be replaced by another effect, never twice by the same one.
- Scenario: c10-51.

## OQ-10 "During this turn" effects made in the cleanup step (7-6-6-1)

- The step ends such effects and then resolves what that triggers. A trigger may make a new one.
- Reading: it ends before the next turn begins; the turn it names is over. In the same way, an effect for the end of the turn does not trigger for a card that arrives after that moment.
- Scenario: c10-52.

## OQ-11 "This Unit" in a waiting effect whose Unit has left (10-1-6-4)

- The effect still activates. Only Destroyed has a rule for reading the card's last state (13-2-8-2-1, Q69).
- Q340 (GD05-003) reads the last state of a destroyed Unit too. Q201, Q254 and Q387: a destroyed Unit cannot recover or stay.
- Reading: numbers and qualities are read from the last state on the field; instructions to do something to the Unit do nothing, since it is a new card elsewhere (4-1-5).
- Scenario: c10-54.

## OQ-12 How many Units make room for several arriving together (11-4-2-2)

- The text asks for as many as arrive. With five Units and two arriving that would leave five; only one place is missing.
- Reading: as many as needed to stay at six. 11-4-2 speaks of a full battle area for each arrival, which gives one.
- If wrong: one more Unit goes to the trash.
- The first set needs it: ST02-016 deploys two tokens at once; so do GD03-020, GD06-019 and ST13-001. Q117, Q137, Q341 and Q429 cover one arrival only. With six Units there and two arriving, two go in either reading (c11-07).
- Scenario: c11-08.

## OQ-13 Winner takes all with one player left (12-2-5-1)

- Only battle damage wins, and an empty deck eliminates. If all others are eliminated, no opponent is left to damage.
- Reading: the last player wins.
- Scenario: c12-08.

## OQ-14 A player eliminated in their own turn (12-2-5-2)

- Their cards and effects leave the game. Nothing on the rest of the turn.
- Reading: the turn ends at once, without end phase, and the next player begins.
- What of the effects of others that wait or are being carried out at that moment? Two readings.
  A: the turn is over, so nothing of it is left. B: 12-2-5-2 takes away only the cards and effects of the one who left; what the others have begun and what waits for them,
  a [Burst] already shown and an effect in place of another event included, is carried out first, in turn order, and then the next turn begins.
- Reading: B, inferred, decided 2026-12-25. With A a player could deny an enemy a [Burst] by giving up, and nothing in the rule touches the effects of the others.
  What others do for an effect of the one who left ("each player ...") is that player's effect and ends. An event that has begun, such as damage being dealt or cards on their way under a deck, is finished.
- If wrong: P2 of `a_burst_outlives_the_attacker` would not be asked any more.
- Scenario: c12-11.
- Tests: `e81`, `a_burst_outlives_the_attacker`, `a_replacement_is_not_cut_off`, `a_command_begun_is_finished`, `a_look_for_an_effect_that_is_gone_ends`, `two_leave_in_one_turn`.

## OQ-15 Who could block in battle royale before 1.10.0 (12-2-9)

- 8-3-1 lets "the standby player" block; in battle royale there are several. The official page is silent.
- Reading: every player who is not active, in turn order, one block in all. Confidence unknown; the new rule may only write down what was meant.
- Scenario: c12-16.

## OQ-16 Does a player see the teammate's hand (12-3-4, 12-3-5)

- Information may be shared, and since 1.10.0 teammates look at their hands before redrawing. 4-8-3 forbids looking at another player's hand without an effect.
- Reading: the teammate's hand is visible throughout. Decks and Shields stay hidden from all four.
- Scenario: c12-23.

## OQ-17 Redraw order inside a team before 1.10.0 (12-3-5)

- 6-2-1-6 goes player by player, the official page only team by team.
- Reading: leader first. Confidence unknown.
- Scenario: c12-25.

## OQ-18 EX Resources of the second team (12-3-6)

- 12-3-6 and the jp page give one to each of its two players. The en page reads as one for the team.
- Reading: one each; rulebook and jp team battle page agree.
- Scenario: c12-28.

## OQ-19 Order of effects triggered for two teammates at once (12-3-1)

- 10-1-6-5 lets a player order their own effects, 10-1-6-6 puts the active player first. In team battle two players are active.
- Reading: all effects of the active team first, in an order the team agrees on; the leader decides disputes (12-3-4). Each effect's own choices stay with its owner.
- Scenario: c12-35.
- The [Burst] effects of Shields that belong to two teammates and are destroyed together: the same reading. The leader of the defending team puts them in order, each owner decides whether to
  use their own. Q166 lets the defender choose the order, but knows one owner only. The other reading: each owner orders their own, in turn order.

## OQ-20 Who picks the Unit that makes room in a full team (12-3-14-1)

- One of the team's Units is chosen; by whom is not said.
- Reading: the player whose Unit arrives, from all six.
- Scenario: c12-38.

## OQ-21 Pilot on a teammate's Unit before 1.9.0 (3-3-4, 12-3-15)

- The old rule only limits the number of Pilots. 12-3-3 already said that cards are not shared.
- Reading: not allowed before either, so both sides of the switch behave the same until a ruling is found.
- Scenario: c12-41.

## OQ-22 Action steps in team battle (12-3-1, 9-4)

- A team goes through phases together. Nothing says whether the right to act passes between teams or between four players.
- Reading: between teams; one action by either member per turn, two team passes in a row end the step.
- Scenario: c12-42.

## OQ-23 A battle begun by an effect during another battle (5-22-3, 8-5-4)

- Q345, Q446, Q454 and Q499 describe such a battle from the main phase and return there. An effect used during an attack is not covered.
- Reading: the inner battle is finished first, its battle end step included; the outer one goes on. "During this battle" effects belong to the battle in which they arose. No known card needs it. For what the inner one waits: OQ-46.
- Meanwhile the attack is still going on (5-22-1): its target is still the Unit that is being attacked, and both sides of it are still battling.
- Scenario: c5-58. Tests: `attacked_also_during_a_battle_inside_the_attack`, `the_attack_goes_on_during_a_battle_inside_it`.

## OQ-26 When Linked and During Link before 1.1.0 (13-2-11, 13-2-12)

- **Settled 2026-12-24: the same meaning before the definition.** Source: the card pages, en and jp. ST02-010 and ST02-011 print During Link and ST04-011 prints When Linked; Q144 (2025-07-04, ST02-011) already rules on one of them while 1.0 was in force.
- The keywords have a definition since 1.1.0 (2025-07-24). The jp change log says they were added to cards with ST01, released 2025-07-11 (en) and 2025-07-12 (jp), when 1.0 was in force.
- Reading: the same meaning before the definition; refusing the cards would shut out cards legal on those days.
- Scenario: c13-51.

## OQ-27 A Command or [Burst] whose opening condition is false (10-2-1, 10-3-1-1)

- Rules: an effect whose conditions are not met does not activate (10-2-1) and cannot be activated (10-3-1-1). 10-3-1 puts the condition first, before the effect is declared.
- For: Q245 (GD03-103, 2026-01-16, en and jp): a Command that asks for at least three enemy Units first cannot be played with two. Q233 (GD03-072) says of a [Deploy] effect with a false opening condition that it does not activate. Q328 (EB01-073, 2026-06-12) calls the opening "If" of a Command that only draws the condition of the effect, in the words of 10-2-1.
- Doubt: every Command with such a ruling also chooses a target. A narrower reading, in which only the missing target forbids the play, is possible. No ruling says outright that a Command that only draws or deploys, or a [Burst], cannot be used then.
- Reading: such a Command or [Burst] is not offered. The condition is judged when the card would be played or the [Burst] activated, before paying.
- Read again when the effect is carried out: yes, by analogy only (decided 2026-12-24). Triggered effects are judged when resolved (Q550 to Q552), and no source treats a played card differently. So in c2-25 (Lv.7 before paying with an EX Resource, Lv.6 after) P1 draws nothing. If it were judged only once, before paying, P1 would draw 1. No source settles it: keep the second reading of the condition in one place in the code.
- If wrong: a player could play the card for nothing, for example to put it into the trash.
- The same where the condition stands behind a price: GD05-128 rests itself and then asks for a Link Unit. Without one it is not offered (GD05-128-04). If the condition were read only after paying, the Base could be
  rested for nothing.
- The first set needs it: both effects of ST04-012 open with a condition, en and jp.
- Scenarios: c4-03, c4-05, c10-59, c2-25.

## OQ-28 Choosing a Base or Shield that is being battled (5-22-1, 10-2-2-1)

- 5-22-1 counts Bases and Shields as battling. GD02-011 destroys itself as the price and then chooses the enemy Base or Shield it is battling.
- 10-2-2-1 lists the places a target may be in and leaves out the shield section. When the target is chosen the Unit has already left, so strictly it battles nothing any more.
- Reading: the card works as printed. The Base is the target if there is one, otherwise the top Shield, unseen; what the Unit battled is read from just before it left.
- If wrong: the card does nothing.
- Scenarios: c5-63, c5-64.

## OQ-29 Choosing fewer than the stated number under 1.0 (1.0/9-3-4)

- The 1.0 text asks for as many as possible, up to the stated number. The rule is gone in 1.1.0 (2025-07-24).
- Against: Q121 (GD01-003), on the official page archived with the date 2025-07-11, while 1.0 was in force, does not allow 10 cards where 12 are asked for. The card itself was released on 2025-07-25, under 1.1.0. Q556 and Q557 (2026-10-16) say the same.
- Not observable: no card of ST01 to ST04, en or jp, asks for an exact number above 1.
- Reading: follow the text of 1.0 for the old side. Confidence unknown.
- If wrong: the old side is the new one and the switch can go.
- Scenario: c10-29.

## OQ-30 An effect that watches a destruction in which its own card is destroyed too (10-1-6, 13-2-8-2-1)

- For the destroyer itself this is settled by 18 official answers, two of them on cards of ST02: Q115, Q144, Q169, Q190, Q215, Q217, Q241, Q270, Q281, Q337, Q343, Q377, Q399, Q436, Q438, Q449, Q452 and Q508. A Unit that asks for the destruction of an enemy Unit by its own battle damage gets its effect although both are destroyed. Q55 says the same of Breach. 13-2-8-2-1 and 8-5-3-2-3 fit: [Destroyed] effects wait although their card has left.
- Doubt: no answer is about a bystander, a card that watches the destruction of others and is destroyed in the same event. GD02-001, GD02-002, GD04-042 and GD06-020 have such effects.
- Reading: one principle for all. An effect that watches for an event in which cards leave the field is judged by the state just before the event: whether it is there, its During Pair and During Link, and what the destroyed card was (a Link Unit, a rested Unit, its HP). "This card" is afterwards the card in the place it went to.
- If wrong: a bystander that is destroyed too would not get its effect; the destroyer still would.
- In the code: `State::notice` and `State::destroyers` run before the cards move, `State::enter` after it; both destructions in `State::destroy` and `State::break_shields` and the return to a hand go through them.
- Tests: `rc001_a_watcher_destroyed_in_the_same_battle_still_triggers`, `rc001_a_watcher_destroyed_by_the_same_effect_still_triggers`, `rc005_a_destroyed_link_unit_is_known_as_one`, `oq30`.

## OQ-31 A replacement effect used on one of several cards destroyed at once (10-1-9-1, 10-1-6-3)

- 10-1-9-1 lets something else happen in place of an event. 10-1-6-3 lets an effect trigger once for an event that happens to several cards. Neither says whether the substitute is an event of its own.
- For: 10-1-9-1-1 puts the substitute into the place of the first event, with the same moment.
- Doubt: no card and no answer shows it. On real cards the only substitutes concern resting and battle damage (see OQ-32).
- Reading: the substitute belongs to the event it replaces a part of. If a guard is destroyed in place of one of two Units, the guard and the other Unit are destroyed in one event, and "when enemy Units are destroyed" triggers once.
- It follows that a card which is already being destroyed, or rested, in this event cannot be destroyed or rested once more in place of another: that would be nothing (compare Q417 and Q425 for resting).
- If wrong: such an effect triggers twice.
- In the code: `State::happen` puts the substitute into the batch that `Ctx::stead` names; `State::facing` is the second point.
- Tests: `rc012_a_replacement_does_not_split_one_event_in_two`, `f14`, `oq31_oq32`.

## OQ-32 A replaced event whose cause is still there (10-1-9-1, 11-2-1, 11-3-1)

- A Unit with zero HP, or a player with an empty deck, is condemned by rules management. If something else happens instead and the cause stays, the rules condemn again. No text says whether the same replacement effect may help again.
- The card pages (data/cards/en/detail/ and jp) and the Q&A were searched: no card replaces a destruction or a defeat. The printed substitutes are about resting (GD03-079, GD05-124; Q417, Q418, Q425) and about who receives battle damage (GD04-087, GD04-095, GD06-018; Q280, Q283, Q494). Q201, Q254 and Q387 only say that a destroyed Unit cannot recover or stay.
- For: Q494 stops a circle of substitutes by letting each apply once. The same idea here ends a loop that would never end by itself.
- Reading: the event comes again, and an effect that has already replaced it is not used again until the danger has passed (HP above zero, a card in the deck). Then it may help against a new event. The cause stays the first one, so Breach still sees battle damage.
- If wrong: a card that must help could hold the game in a loop, so some limit is needed in any case.
- In the code: `Core::saved`, kept up to date in `State::manage` only.
- Tests: `rc007_a_replacement_works_for_the_next_event_of_the_same_effect`, `rc011_breach_after_a_replacement_that_did_not_help`, `rc015_two_players_about_to_lose_answer_each_for_themselves`, `e22`, `e67_e69`, `e70`, `oq31_oq32`, `oq32`. No real card depends on it today.

## OQ-33 "Your opponent has so many cards in hand" with several enemies (12-2-6)

- GD01-097 asks for a number of cards in the hand of the opponent. 12-2-6 only says that every other player is meant. Whether one of them is enough, each must have that many, or the hands are added up is not said.
- For one is enough: an effect that names an enemy thing is content with one that fits, whoever owns it. Nothing on the card says "each" or "in total".
- No ruling was found on a card that counts an opponent's hand with more than one opponent; Q150 is about a duel.
- Reading: one enemy player with that many cards is enough. In a team battle the hands of two teammates are not added up, since each has a hand of their own (12-3-4).
- If wrong: in battle royale and team battle the effect can be used too often. A duel does not show the difference.
- In the code: `Cond::HandAtLeast` in src/effects.rs.
- Tests: `a_full_hand_of_one_enemy_is_enough`.

## OQ-34 "Your shield area cards" in a team battle (12-3-3, 12-3-11)

- ST02-013 keeps damage away from the cards in the shield area of its player. "Your" means the player alone (12-3-11), but the area belongs to the team and holds cards of both (12-3-3, 12-3-5).
- For the whole area: "add 1 of your Shields to your hand" takes the top Shield of the shared area, whoever owns it (12-3-8, c12-31). The same words can hardly mean fewer cards here.
- Reading: every card in the shared area is protected.
- If wrong: a Base or Shield of the teammate would receive the damage.
- In the code: `Op::GuardArea` in src/effects.rs keeps the side.
- Tests: `a_guard_for_a_team`. All cases of the card are duels.

## OQ-35 A destruction that something else takes the place of, and what hangs on it (1-3-1, 5-20-1, 10-1-9-1)

- An effect can put something else in place of a destruction, for example a return to the hand. Then nothing was destroyed (c10-49). What becomes of the rest of the text that asked for the destruction is not said.
- GD01-002 can be played without Lv. and cost by destroying a Link Unit of one's own. If that destruction is replaced and "if you do" fails (5-20-1), the card is not free. But it has been shown already: is it played the normal way if Lv. and Resources allow it, or does it go back to the hand?
- The same holds for every "if you do" behind a destruction, such as GD05-057 and ST13-014: 5-20-1 drops the second part if the first cannot be carried out, and nobody has said whether a replaced destruction was carried out.
- No ruling was found. The answers on substitutes (Q417, Q418, Q425) are about resting only, and say only that what is replaced must be possible in the first place. No real card up to GD06 replaces a destruction; only invented ones do (FIX-USUB, FIX-UGUARD).
- Reading: none, for all of these texts. The game stops with an error that names this question. For GD01-002 a game in which both kinds of cards are in the decks is refused as well.
- In the code: `new_game` and `State::play` in src/engine.rs for GD01-002; `State::event` there for the other texts, only where an "if you do" really hangs on the destruction.
- Cases: GD05-057-04, ST13-014-03. c10-49 has no "if you do" and does not depend on this.
- Tests: `a_saved_unit_is_not_decided`, `a_saved_unit_and_if_you_do`, `gd05_057_04`, `st13_014_03`.

## OQ-36 <Repair> and damage dealt in the same end step (7-6-4-1, 10-1-6-5, 13-1-1)

- GD05-051 may damage a Unit at the end of the turn. A Unit with <Repair> of the same player is undamaged when the end step begins. Does its <Repair> recover that damage?
- A: Q51 judges at the end of the turn: an undamaged Unit does not activate <Repair>, so it is not among the waiting effects. B: <Repair> triggers in any case and is judged when its turn comes, as Q197 does with other effects.
- Reading: A, inferred, decided 2026-12-25. It follows the words of Q51.
- If wrong: the player could damage the Unit first and then recover it.
- In the code: `State::turn_step` in src/engine.rs, `Step::End`.
- Tests: `repair_is_judged_when_the_end_step_begins`.

## OQ-37 Who destroys a Unit that loses HP without damage (11-3-1, OQ-25)

- Q140 (GD01-076): an HP bonus ends and the Unit is destroyed. 11-3-1 speaks of damage only. A: nobody has destroyed it, so no effect that names a destroyer triggers. B: the last damage has, or the effect that ended the bonus.
- Reading: A, inferred, decided 2026-12-25. Its own [Destroyed] effect triggers, since the card was destroyed.
- If wrong: "when this Unit destroys an enemy Unit" would trigger for an earlier attacker.
- In the code: `State::manage` in src/engine.rs names the cause only for damage that has just been dealt.
- Tests: `lost_hp_has_no_destroyer`.

## OQ-38 "That player" when one event destroys cards of several enemies (12-2-6)

- An effect can destroy cards of several enemies in one event (GD05-033). A text that then speaks of "that enemy player" could mean the first, each of them or one the player picks.
- Reading: none. The loader refuses the word behind anything but battle damage, which hits one side. Real cards that say it (GD05-034, ST10-001) ask for battle damage.
- In the code: `When::Destroys` in src/check.rs.
- Tests: `words_that_would_do_less_than_they_say`.

## OQ-39 A Pilot whose Unit is gone before it is paired (7-5-2-2, 11-1-2)

- The HP of a Unit can hang on the cards in hand. If the last one is a Pilot played on this Unit, the Unit is destroyed before the two are paired. No real card reaches that.
- A: the Pilot goes to the trash, like a card that was played without effect; its Resources are spent. B: it goes back to the hand, since the play could not be carried out (1-3-2).
- Reading: A, inferred, decided 2026-12-25.
- In the code: `Task::Finish` in src/engine.rs.
- Tests: `rb002_the_unit_dies_while_its_pilot_is_played`.

## OQ-40 Whether what several players do for one effect is one event (10-1-6-3, 12-2-4)

- When every player carries out a part of one effect, they do so in the order of the turn (12-2-4), and the official answers call that simultaneous (Q319, Q320, Q321, Q331). A trigger works once for one event (10-1-6-3). Nobody has said whether the parts together are that one event.
- A: one event. An effect that waits for it triggers once and is about all the cards concerned. What the players destroy falls together, so each of these cards notices the others (10-1-6-4). B: one event for each player, so the effect triggers once for each part in which something happened.
- Reading: A, inferred, decided 2026-12-26, since the answers say so of the doing itself. Two instructions one after the other stay two events. No real card reaches the difference so far: the parts on real cards draw, look, discard and place tokens, and only the player concerned listens to that.
- If wrong: a listener triggers once too few when several enemies are concerned.
- In the code: `AtOnce` in src/state.rs, `heard` and `Task::EachDo` in src/engine.rs. The loader refuses an instruction after a destruction inside such a part, and parts within parts.
- Tests: `ec002_all_enemies_destroy_and_it_triggers_once`, `mended_who_falls_in_the_first_part_notices_the_second`, `mended_a_second_instruction_is_a_second_event`, `mended_every_listener_hears_it_once`.
- Not covered, and no card needs it: if a part of one player breaks Shields and Units or Bases fall when all have done theirs, a trigger that watches both hears two events, since the
  Shields go at once and a destruction waits for the end of the effect. The cards with such parts draw, look, discard, place EX Resources or deploy tokens (searched on 2026-12-28).

## OQ-41 Whose effect it is when another player carries it out (12-2-4, 12-2-5-2)

- "Each player chooses one of their Units and destroys it" on a card of P1. For the Unit of P2 this can be an effect of an enemy or P2's own doing. That decides whether "can't be destroyed by enemy effects" protects it, who is the cause, and what ends when P1 or P2 leaves the game.
- A: the effect belongs to the player whose card it is, whoever carries it out. B: each part belongs to the player who carries it out.
- Reading: A, inferred, decided 2026-12-26. It goes with OQ-14, by which such an effect ends with the player whose card it is. "You" in the text of a part is still the one who carries it out.
- If wrong: a protected Unit survives, or an effect ends, in a few games with effects for every player.
- In the code: `Ctx::by` against `Ctx::player` in src/state.rs. The loader refuses an effect for the turn inside such a part, because "you" in it could be either.
- Tests: the three `ec003_...`, `mended_setting_active_for_another_player_is_an_enemy_effect`, `mended_choosing_for_another_player_is_an_enemy_command`, `right_destroyed_by_an_enemy_effect_that_one_carries_out`.

## OQ-42 A choice that is half made when another player leaves (1-2-4, 12-2-5-2)

- Somebody has picked one of two cards, and then another player concedes. The rules do not know half a choice.
- A: what was picked belongs to the effect that asked. If that effect is still there with the same question, the picks stay; if it went with the player who left, the next question begins without picks. B: every choice begins again. C: the picks stay whenever the next question looks the same.
- Reading: A, inferred, decided 2026-12-26. It changes no result of a rule, only how much has to be clicked again, but C let the pick for one effect count for another.
- In the code: `asker` in src/engine.rs.
- Tests: `ec004_a_choice_begun_for_an_effect_that_is_gone_is_not_taken_over`.

## OQ-43 One Unit is given the same once-per-turn effect twice (13-2-13, 13-2-13-2)

- Two Commands with the same words each give one Unit an effect that works once per turn. 13-2-13-2 speaks of several cards that have a copy each, not of one card that has two.
- A: they are two effects, and each works once. B: the Unit has the effect once, however often it is given, and it works once in all.
- Reading: A, inferred, undecided 2026-12-26: 5-16-1 has the card add an effect each time it gains one. No real card gives an effect of this kind for a time, so no game hangs on it yet. The judge complains about neither reading.
- If wrong: one use too many for a Unit that two Commands have named.
- In the code: `Key::Given` in src/state.rs has a number for each time; `Course::over` in src/course.rs counts the times.
- Tests: `once_per_turn_given_twice`.

## OQ-44 A keyword that has triggered and is gone when its turn comes (10-1-6-1, 10-1-6-4, 13-1-1-1, 13-1-2-1)

- GD01-054 has <Breach 3> only while its AP is 5 or more. It destroys an enemy Unit, and an effect that is resolved before <Breach> takes its AP down. Q133 speaks of a loss before the
  battle damage, where nothing has triggered yet. The same can happen to <Repair> at the end of the turn, for example with the condition of EB01-063.
- A: it still activates, with the number it had when it triggered. 13-1-2-1 and 13-1-1-1 describe both keywords as effects that wait for an event, 10-1-6-1 lets such an effect activate by
  itself once the event has come, and 10-1-6-4 and Q111 resolve one that waits even after its Unit has left. Effects that a Unit has only During Pair or During Link, or for a time, are treated
  in the same way here (OQ-30).
- B: whoever no longer has the keyword does nothing. 10-1-6-2 can be read as asking for the condition twice, and Q197 and Q550 to Q552 judge an "if" inside a text when its turn comes. But
  that "if" belongs to the effect, while the condition here decides whether the Unit has the effect at all; and the condition of the trigger, the destruction, stays fulfilled.
- Reading: A, inferred, decided 2026-12-26. No official answer names the case.
- If wrong: up to 3 damage too many to a shield area, or 2 HP too many for a Unit.
- In the code: `Waiting::number`, `State::destroy` and `State::resolve` in src/engine.rs; the judge: `amounts` in src/course.rs.
- Tests: `what_waits_keeps_its_number`; with GD01-054 and EB01-063 the two rows oq44 in tests/cards_gaps_timing.rs.

## OQ-45 A quality that hangs on the HP, when the Unit falls in its own battle (2-8-2, 8-5-3-2-3, 13-1-2-1, 13-1-2-3)

- GD03-061 has <Repair 3> while it has 1 HP, and its Pilot EB01-064 gives <Breach 1> to a Unit that has <Repair>. With 1 HP left it attacks a Unit; both are destroyed at the same time. <Breach> activates even
  when both fall (13-1-2-3), but does the Unit still have it?
- A: no. The damage lies on both before either is destroyed, and a card is destroyed when its HP has become zero (2-8-2): when it destroys the other one it has no HP, not 1.
- B: yes. What it had when the damage was dealt counts.
- Reading: A, inferred, decided 2026-12-27. No official answer names the case. The other way round, a Unit that the same damage leaves with 1 HP has the keyword when it destroys the other one.
- Not open: a Unit that falls from more than 1 HP to none never had 1 HP. The engine gave it <Breach 1> until 2026-12-27, because the card file said "1 or less"; random game 1466953 found it.
- If wrong: 1 damage too few to a shield area.
- In the code: `HpMin`, `HpMax` in src/state.rs, `State::destroy` in src/engine.rs; the judge: `amounts` and `damage` in src/course.rs.
- Tests: `breach_deals_its_number`; with GD03-061 and EB01-064 the rows oq45 and one_hp in tests/cards_gaps_timing.rs.

## OQ-46 What a battle begun by an effect waits for before it ends (8-5-4, 8-6-2, 10-1-6-7)

- GD05-017 and ST13-001 both trigger when a Pilot is paired. The battle that GD05-017 begins is fought first, and nothing triggers in it. Is it over before the effect of ST13-001 is carried out? ST13-012 on the attacker draws
  for an enemy Unit destroyed while it is attacking, and that effect can destroy one.
- A: it is over. 8-5-4 and 8-6-2 let the step end when the effects that came up in it are done, and the Japanese text (1.9.0) says the same. The effect of ST13-001 came up with the pairing, before the battle. What triggers in
  answer to an effect of the step counts as a part of it (10-1-6-7).
- B: it goes on. Q345 and Q446 speak of all triggered effects being resolved before the battle ends, without saying which.
- Reading: A, inferred, decided 2026-12-27. The answers explain an ordinary case in which nothing else waits, and with B the order in which two simultaneous effects are taken would decide whether the second one happens in a battle.
- It follows that what the same effect has triggered before it begins the battle waits as well until the battle is over.
- If wrong: a card too few for ST13-012 or GD01-094 when two effects trigger together.
- In the code: `Core::inner` in src/state.rs, `State::fought_out` in src/engine.rs, `Op::Battle` in src/effects.rs.
- Tests: `a_token_from_the_pairing_after_nus_battle_is_outside_it`, `a_battle_by_an_effect_ends_before_what_triggered_ahead_of_it`, `a_battle_by_an_effect_does_not_make_the_older_effects_forget`.

## OQ-47 What a protection has kept from happening, when the protection ends (1-3-3, 10-1-5-6)

- GD05-112 gives an enemy Unit AP-3 for the turn; the Unit is linked with GD01-090, whose text says that enemy effects cannot reduce its AP. Later in the turn the Pilot is destroyed. Does the Unit lose the 3 now?
- A: no. What cannot be done is not done (1-3-3), and Q147 calls the giving of AP-3 the thing that cannot happen here. The loss was tried while the protection was there, so there is nothing that could come back.
- B: yes. The loss lies on the Unit and only its value is held back; constant effects are worked out anew each time (10-1-5-6).
- Reading: A, inferred, decided 2026-12-27. The engine already said that the instruction was not carried out, for "If you do" (5-20-1); both cannot be true at once.
- SO-7 is the other case and stays as it is: the loss was there first, the protection came later. It covers the loss as long as the link lasts.
- If wrong: a Unit that loses GD01-090 has too much AP until the end of that turn.
- In the code: `Op::Give` in src/effects.rs.
- Tests: `an_ap_cut_prevented_by_duo_cannot_wait_for_him_to_leave`, `a_loss_of_ap_that_cannot_happen_leaves_nothing_behind`.

## OQ-48 Who has done it when every player does a part of an effect (12-2-4, 12-3-10, 12-3-11)

- EB01-059 of P1 lets every player choose a Resource of their own and set it active. ST14-015 asks whether you have set one of your Resources active with an effect in this turn. The teammate of P1 plays it: have they?
- A: yes. Q321 says that every player performs the effect, one after the other in the direction of play, and that it counts as simultaneous. ST14-015 does not ask whose effect it was.
- B: no. Everybody chooses, but only P1 carries out the instruction that sets them active.
- Reading: A, inferred, decided 2026-12-27. It goes with OQ-41: the effect still belongs to P1, but who has acted is somebody else. A Resource that was active already is not set active (Q322), so it does not count for its owner.
- What P1 alone does to a Resource of the teammate is no doing of the teammate.
- If wrong: two active Resources too few for the player of ST14-015 in a team battle.
- In the code: `Ctx::shared` in src/state.rs, `Op::Ready` in src/effects.rs.
- Tests: the four `psycho_zaku_...` in tests/deep_dive.rs, `a_resource_that_a_teammate_sets_active_is_not_ones_own_doing`.

## OQ-49 A yes to <Development>, when another player leaves before the cards for it are chosen (1-2-4, 12-2-5, 13-1-8)

- P1 says yes and is asked which cards to remove. Before one is chosen, P3 concedes. May P1 say no now? The value of the effect can have changed: ST10-008 draws a card for every enemy player.
- A: no. The first question is answered in full, and everybody has seen it. The game goes on where it was, with the choice of the cards.
- B: yes. The cards have not been removed yet, so nothing has been done that could not be taken back.
- Reading: A, inferred, decided 2026-12-27. The English floor rules (2.7) hold players to what they have said they do. OQ-42 is about something else, a single question that is only half answered.
- It is the same with all nine cards that have <Development>.
- If wrong: a player pays for an effect that has lost a part of its worth, in a game of three or more.
- In the code: `Task::Agreed` in src/state.rs, `develop` in src/engine.rs.
- Tests: `unrelated_concession_does_not_reopen_accepted_development`, `delta_kai_acceptance_survives_concession_with_unchanged_choices`, `a_yes_to_development_is_a_decision`.

## OQ-50 A pair of which one half cannot be chosen any more (1-2-4, 1-3-2, 10-3-3)

- GD04-015 chooses one Unit of yours and one of an enemy and rests them. P1 has picked their own; then the only enemy with a fitting Unit concedes. Is the own Unit rested alone?
- A: no. It is one instruction with one choice, and by Q265, Q327 and seven more answers it needs both. That is asked when the choice is made (10-3-3), and the choice is not made before both are named.
- B: yes. The effect was activated while both were there, and what is possible is done (1-3-2).
- Reading: A, inferred, decided 2026-12-27. For all thirteen cards that name one of each side in one sentence and then rest or damage both; for ST13-001, which lets the two battle, it makes no difference.
- GD04-071 takes both cards from one's own trash, which nobody else's leaving can change.
- If wrong: one Unit or Base rested or damaged too few, in a game of three or more.
- In the code: `Op::Choose` in src/effects.rs, `Ctx::half` in src/state.rs. Two choices that follow one another directly are one instruction (docs/CARD_WRITING.md).
- Tests: `gun_ez_cannot_rest_just_one_of_the_two_required_targets`, `two_unicorns_cannot_hit_just_the_friendly_unit`, `half_a_pair_is_not_enough`, `a_pair_without_its_first_half`.

## OQ-51 <First Strike>, when another card is destroyed in place of the Unit attacked (13-1-5-2, 8-5-3-2)

- GD05-055 has <First Strike> and attacks GD06-018, whose player lets GD02-048 take the damage. GD02-048 is destroyed; GD06-018 is not hurt. Does GD06-018 deal its damage?
- A: yes. The Unit or Base whose damage falls away is the one that was attacked, and that is the one that must have been destroyed. By 8-5-3-2 it deals its damage, and 13-1-5-2 only puts that after the first hit.
- B: no. An enemy Unit has been destroyed by this battle damage (Q493: what is passed on is still battle damage), and the sentence does not say that it must be the one attacked.
- Reading: A, inferred, play has stayed as it was. Both texts, en and jp, name the destroyed one with less care than the one that hits back, but the sentence before speaks of the Unit attacked alone.
- <Breach> asks for the card that was really destroyed and goes on (13-1-2-1).
- If wrong: a Unit with <First Strike> takes no damage when what it destroys is a third card. GD04-087, GD04-095 and GD06-018 pass battle damage on.
- In the code: `Task::Battle` at the damage step in src/engine.rs.
- Tests: `the_first_strike_victim_is_not_the_one_who_hits_back`.

## OQ-52 The last enemies concede while all players carry out one effect (1-2-4, 11-2-1, 12-2-4)

- EB01-023 with three players and one card in each deck. P1 has taken the last card. P2 concedes when it is their turn to choose, and then P3. Has P1 won, or has nobody?
- A: P1 has won. A concession counts at once (1-2-4) and leaves P1 alone. An empty deck counts only at the next rules management (1-2-3), and that waits until all have done their part (Q319).
- B: nobody. With the concession of P3 the last part is over, so the empty deck of P1 belongs to the same moment, and all three are defeated together (11-2-1, OQ-2).
- Reading: A, inferred, play has stayed as it was. SO-124 and OQ-2 are about several players who fulfil a condition; a player who gives up loses without one.
- If wrong: a game without a winner in place of a win for P1, in a game of three or more.
- Tests: `le_cygne_if_both_concede_before_defeat_is_checked`.

## OQ-53 A card of a kind is to be taken from the hand, and the hand holds none (1-3-2, 4-8-2, 4-8-3, 10-1-3)

- ST08-006 has a Unit card of one trait shown and put under the deck, and the text has no "may". P1 has three cards in hand and none that fits. Who learns that, when, and from what?
- A: P1 is asked, as with a card that fits, and answers that there is none. Nothing is shown. What hangs on the card does not happen.
- B: nobody is asked, and the game goes on. Then everybody knows it before P1 has said a word.
- C: P1 shows the hand, so that the others can believe it.
- Reading: A, decided 2026-12-27. That P1 is asked is the measure of this engine: whatever only one player can see shows by that player's answer and not before. The rest is inferred.
  "None" is the only answer left, for what is impossible is not done (1-3-2). Whoever has a card that fits cannot give it, since as much as possible has to be done (10-1-3, SO-17).
- Against C: no one else may look at a hand unless a text says so (4-8-3), and the English floor rules let players look into hidden places only for an effect (4.13).
- How many cards a hand has is public (4-1-3). So for an empty hand nobody is asked.
- After a yes to a "you may" it is the same. Whether a use of the turn is spent is seen by all, so the answer decides that too (SO-111).
- Cards: GD05-129, GD06-039 and ST08-006 without a "may"; GD01-028, GD01-125, GD02-003, GD02-021, GD02-071, GD02-125, GD04-070, GD05-034, GD05-130 and ST03-010 with one.
- If wrong: the others learn the same a step earlier or later. No game ends in another way.
- In the code: `State::unseen` and `Op::Choose`, `Op::DiscardOf` in src/effects.rs, `Task::EachChoose` in src/engine.rs.
- Tests: `only_the_player_can_say_that_no_card_of_the_hand_fits`, `an_empty_hand_is_not_asked_for_a_card`, `a_part_of_the_discard_is_done`, `every_player_says_so_for_their_own_hand`,
  `whoever_has_not_looked_learns_nothing_from_the_question`, `a_discard_that_finds_no_card_is_none`, `the_use_of_the_turn_is_kept_or_spent_by_the_answer`.

# Where Q&A and rules text do not agree

Both are recorded; the scenario follows the reading given here.

## OQ-24 Q100 against 10-1-8-1-2

- **Settled 2026-12-24: by portion, as in 10-1-8-1-2.** Source: Q408 (GD05-110), Q413 (GD05-120) and Q538 (GD06-101): the first part lacks its target, so no play. Q244 (GD03-101): the card is played although its later part cannot choose.
- Q100 (2025-07-04) forbids playing a card when a required target is missing. 10-1-8-1-2, since 1.4.0, asks only for the targets of the part before "Then" or "If you do".
- Reading: the rule narrows the general answer; it is later and more exact. Before 1.4.0 Q100 holds in full (switch command_targets_by_portion).
- Scenario: c10-32.

## OQ-25 Q140 against 11-3-1

- **Settled 2026-12-24: zero HP destroys whatever the cause.** Source: Q140 (GD01-076), an official answer to exactly this case, already on the archived page of May 2025 and unchanged since.
- 11-3-1 destroys a card whose HP reaches zero after receiving damage. In Q140 (2025-07-11) a Unit is destroyed when an HP bonus ends, without new damage. 2-8-2 and 3-2-5-2 ask only for zero HP.
- Reading: Q140. Zero HP destroys whatever the cause.
- Scenarios: c2-18, c10-04.
