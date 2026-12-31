//! Replays, invariants and random play.
use crate::cards::*;
use crate::course::*;
use crate::engine::*;
use crate::observe::Ev;
use crate::rules::*;
use crate::state::*;
use serde::{Deserialize, Serialize};

/// Seed, setup and actions, with a fingerprint of the card texts and the state hash after the start and after every action.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Replay { pub config: Config, pub decks: Vec<Deck>, pub seed: u64, pub actions: Vec<Action>, pub texts: u64, pub hashes: Vec<u64> }
impl Replay {
    pub fn write(&self) -> String { ron::to_string(self).unwrap() }
    pub fn read(text: &str) -> Result<Replay, String> { ron::from_str(text).map_err(|e| e.to_string()) }
    /// Plays it again and compares every hash.
    pub fn verify(&self, db: &CardDb) -> Result<State, String> { self.play(db, &mut |_, _, _| ()) }
    fn play(&self, db: &CardDb, look: Look) -> Result<State, String> {
        let mut s = new_game(db, self.config.clone(), &self.decks, self.seed).map_err(|e| e.join("; "))?;
        if s.texts() != self.texts { return Err("the card texts are not those the game was played with".into()) }
        let check = |s: &State, i: usize| if self.hashes.get(i) == Some(&s.hash()) { Ok(()) } else { Err(format!("hash differs after action {i}")) };
        if self.hashes.len() != self.actions.len() + 1 { return Err(format!("{} hashes for {} actions", self.hashes.len(), self.actions.len())) }
        check(&s, 0)?;
        look(Moment::Begin, 0, &mut s);
        for (i, a) in self.actions.iter().enumerate() { s.apply(*a).map_err(|e| format!("action {}: {e}", i + 1))?; check(&s, i + 1)? }
        Ok(s)
    }
}

/// What must be true whenever a player has to decide, and at the end.
pub fn check_invariants(s: &State) -> Result<(), String> {
    let mut seen = vec![0u8; s.cards.len()];
    let mut look = |list: &[Cid], z: Zone| -> Result<(), String> {
        for &c in list { seen[c] += 1; if s.cards[c].zone != z { return Err(format!("card {c} lies in {z:?} but says {:?}", s.cards[c].zone)) } }
        Ok(())
    };
    for t in &s.seats {
        for (l, z) in [(&t.deck, Zone::Deck), (&t.resource_deck, Zone::ResourceDeck), (&t.resources, Zone::Resources), (&t.battle, Zone::Battle), (&t.hand, Zone::Hand),
            (&t.trash, Zone::Trash), (&t.removal, Zone::Removal), (&t.outside, Zone::Outside), (&t.gone, Zone::Gone)] { look(l, z)? }
    }
    for a in &s.areas { look(&a.base, Zone::Base)?; look(&a.shields, Zone::Shields)?; if a.base.len() > 1 { return Err("two Bases".into()) } }
    look(&s.limbo, Zone::Limbo)?;
    for (c, k) in s.cards.iter().enumerate() {
        if let Some(u) = k.unit {
            seen[c] += 1;
            if s.cards[u].pilot != Some(c) || k.zone != Zone::Battle || s.cards[u].zone != Zone::Battle { return Err(format!("Pilot {c} is not under its Unit")) }
        }
        if let Some(p) = k.pilot { if s.cards[p].unit != Some(c) { return Err(format!("Unit {c} has a Pilot that does not know it")) } }
        if seen[c] != 1 { return Err(format!("card {c} ({}) lies in {} places", s.def(c).number, seen[c])) }
        if s.objs[k.obj.0 as usize] != c { return Err(format!("card {c} and its object number disagree")) }
        if s.def(c).token && !(k.zone.field() || matches!(k.zone, Zone::Outside | Zone::Gone)) { return Err(format!("token {c} in {:?}", k.zone)) }
        if !k.zone.field() && (k.rested || k.damage != 0 || k.pilot.is_some()) { return Err(format!("card {c} carries marks outside the field")) }
        if k.damage < 0 { return Err(format!("card {c} has negative damage")) }
        let bad = match k.zone { Zone::Battle => s.def(c).kind == Kind::Base || s.def(c).kind == Kind::Resource, Zone::Base => s.def(c).kind != Kind::Base, Zone::Resources => s.def(c).kind != Kind::Resource, _ => false };
        if bad { return Err(format!("card {c} is of the wrong type for {:?}", k.zone)) }
    }
    for t in &s.seats {
        // What the others are said to know of a hand must be in it.
        for (v, told) in t.told.iter().enumerate() {
            let mut hand = s.defs_of(&t.hand);
            for d in told { match hand.iter().position(|x| x == d) { Some(i) => { hand.swap_remove(i); } None => return Err(format!("P{} knows a card that is not in the hand", v + 1)) } }
        }
        if t.battle.len() > 6 { return Err("seven Units".into()) }
        if t.resources.len() > 15 || t.resources.iter().filter(|&&c| s.def(c).token).count() > 5 { return Err("too many Resources".into()) }
    }
    if s.cfg.rules.new(Switch::TeamUnitLimit) { for side in &s.sides { if side.iter().map(|&p| s.seats[p].battle.len()).sum::<usize>() > 6 { return Err("a team with seven Units".into()) } } }
    if s.outcome.is_some() { return who_won(s) }
    check_left(s)?;
    let Some(ask) = &s.ask else { return Err("nobody decides and the game is not over".into()) };
    let acts = s.legal_actions();
    if !acts.iter().any(|a| a.act != Act::Concede) { return Err(format!("no action for {:?}", ask.why)) }
    // What several players do in one effect counts as done at the same time (Q319 to Q321, Q331), so nobody is judged before the last of them is through.
    let mut dead = Ok(());
    if s.started && !s.stack.iter().any(|t| matches!(t, Task::EachDo { .. })) {
        // Said last, so that it hides nothing else.
        for c in s.field() { if s.hp_left(c) <= 0 && !s.stack.iter().any(|t| matches!(t, Task::Event { would: Would::BeDestroyed, .. })) && !s.ctxs.iter().any(|x| x.stead.as_ref().is_some_and(|y| y.saves == Some(Fate::Card(s.obj(c))))) { dead = Err("a card without HP is still there".into()) } }
        for &p in s.order.iter().flat_map(|&x| &s.sides[x]) { if s.seats[p].deck.is_empty() && !s.stack.iter().any(|t| matches!(t, Task::Defeat { .. })) && !s.ctxs.iter().any(|x| x.stead.as_ref().is_some_and(|y| y.saves == Some(Fate::Side(s.side(p))))) { return Err("a player with an empty deck plays on".into()) } }
    }
    check_values(s)?;
    if (1..s.used.len()).any(|i| s.used[..i].contains(&s.used[i])) { return Err("an effect that works once per turn is marked as used twice".into()) }
    let over = |until: Until, battle: u32| until == Until::Battle && !s.battles.iter().any(|b| b.id == battle);
    if s.mods.iter().any(|m| over(m.until, m.battle)) || s.passes.iter().any(|m| over(m.until, m.battle)) || s.guards.iter().any(|m| over(m.until, m.battle)) { return Err("an effect of a battle that is over".into()) }
    if matches!(ask.why, Why::Main | Why::Action) {
        // Free to act means that nothing is left over.
        if !s.waiting.is_empty() { return Err("an effect waits while a player may act".into()) }
        if !s.ctxs.is_empty() || !s.limbo.is_empty() || !s.hits.is_empty() || !s.beaten.is_empty() { return Err("an effect was left unfinished".into()) }
        if s.seats.iter().flat_map(|t| &t.deck).any(|&c| s.cards[c].known != 0) { return Err("somebody knows where a card of a deck lies after the look is over".into()) }
        if s.battles.is_empty() != (ask.why == Why::Main || s.step == Step::EndAction) { return Err("a battle too many or too few".into()) }
        if ask.why == Why::Main && s.stack.len() != 1 { return Err("work left on the stack in the main phase".into()) }
        offered(s, &acts)?;
    }
    waits(s)?;
    dead
}
/// Nothing hangs on somebody who has left, or on a card or an effect that is gone (12-2-5-2), and nobody goes on looking at cards of a deck.
fn check_left(s: &State) -> Result<(), String> {
    for (place, tie) in s.ties() {
        let gone = match tie {
            Tie::Player(p) => !s.order.contains(&s.side(p)), Tie::Side(x) => !s.order.contains(&x),
            Tie::Card(o) => s.cards[s.objs[o.0 as usize]].zone == Zone::Gone, Tie::Effect(id) => !s.ctxs.iter().any(|x| x.id == id),
        };
        if gone { return Err(format!("{place} is left over: {tie:?} is gone")) }
    }
    if s.started && !s.order.contains(&s.active) && !matches!(s.stack.first(), Some(Task::Begin(_))) { return Err("the turn of a player who is out goes on".into()) }
    // A card of a deck is seen by its owner while they carry out an instruction to look, and by nobody else.
    for k in s.cards.iter().filter(|k| k.zone == Zone::Deck && k.known != 0) {
        let moving = s.stack.iter().any(|t| match t { Task::ToBottom { groups, .. } => groups.iter().any(|g| g.1.contains(&k.obj)), Task::Arrive { cards, .. } => cards.contains(&k.obj), _ => false });
        let looks = |t: &Task| matches!(t, Task::Op { ctx, op: Op::Look(..) | Op::LookTake(..) } if s.ctxs.iter().any(|x| x.id == *ctx && x.player == k.owner));
        if !moving && !(k.known == 1 << k.owner && s.stack.iter().any(looks)) { return Err("somebody looks at a card of a deck without an effect".into()) }
    }
    Ok(())
}
/// AP, HP and keywords of every card on the field, worked out in another way than `State::ap` does it: begin with what is printed, add what
/// every constant effect gives whose condition holds for the values so far, and begin again with the result until nothing changes any more.
pub fn check_values(s: &State) -> Result<(), String> { compare_values(s, s) }
/// What `t` says of the cards on the field, against what comes out by hand for `s`.
pub fn compare_values(s: &State, t: &State) -> Result<(), String> {
    use Keyword::*;
    const WORDS: [Keyword; 7] = [Repair, Breach, Support, Blocker, FirstStrike, HighManeuver, Suppression];
    #[derive(Clone, PartialEq, Debug)]
    struct Values { ap: i32, hp: i32, words: [i32; 7] }
    let place = |k: Keyword| WORDS.iter().position(|&w| w == k).unwrap();
    fn holds(s: &State, x: &Ctx, me: Cid, v: &Values, c: &Cond) -> bool {
        let fits = |f: &Filter| -> bool {
            fn fits(s: &State, x: &Ctx, me: Cid, v: &Values, f: &Filter) -> bool {
                match f {
                    Filter::Has(k) => v.words[WORDS.iter().position(|w| w == k).unwrap()] > 0,
                    Filter::ApMax(n) => v.ap <= *n, Filter::ApMin(n) => v.ap >= *n, Filter::HpMax(n) => v.hp - s.cards[me].damage <= *n, Filter::HpMin(n) => v.hp - s.cards[me].damage >= *n, Filter::ApUpTo(n) => v.ap <= s.number(x, n),
                    Filter::OneOf(l) => l.iter().any(|f| fits(s, x, me, v, f)),
                    Filter::AllOf(l) => l.iter().all(|f| fits(s, x, me, v, f)),
                    Filter::Not(f) => !fits(s, x, me, v, f),
                    f => s.passes(me, f, x.player, Some(x.this)),
                }
            }
            fits(s, x, me, v, f)
        };
        let num = |n: &Num| -> i32 {
            fn num(s: &State, x: &Ctx, v: &Values, fits: &dyn Fn(&Filter) -> bool, n: &Num) -> i32 {
                match n { Num::ThisAp | Num::Ap(What::This) => v.ap, Num::Plus(a, b) => num(s, x, v, fits, a) + num(s, x, v, fits, b), Num::Count(What::This, f) => f.iter().all(fits) as i32, Num::Sub(a, b) => num(s, x, v, fits, a) - num(s, x, v, fits, b), n => s.number(x, n) }
            }
            num(s, x, v, &fits, n)
        };
        match c { Cond::AtLeast(n, k) => num(n) >= *k, Cond::AtMost(n, k) => num(n) <= *k, Cond::All(l) => l.iter().all(|c| holds(s, x, me, v, c)), Cond::Not(c) => !holds(s, x, me, v, c), c => s.holds(x, c) }
    }
    let board = s.board();
    for c in s.field() {
        let (d, me, owner) = (s.def(c), s.obj(c), s.cards[c].owner);
        let bonus = s.cards[c].pilot.and_then(|p| s.def(p).as_pilot()).map_or((0, 0), |p| (p.2, p.3));
        let mut v = Values { ap: d.ap, hp: d.hp, words: [0; 7] };
        for round in 0.. {
            let mut given: Vec<(Static, Player)> = s.mods.iter().filter(|m| m.on == me).map(|m| (m.what.clone(), m.by)).collect();
            for &(x, _, a) in &board {
                let (When::Always(what, l), o, by) = (&a.on, s.obj(x), s.cards[x].owner) else { continue };
                let reaches = match what { What::This => x == c, What::All(sel) => s.fits(c, sel, by, Some(o)), _ => false };
                // Only an effect on its own Unit may read values, so these are the values of `c` whenever it matters.
                let ctx = Ctx::new(by, o, o, Source::Ability);
                if !reaches || a.once || !s.needs_met(x, a) || !a.cond.as_ref().is_none_or(|k| holds(s, &ctx, x, &v, k)) { continue }
                // A number is a condition for each of its values: at least one, at least two and so on.
                let count = |n: &Num| (1..).take_while(|&k| holds(s, &ctx, x, &v, &Cond::AtLeast(n.clone(), k))).count() as i32;
                given.extend(l.iter().map(|w| (match w { Static::ApBy(k, n) => Static::Ap(k * count(n)), Static::KwBy(k, n) if count(n) > 0 => Static::Kw(*k, count(n)), w => w.clone() }, by)))
            }
            let mut new = Values { ap: d.ap + bonus.0, hp: d.hp + bonus.1, words: [0; 7] };
            for &(k, n) in &d.keywords { new.words[place(k)] += n.max(1) }
            let safe = given.iter().any(|g| g.0 == Static::ApNotReducedByEnemies);
            for (g, by) in &given { match g { Static::Ap(n) if safe && *n < 0 && s.side(*by) != s.side(owner) => {} Static::Ap(n) => new.ap += n, Static::Hp(n) => new.hp += n, Static::Kw(k, n) => new.words[place(*k)] += (*n).max(1), _ => {} } }
            new.ap = new.ap.max(0);
            for k in [Blocker, FirstStrike, HighManeuver, Suppression] { new.words[place(k)] = new.words[place(k)].min(1) }
            if new == v { break }
            if round > 20 { return Err(format!("the values of a {} of P{} never come to rest", d.number, owner + 1)) }
            v = new;
        }
        let got = Values { ap: t.ap(c), hp: t.hp(c), words: WORDS.map(|k| t.keyword(c, k)) };
        if got != v { return Err(format!("a {} of P{} has {got:?}, by hand it is {v:?}", d.number, owner + 1)) }
        // Linked: the Pilot has a trait or a name that the Unit asks for (3-2-6, OQ-6).
        let link = s.cards[c].pilot.and_then(|p| s.def(p).as_pilot()).is_some_and(|p| d.link.iter().any(|l| match l { Link::Trait(t) => p.1.contains(t), Link::Name(n) => p.0.iter().any(|x| x == n || s.cfg.rules.new(Switch::LinkPartialName) && x.contains(n.as_str())) }));
        if link != t.linked(c) { return Err(format!("a {} of P{} is linked wrongly", d.number, owner + 1)) }
    }
    Ok(())
}
/// What the engine keeps of a position, against the same worked out from nothing. `t`: a copy of `s`, which begins with nothing kept.
pub fn check_kept(s: &State, t: &State) -> Result<(), String> {
    if s.board() != t.board() { return Err("the effects that are kept are not those of the position".into()) }
    for c in t.field() { if (s.ap(c), s.hp(c), s.statics(c)) != (t.ap(c), t.hp(c), t.statics(c)) { return Err(format!("the values that are kept for {} are not those of the position", t.def(c).number)) } }
    if s.legal_actions() != t.legal_actions() { return Err("the actions that are kept are not those of the position".into()) }
    check_values(t)
}
const PLACES: [Zone; 12] = [Zone::Deck, Zone::ResourceDeck, Zone::Resources, Zone::Battle, Zone::Base, Zone::Shields, Zone::Removal, Zone::Hand, Zone::Trash, Zone::Outside, Zone::Limbo, Zone::Gone];
/// How many cards each player has in each place, by the marks on the cards.
pub fn numbers(s: &State) -> Vec<[usize; 12]> {
    let mut out = vec![[0; 12]; s.seats.len()];
    for k in &s.cards { if let Some(i) = PLACES.iter().position(|&z| z == k.zone) { out[k.owner][i] += 1 } }
    out
}
/// These numbers are public, so each may change only by a move that the log has told since (`from`: the length of the log at that time).
/// One exception: of the tokens that came from outside the game some may not have been prepared, and are not missing there.
pub fn check_numbers(was: &[[usize; 12]], s: &State, from: usize) -> Result<(), String> {
    for (p, (was, now)) in was.iter().zip(numbers(s)).enumerate() {
        for ((z, was), now) in PLACES.into_iter().zip(was).zip(now) {
            let (mut came, mut went) = (0, 0);
            for e in &s.log[from..] {
                if let Ev::Move { player, cards, from, to } = e { if *player == p { if *to == z { came += cards.len() } if *from == z { went += cards.len() } } }
            }
            let new = if z == Zone::Outside { went } else { 0 };
            if !(was + came..=was + came + new).contains(&(now + went)) { return Err(format!("P{} has {now} cards in {z:?}, which the log does not explain: {was} before, {came} came, {went} went", p + 1)) }
        }
    }
    Ok(())
}

// ---- secrecy
// These checks know for themselves what a player may see. They do not ask the engine, whose answer is what they test.

/// Whether `viewer` may see the face of a card where it lies now. A viewer without a seat is a spectator.
fn open_to(s: &State, viewer: Player, c: Cid) -> bool {
    let k = &s.cards[c];
    match k.zone {
        Zone::Battle | Zone::Base | Zone::Resources | Zone::Trash | Zone::Removal | Zone::Limbo | Zone::Gone => true,
        Zone::Hand => s.sides[s.side(k.owner)].contains(&viewer),
        // The player who is carrying out an instruction to look at these cards.
        Zone::Deck => viewer < s.seats.len() && k.known >> viewer & 1 == 1,
        Zone::ResourceDeck | Zone::Shields => false,
        Zone::Outside => k.owner == viewer,
    }
}
/// The same game with everything changed that `viewer` may not know: which cards lie in decks, hands, Shields and resource decks,
/// the tokens of others, which card stands behind the back of an offered card, and the hidden parts of the log.
/// `keep`: cards to leave as they are. The generator is changed only if `dice` is set.
pub fn hide_from(s: &State, viewer: Player, keep: &[bool], dice: bool, rng: &mut Rng) -> State {
    let mut t = s.clone();
    // The cards that can take the place of one: of its sort, that is a card of a deck, a Resource, or a token of the same type.
    let sort = |d: &CardDef| (d.token, d.kind == Kind::Resource, d.token.then_some(d.kind));
    let mut sorts: Vec<(_, Vec<usize>)> = vec![];
    for (i, d) in s.defs.iter().enumerate().filter(|(_, d)| !d.changed) { match sorts.iter_mut().find(|x| x.0 == sort(d)) { Some(x) => x.1.push(i), None => sorts.push((sort(d), vec![i])) } }
    let foreign = |rng: &mut Rng, like: usize| { let fit = &sorts.iter().find(|x| x.0 == sort(&s.defs[like])).unwrap().1; fit[rng.below(fit.len())] };
    for p in 0..s.seats.len() {
        let mine = s.sides[s.side(p)].contains(&viewer);
        // The names a viewer has seen go into a hand must stay in it.
        let mut told = s.seats[p].told.get(viewer).cloned().unwrap_or_default();
        let known: Vec<Cid> = s.seats[p].hand.iter().copied().filter(|&c| told.iter().position(|&d| d == s.cards[c].def).map(|i| told.swap_remove(i)).is_some()).collect();
        // Three piles are mixed, each by itself.
        let mut piles: [Vec<Cid>; 3] = Default::default();
        for (c, k) in s.cards.iter().enumerate().filter(|(_, k)| k.owner == p) {
            let i = match k.zone { Zone::Deck | Zone::Hand | Zone::Shields => 0, Zone::ResourceDeck => 1, Zone::Outside => 2, _ => continue };
            if !open_to(s, viewer, c) && !known.contains(&c) && !keep.get(c).is_some_and(|k| *k) { piles[i].push(c) }
        }
        for hidden in piles {
            let mut defs = s.defs_of(&hidden);
            rng.shuffle(&mut defs);
            // The list of an enemy's deck is no public knowledge, so it may hold any card.
            if !mine { for d in &mut defs { if rng.below(3) == 0 { *d = foreign(rng, *d) } } }
            for (&c, d) in hidden.iter().zip(defs) { t.cards[c].def = d }
        }
    }
    if let Some(a) = &mut t.core.ask { if dice { rng.shuffle(&mut a.hidden) } }
    for e in &mut t.log {
        match e {
            Ev::Move { cards, .. } => for c in cards { if c.1 != ALL && !(viewer < s.seats.len() && c.1 >> viewer & 1 == 1) { c.0 = foreign(rng, c.0) } },
            Ev::Look { player, cards } if *player != viewer => for c in cards { *c = foreign(rng, *c) },
            _ => {}
        }
    }
    if dice { t.rng = Rng::new(rng.next()) }
    t
}
/// What everybody at the table can see without any engine: where how many cards lie, the open ones, and who has to decide what.
/// Besides that everybody hears which effect asks, and which effects have been carried out since line `from` of the log.
type Facts = (Vec<usize>, Vec<(usize, bool, i32)>, Option<(Player, Why, Option<Place>)>, (u32, Step, bool), Vec<Ev>);
fn facts(s: &State, viewer: Player, from: usize) -> Facts {
    let counts = s.seats.iter().flat_map(|t| [t.deck.len(), t.hand.len(), t.resource_deck.len(), t.battle.len(), t.resources.len(), t.trash.len(), t.removal.len()]).chain(s.areas.iter().flat_map(|a| [a.base.len(), a.shields.len()])).collect();
    // No object numbers here: that they are the same is for `compare` to say.
    let mut open: Vec<_> = (0..s.cards.len()).filter(|&c| s.cards[c].zone != Zone::Outside && open_to(s, viewer, c)).map(|c| (s.cards[c].def, s.cards[c].rested, s.cards[c].damage)).collect();
    open.sort();
    let heard = s.log[from.min(s.log.len())..].iter().filter(|e| matches!(e, Ev::Use { .. } | Ev::Trigger { .. })).cloned().collect();
    (counts, open, s.ask.as_ref().map(|a| (a.player, a.why, s.asking())), (s.turn, s.step, s.outcome.is_some()), heard)
}
/// Whether carrying out the card shows everybody something about cards they cannot see: that a hand or the top of a deck holds
/// one that fits, or which one chance has picked. Only then may two worlds part.
fn tells(d: &CardDef) -> bool {
    let mut yes = d.abilities.iter().any(|a| matches!(a.on, When::PlayAsFor(..)) || a.cost.iter().any(|c| matches!(c, Cost::Discard(f) if !f.is_empty())));
    d.walk(&mut |o| yes |= match o { Op::Choose(_, sel, ..) | Op::EachChoose(_, _, sel, _) => sel.1 == At::Hand && !sel.2.is_empty(), Op::DiscardOf(..) | Op::DiscardRandom(..) | Op::LookTake(..) => true, Op::Look(_, t, _) => *t != Take::Nothing, _ => false });
    yes
}
/// The cards at work: those the action names, those just being played, those whose effects are being carried out and those whose effects wait.
fn at_work(s: &State, a: &Action) -> Vec<usize> {
    let mut objs = match a.act { Act::Play(o) | Act::Activate(o, _) | Act::Attack(o, _) => vec![o], Act::Pair(o, u) | Act::PlayFor(o, u) => vec![o, u], _ => vec![] };
    objs.extend(s.ctxs.iter().flat_map(|x| [x.this, x.card]));
    objs.extend(s.waiting.iter().flat_map(|w| [w.this, w.card]));
    let cards = objs.iter().filter_map(|o| s.objs.get(o.0 as usize).copied()).chain(s.limbo.iter().copied());
    cards.flat_map(|c| [Some(c), s.cards[c].pilot]).flatten().map(|c| s.cards[c].def).collect()
}
fn compare(a: &State, b: &State, viewer: Player, from: usize) -> Result<(), String> {
    let what = if a.observation(viewer) != b.observation(viewer) { "view" } else if a.legal_actions_for(viewer) != b.legal_actions_for(viewer) { "actions" } else if !a.same_log(b, viewer, from) { "log" } else { return Ok(()) };
    // The first line that differs, so that nobody has to look for it.
    let text = |s: &State| -> Vec<String> {
        match what {
            "log" => s.log_from(viewer, from),
            "view" => format!("{:#?}", s.observation(viewer)).lines().map(|l| l.trim().to_string()).collect(),
            _ => s.legal_actions_for(viewer).iter().map(|a| format!("{a:?}")).collect(),
        }
    };
    let (x, y) = (text(a), text(b));
    let lines = x.iter().zip(&y).position(|(x, y)| x != y).map_or(" (one is longer)".into(), |i| {
        // In a view the line alone says little: the line it belongs to stands before it.
        let near = if what == "view" { format!(" (after \"{}\")", x[i.saturating_sub(3)..i].join(" ")) } else { String::new() };
        format!(": {} / {}{near}", x[i], y[i])
    });
    Err(format!("P{} can tell two states apart by the {what}{lines}", viewer + 1))
}
/// Which cards a viewer comes to see while these actions are carried out, and the state after them. All others may be different ones
/// in another world without that viewer noticing.
pub fn foresee(s: &State, v: Player, next: &[Action]) -> Result<(Vec<bool>, State), String> {
    let mut a = s.clone();
    let mut seen: Vec<bool> = vec![false; a.cards.len()];
    for x in next {
        let mark = |a: &State, seen: &mut Vec<bool>| { seen.resize(a.cards.len(), true); for (c, k) in seen.iter_mut().enumerate() { *k |= open_to(a, v, c) } };
        mark(&a, &mut seen);
        // A card that is played or used is shown, even if it goes on into the deck at once.
        if let Act::Play(o) | Act::Pair(o, _) | Act::PlayFor(o, _) | Act::Activate(o, _) = x.act { seen[a.objs[o.0 as usize]] = true }
        // A card discarded so that another one costs less.
        if let Act::PlayFor(_, u) = x.act { seen[a.objs[u.0 as usize]] = true }
        // What is taken after looking is shown to all, all of it together when it leaves its place, and not when the player picks it: until then another
        // card may be there in the other world. `Take::Just` asks twice and keeps what the first answer took.
        let mut taking: Vec<Obj> = vec![];
        if let Some(ask) = a.ask.as_ref().filter(|k| k.why == Why::Look) {
            let taken = a.ctxs.iter().flat_map(|c| &c.slots).filter(|s| s.0 == "taken").flat_map(|s| s.1.clone());
            let pick = if let Act::Pick(o) = x.act { Some(o) } else { None };
            taking.extend(ask.picked.iter().copied().chain(pick).filter_map(|o| if let Opt::Card(o) = o { Some(o) } else { None }).chain(taken));
        }
        let shown: Vec<Obj> = a.ask.iter().flat_map(|k| k.picked.iter().copied()).chain(if let Act::Pick(o) = x.act { Some(o) } else { None }).filter_map(|o| if let Opt::Card(o) = o { Some(o) } else { None }).collect();
        let hands: Vec<Cid> = a.seats.iter().flat_map(|t| t.hand.clone()).collect();
        let n = a.log.len();
        a.apply(*x).map_err(|e| e.to_string())?;
        mark(&a, &mut seen);
        for o in taking { if a.get(o).is_none() { seen[a.objs[o.0 as usize]] = true } }
        // A card shown from the hand before it goes on (`Op::Reveal`).
        if !matches!(x.act, Act::Play(_) | Act::Pair(..) | Act::PlayFor(..) | Act::Activate(..)) && a.log[n..].iter().any(|e| matches!(e, Ev::Reveal { .. })) { for o in shown { seen[a.objs[o.0 as usize]] = true } }
        if a.log[n..].iter().any(|e| matches!(e, Ev::Look { player, .. } if *player == v)) { for c in hands.into_iter().chain(a.seats.iter().flat_map(|t| t.hand.clone())) { seen[c] = true } }
    }
    // Whether a token that is deployed was a prepared one shows in how many are left.
    if a.log[s.log.len()..].iter().any(|e| matches!(e, Ev::Move { from: Zone::Outside, .. })) { for (c, k) in s.cards.iter().enumerate() { seen[c] |= k.zone == Zone::Outside } }
    Ok((seen, a))
}
/// The same action as the other world knows it. Chance may have taken another copy of a card out of a hand there: a random discard hits
/// one FIX-U22 here and the other one there. Whoever does not see that hand cannot tell the copies apart (`compare` has just said so),
/// and the owner can do the same in both worlds, so the copy that stayed there stands for the one that stayed here. Nothing else is
/// translated: only a card missing from that hand, and only into one missing from this hand that has the same name in that world.
fn counterpart(a: &State, b: &State, x: Action) -> Action {
    let twin = |o: Obj| {
        let Some(&c) = a.objs.get(o.0 as usize) else { return o };
        let only = |s: &State, t: &State| {
            let hand = |s: &State| s.seats[a.cards[c].owner].hand.iter().map(|&c| s.obj(c)).collect::<Vec<_>>();
            let mut l = hand(s);
            l.retain(|&q| !hand(t).contains(&q) && b.objs.get(q.0 as usize).map(|&d| b.cards[d].def) == b.objs.get(o.0 as usize).map(|&d| b.cards[d].def));
            l
        };
        // Several copies are matched one to one.
        only(a, b).iter().position(|&q| q == o).and_then(|i| only(b, a).get(i).copied()).unwrap_or(o)
    };
    let act = match x.act {
        Act::Play(o) => Act::Play(twin(o)),
        Act::Pair(o, u) => Act::Pair(twin(o), u),
        Act::PlayFor(o, u) => Act::PlayFor(twin(o), twin(u)),
        Act::Activate(o, i) => Act::Activate(twin(o), i),
        Act::Pick(Opt::Card(o)) => Act::Pick(Opt::Card(twin(o))),
        other => other,
    };
    Action { act, ..x }
}
/// The places where a card can change something, by its instructions and prices. What it triggers has a line in the log and is asked by itself.
fn reach(d: &CardDef) -> Vec<Zone> {
    use Zone::*;
    // Destroyed or gone from the field: a token goes out of the game.
    const FIELD: [Zone; 5] = [Battle, Base, Shields, Trash, Outside];
    // A Command at work, and where it goes.
    let mut out = vec![Limbo, Trash];
    for c in d.abilities.iter().flat_map(|a| &a.cost) {
        out.extend_from_slice(match c {
            Cost::Resources(_) => &[Resources, Outside], Cost::RestThis | Cost::Rest(..) => &[Battle, Base], Cost::DiscardThis | Cost::Discard(_) => &[Hand, Trash],
            Cost::DestroyThis | Cost::Destroy(..) | Cost::DestroyUnlike(..) => &FIELD, Cost::Exile(..) => &[Trash, Removal], Cost::BottomThis => &[Battle, Deck, Outside],
        });
    }
    d.walk(&mut |o| out.extend_from_slice(match o {
        Op::Draw(_) | Op::LookTake(..) => &[Deck, Hand],
        Op::Discard(_) | Op::DiscardOf(..) | Op::DiscardRandom(..) => &[Hand, Trash],
        Op::Shuffle => &[Deck], Op::Mill(..) => &[Deck, Trash], Op::ShieldsToHand(_) => &[Shields, Hand],
        Op::Look(_, Take::Deploy(..) | Take::Pair(_), _) => &[Deck, Hand, Trash, Battle, Base, Outside],
        Op::Look(..) => &[Deck, Hand, Trash],
        // These choose, show or order something.
        Op::Peek(_) | Op::Choose(..) | Op::EachChoose(..) | Op::ChooseEach(..) | Op::ChooseFrom(..) | Op::ChooseUpTo(..) | Op::ChooseJust(..) | Op::ChooseNumber(_) | Op::ChoosePlayer(..) | Op::Reveal(_)
        | Op::Modes(_) | Op::May(_) | Op::Times(..) | Op::If(..) | Op::IfElse(..) | Op::AnyMay(..) | Op::Each(..) | Op::Owners(..) => &[],
        Op::Damage(..) | Op::Destroy(_) | Op::DestroyShields(..) | Op::DamageArea(..) | Op::DestroyArea(..) | Op::Battle(..) | Op::DamagePlayer(..) => &FIELD,
        // What a card gets can cost it its last HP.
        Op::Recover(..) | Op::Rest(_) | Op::Ready(_) => &[Battle, Base, Resources],
        Op::Give(..) | Op::PassDamage(..) | Op::GuardArea(..) | Op::ReduceArea(..) | Op::CopyKeywords(..) | Op::Retarget(_) | Op::ForTurn(_) => &FIELD,
        Op::Pay(_) => &[Resources, Outside],
        Op::PlaceExResources(_) | Op::PlaceExRested(_) | Op::PlaceResources(_) | Op::PlaceRested(_) => &[Resources, ResourceDeck, Outside],
        // Cards that can come from several places, and what has to make room for them.
        Op::Exile(_) | Op::ToHand(_) | Op::ToDeckBottom(_) | Op::ToDeckTop(_) | Op::ShuffleIn(_) | Op::Deploy(_) | Op::DeployRested(_) | Op::DeployPaying(_) | Op::DeployTokens(..) | Op::DeployTokenList(..) | Op::DeployCopy(..)
        | Op::DeployAsUnit(..) | Op::DeployExBase | Op::Pair(..) => &[Battle, Base, Shields, Trash, Hand, Deck, Removal, Resources, Outside],
        // Those of the card itself stand in this list anyway, another card may say anything.
        Op::ActivateMain(What::Card | What::This) | Op::ActivateAction(What::Card | What::This) => &[],
        Op::ActivateMain(_) | Op::ActivateAction(_) => &PLACES,
    }));
    out
}
/// Two worlds that have parted because of a card that tells something still agree wherever none of the cards at work (`work`, and those whose effects the
/// log names from line `from` on) can have changed anything. If the turn went on further in one of them than in the other, nothing can be said.
fn untouched(a: &State, b: &State, v: Player, from: usize, work: &[&CardDef]) -> Result<(), String> {
    let course = |s: &State| s.log[from..].iter().filter(|e| matches!(e, Ev::Step { .. } | Ev::Defeat { .. } | Ev::End { .. })).cloned().collect::<Vec<_>>();
    if course(a) != course(b) || a.turn != b.turn { return Ok(()) }
    let mut all: Vec<&CardDef> = work.to_vec();
    let mut open: Vec<Zone> = vec![];
    for (e, defs) in a.log[from..].iter().map(|e| (e, &a.defs)).chain(b.log[from..].iter().map(|e| (e, &b.defs))) {
        match e {
            Ev::Use { card, .. } | Ev::Reveal { card, .. } => all.push(&defs[*card]),
            Ev::Trigger { card, place, .. } => { all.extend([&defs[*card], &defs[place.card]]); if matches!(place.what, Stands::Keyword(_)) { open.extend([Zone::Battle, Zone::Base, Zone::Shields, Zone::Trash, Zone::Outside]) } }
            // A Unit can lose its last HP because a card has left a hand or the trash.
            Ev::Destroy { .. } => open.extend([Zone::Battle, Zone::Base, Zone::Shields, Zone::Trash, Zone::Outside]),
            _ => {}
        }
    }
    for d in all { open.extend(reach(d)) }
    for z in PLACES.into_iter().filter(|z| !open.contains(z) && !matches!(z, Zone::Outside | Zone::Gone)) {
        for p in 0..a.seats.len() {
            let there = |s: &State| {
                let l: Vec<Cid> = (0..s.cards.len()).filter(|&c| s.cards[c].owner == p && s.cards[c].zone == z).collect();
                let mut faces: Vec<_> = l.iter().filter(|&&c| open_to(s, v, c)).map(|&c| (s.cards[c].def, s.cards[c].rested, s.cards[c].damage)).collect();
                faces.sort();
                (l.len(), faces)
            };
            let (x, y) = (there(a), there(b));
            if x != y { return Err(format!("{z:?} of P{}, {x:?} and {y:?}", p + 1)) }
        }
    }
    Ok(())
}
/// Whether among these instructions somebody chooses cards that fit out of a place that not everybody can see. Its player alone knows whether there is one.
fn hidden(l: &[Op]) -> bool {
    l.iter().any(|o| match o {
        Op::Choose(_, sel, ..) | Op::EachChoose(_, _, sel, _) | Op::ChooseEach(_, _, sel, _) | Op::ChooseUpTo(_, sel, _) | Op::ChooseJust(_, sel, _) => sel.1 == At::Hand && !sel.2.is_empty(),
        Op::DiscardOf(_, l) => !l.is_empty(), Op::LookTake(..) => true, Op::Look(_, t, _) => *t != Take::Nothing,
        o => o.inner().into_iter().any(hidden),
    })
}
fn in_text(x: &Ability) -> bool { x.text.iter().any(|t| hidden(t.ops())) }
/// Whether this action answers the question in which such a choice is made, or whether it is wanted. "No" is an answer that everybody can give, whatever they hold.
fn answers(s: &State, act: Act) -> bool {
    let (Act::Pick(_) | Act::Done, Some(top)) = (act, s.stack.last()) else { return false };
    if act == Act::Pick(Opt::No) { return false }
    match top {
        Task::Op { op: Op::Modes(l), .. } => if let Act::Pick(Opt::Mode(i)) = act { l.get(i).is_none_or(|l| hidden(l)) } else { false },
        Task::Op { op, .. } => hidden(std::slice::from_ref(op)),
        Task::AnyMay { ops, .. } => hidden(ops),
        Task::EachChoose { sel, .. } => sel.1 == At::Hand && !sel.2.is_empty(),
        Task::DiscardFor { fits, .. } => !fits.is_empty(),
        Task::Resolve(w) | Task::Develop(w) => match &w.what { Fired::Ability(_, x) => in_text(x), _ => false },
        _ => false,
    }
}
/// Whether an action takes a card that fits from a hand as its price. Whoever does it says that they have one.
fn pays(s: &State, act: Act) -> bool {
    match act {
        Act::PlayFor(o, _) => s.get(o).is_some_and(|c| s.def(c).abilities.iter().any(|x| matches!(x.on, When::PlayAsFor(..)))),
        Act::Activate(o, i) => s.get(o).and_then(|c| s.usable(c).get(i).cloned()).is_some_and(|(_, x)| x.cost.iter().any(|c| matches!(c, Cost::Discard(l) if !l.is_empty()))),
        _ => false,
    }
}
/// Whether an action brings a text to work that chooses among cards nobody else sees. Its player may be the only one who learns that it is not offered, for want of such a card.
fn wants(s: &State, act: Act) -> bool {
    match act {
        Act::Play(o) | Act::PlayFor(o, _) => s.get(o).is_some_and(|c| s.def(c).abilities.iter().any(|x| matches!(x.on, When::Main | When::Action | When::MainAction) && in_text(x))),
        Act::Activate(o, i) => s.get(o).and_then(|c| s.usable(c).get(i).cloned()).is_some_and(|(_, x)| in_text(&x)),
        _ => false,
    }
}
/// What became of two worlds: how many steps they went together, the card that told them apart if they parted, and both at the end.
pub struct Together { pub steps: usize, pub parted: Option<String>, pub ends: (State, State) }
/// Plays two worlds on with the same actions, which differ only in what `v` may not know. A card that `tells` something is no excuse by itself. They may part when its player has given
/// the answer that tells it, or does what nobody can do without such a card, or when chance has picked a card out of a hand. A question that is there in one world alone,
/// before anybody has answered, is a leak.
pub fn together(mut a: State, mut b: State, v: Player, next: &[Action]) -> Result<Together, String> {
    // Each world has its own card texts, and they need not be the same.
    let texts = (a.defs.clone(), b.defs.clone());
    for (steps, x) in next.iter().enumerate() {
        let n = a.log.len();
        // Two worlds that this viewer could tell apart before the action do not part over it. In a game there are none such: they have just been compared.
        let alike = steps > 0 || facts(&a, v, n) == facts(&b, v, n);
        let mut work: Vec<&CardDef> = at_work(&a, x).into_iter().map(|d| &texts.0[d]).collect();
        let y = counterpart(&a, &b, *x);
        let (says, wants) = (answers(&a, x.act) || pays(&a, x.act), wants(&a, x.act));
        a.apply(*x).map_err(|e| e.to_string())?;
        let same = b.apply(y);
        if same.is_err() || facts(&a, v, n) != facts(&b, v, n) {
            work.extend(at_work(&a, x).into_iter().map(|d| &texts.0[d]).chain(at_work(&b, &y).into_iter().map(|d| &texts.1[d])));
            let mut telling: Vec<String> = work.iter().filter(|d| tells(d)).map(|d| d.number.clone()).collect();
            // The lines of the log, and the question after them.
            let end = |s: &State| {
                let by = s.asking().map_or(String::new(), |p| format!(" for {}", s.defs[p.card].number));
                s.log_from(v, n.min(s.log.len())).into_iter().chain(s.ask.as_ref().map(|k| format!("P{} is asked{by}: {:?}", k.player + 1, k.why))).collect::<Vec<_>>().join("; ")
            };
            let reason = |why: &str| Err(format!("P{} sees two worlds part after {x:?} {why}: {} / {}", v + 1, end(&a), end(&b)));
            if telling.is_empty() { return reason("for no reason") }
            // Where the other world could not follow, it stands as it stood when the two were last compared.
            if same.is_ok() { if let Err(e) = untouched(&a, &b, v, n, &work) { return reason(&format!("over something no card at work can reach: {e}")) } }
            let chance = work.iter().any(|d| { let mut yes = false; d.walk(&mut |o| yes |= matches!(o, Op::DiscardRandom(..))); yes }) && a.log[n..].iter().any(|e| matches!(e, Ev::Move { from: Zone::Hand, to: Zone::Trash, .. }));
            if alike && !(says || chance || same.is_err() && wants) { return reason("for no reason: before anybody has answered") }
            telling.sort();
            return Ok(Together { steps, parted: Some(telling.remove(0)), ends: (a, b) });
        }
        compare(&a, &b, v, n)?;
    }
    Ok(Together { steps: next.len(), parted: None, ends: (a, b) })
}
/// How often two worlds were compared, how many steps they went together, and where they parted for a reason everybody can see.
#[derive(Clone, Debug, Default)]
pub struct Secrecy { pub states: usize, pub steps: usize, pub swapped: usize, pub parted: std::collections::BTreeMap<String, usize> }
/// Where a test looks at a random game, or spoils it to see that the judge is asked there. In any other game nobody does.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Moment {
    /// The game before its first action, each time it is played: at random, once more from its replay, and once more for the secrecy.
    Begin,
    /// The copy that is made of the game before an action, with nothing kept and without the log, and the game after an action.
    Copy, After,
    /// The world that is compared with the game for this viewer, and the one that is played on beside it.
    Other(Player), Beside(Player),
}
/// Gets the moment, the number of actions so far, and what is there.
pub type Look<'a> = &'a mut dyn FnMut(Moment, usize, &mut State);

/// Plays a recorded game again. Now and then it is split into two worlds that differ only in what one player may not know. Both go on
/// with the same actions, and as long as the table looks the same that player must see, be offered and read the same.
pub fn check_secrecy(db: &CardDb, r: &Replay, rng: &mut Rng) -> Result<Secrecy, String> { watch_secrecy(db, r, rng, &mut |_, _, _| ()) }
pub fn watch_secrecy(db: &CardDb, r: &Replay, rng: &mut Rng, look: Look) -> Result<Secrecy, String> {
    const SPAN: usize = 12;
    let mut s = new_game(db, r.config.clone(), &r.decks, r.seed).map_err(|e| e.join("; "))?;
    look(Moment::Begin, 0, &mut s);
    let mut out = Secrecy::default();
    for i in 0..=r.actions.len() {
        if i % 7 == 0 {
            for v in 0..=s.seats.len() {
                let mut b = hide_from(&s, v, &[], true, rng);
                look(Moment::Other(v), i, &mut b);
                compare(&s, &b, v, if i % 70 == 0 { 0 } else { s.log.len().saturating_sub(40) })?;
                out.states += 1
            }
        }
        if i % SPAN == 0 {
            let v = rng.below(s.seats.len() + 1);
            let next = &r.actions[i..r.actions.len().min(i + SPAN)];
            // First look ahead: which cards will the viewer come to see?
            let (seen, end) = foresee(&s, v, next)?;
            // The other world. If no dice fell in this stretch, the generator is changed as well.
            let dice = end.rng == s.rng;
            let mut b = hide_from(&s, v, &seen, false, rng);
            if dice { b.rng = Rng::new(rng.next()) }
            look(Moment::Beside(v), i, &mut b);
            out.swapped += (0..s.cards.len()).filter(|&c| s.cards[c].def != b.cards[c].def).count();
            let t = together(s.clone(), b, v, next)?;
            out.steps += t.steps;
            if let Some(card) = t.parted { *out.parted.entry(card).or_default() += 1 }
        }
        if let Some(x) = r.actions.get(i) { s.apply(*x).map_err(|e| e.to_string())? }
    }
    Ok(out)
}

pub struct Report { pub replay: Replay, pub last: State, pub turns: u32, pub secrecy: Secrecy }
/// Plays one game with random actions, checking the invariants and secrecy at every step, then replays it.
/// Whatever goes wrong, a panic included, is an error with the replay up to the action that did it.
pub fn random_game(db: &CardDb, config: Config, decks: Vec<Deck>, seed: u64, limit: usize) -> Result<Report, String> { watch_game(db, config, decks, seed, limit, &mut |_, _, _| ()) }
pub fn watch_game(db: &CardDb, config: Config, decks: Vec<Deck>, seed: u64, limit: usize, look: Look) -> Result<Report, String> {
    let mut rng = Rng::new(seed ^ 0x5eed);
    let mut s = new_game(db, config.clone(), &decks, seed).map_err(|e| e.join("; "))?;
    let mut r = Replay { config, decks, seed, actions: vec![], texts: s.texts(), hashes: vec![s.hash()] };
    // Neither the state nor the replay is used again after a panic, except to print the replay.
    let done = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| play_on(db, &mut s, &mut r, &mut rng, limit, look)));
    let done = done.unwrap_or_else(|p| Err(format!("panic: {}", p.downcast_ref::<String>().map(String::as_str).or(p.downcast_ref::<&str>().copied()).unwrap_or("?"))));
    let secrecy = done.map_err(|e| format!("{e}\nreplay: {}", r.write()))?;
    let turns = s.turn;
    Ok(Report { replay: r, last: s, turns, secrecy })
}
fn play_on(db: &CardDb, s: &mut State, r: &mut Replay, rng: &mut Rng, limit: usize, look: Look) -> Result<Secrecy, String> {
    look(Moment::Begin, 0, s);
    let mut course = Course::default();
    // In every fourth game players give up all the time, so that those who are left often have to go on in the middle of something.
    let loyal = if r.seed % 4 == 3 { 120 } else { 4000 };
    while s.outcome.is_none() {
        check_invariants(s)?;
        if r.actions.len() >= limit { return Err("the game does not end".into()) }
        let all = s.legal_actions();
        let mut acts: Vec<&Action> = all.iter().filter(|a| a.act != Act::Concede).collect();
        // Passing at once in most steps would make dull games; conceding now and then keeps that path in use.
        if acts.len() > 1 && rng.below(4) > 0 { acts.retain(|a| !matches!(a.act, Act::EndMain | Act::Pass)) }
        // The last actions of the list are those of giving up, one for each player who is there.
        let a = if rng.below(loyal) == 0 { all[all.len() - 1 - rng.below(all.iter().filter(|a| a.act == Act::Concede).count())] } else { *acts[rng.below(acts.len())] };
        let (begun, was, told) = (s.started, numbers(s), s.log.len());
        // The log is long and only grows, so the copy goes without it.
        let log = std::mem::take(&mut s.log);
        let mut before = s.clone();
        s.log = log;
        look(Moment::Copy, r.actions.len(), &mut before);
        // Now and then: the copy knows nothing that was kept.
        if r.actions.len() % 16 == 0 { check_kept(s, &before)? }
        r.actions.push(a);
        s.apply(a).map_err(|e| e.to_string())?;
        r.hashes.push(s.hash());
        look(Moment::After, r.actions.len(), s);
        course.check(&before, s, &a, &s.log[told..])?;
        // The first tokens are laid down when the game starts.
        if begun { check_numbers(&was, s, told)? }
    }
    check_invariants(s)?;
    if r.play(db, look)?.log != s.log { return Err("the replay's event log differs".into()) }
    watch_secrecy(db, r, rng, look)
}
