//! `gundam fires`: one position for every effect of every real card in which it does something (docs/VALIDATION.md, check 7). No rule reads this file.
//!
//! **The list.** `sites` takes a card definition apart: every ability, keyword, further name and Pilot side of a Command, every choice of a "choose one", both halves
//! of an either-or, every ability a card gives to others, and inside of these every single instruction and every constant or timed value. For something
//! that may be declined there is a row for the answer as well.
//!
//! **Fired** means that two games part. Both begin in the same position and the players do the same in both, but in the second one this piece, and nothing else, is taken
//! out of the card: an instruction becomes one that does nothing, once so that "If you do" goes on after it and once so that it does not, and has to part from
//! both; a value becomes a cost changed by 0; a keyword, a name or a Pilot side is gone. The price is still paid, the target still chosen, the Command still goes to the
//! trash, so none of that counts. An instruction has fired when at a moment without an effect at work the cards lie differently, or have other damage, AP or HP. For what only
//! lasts (constant and timed values, keywords) a different offer or a refusal counts too, but never the mere fact that the keyword is written there. For an answer
//! the second game has the same card and says no.
//!
//! **Positions.** First those of the cases in cards/spec/, then positions made from the words of the entry (`Wish`), then those of `BY_HAND`. From each one the players
//! play at random, with a liking for the card in question. What was found is written down as a start and the numbers of the moves, so it can be repeated without a search.
#[path = "../tests/cards_common/mod.rs"]
mod table;
use gundam::course::Course;
use gundam::replay::{check_invariants, check_numbers, foresee, hide_from, numbers, together};
use std::collections::{BTreeMap, BTreeSet};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::sync::{Arc, Mutex, OnceLock};
pub use table::*;

/// Positions found by thought, for what the search does not reach: card, effect, start.
const BY_HAND: &[(&str, &str, &str)] = &[
    // It wants two enemy players.
    ("EB01-058", "0.0", "P2 royale main | b1 EB01-058 | b2 U22"),
    // The payment has to come in the turn of an enemy: P1 uses GD06-069 in an action step of P2. With two players the turn of P1 follows and sets everything
    // active anyway, so there it changes nothing that lasts; with three the Unit can block in the turn of P3.
    ("GD04-069", "1.0.0.1", "P2 royale main | b1 GD04-069/GD04-097 r, GD06-069 d1 | b2 U11 | b3 U22"),
    // No real card deploys this Unit in the turn of an enemy, so an invented Command does it in an action step of P2.
    ("GD06-051", "1.0.0.0.1.0.1", "P2 royale main | h1 GD06-051, CADEP | r1 RES, 5*RES r | b1 GD06-063 | b2 U55 | b3 U55"),
];

// ---------- the list

/// What an answer is given to, for the games in which one player says yes and the other no.
#[derive(Clone, Debug, PartialEq)]
pub enum Answer { Op(Op), Any(Vec<Op>), Instead(usize), Develop(Ability) }
#[derive(Clone, Debug)]
pub struct Site {
    /// The place on the card: the ability, then the part, the instruction and so on, each counted from 0. `m1` is the second mode, `a` and `b` the halves of an either-or,
    /// `k0` a keyword, `n1` a further name, `p` the Pilot side, `?` behind it the answer.
    pub path: String,
    pub kind: &'static str,
    /// Its first word in the effect language.
    pub word: String,
    /// It has parts of its own and fires with any of them.
    pub group: bool,
    /// It only lasts, so an offer or a refusal counts.
    pub lasts: bool,
    pub answer: Option<Answer>,
    /// The ability it stands in.
    pub ability: Option<usize>,
}
fn word(x: &dyn std::fmt::Debug) -> String {
    let t = format!("{x:?}");
    let first = |t: &str| t.chars().take_while(|c| c.is_alphanumeric()).collect::<String>();
    // `On(Deployed, This)` and `Kw(Blocker, 0)` say more with their second word.
    if let Some(r) = t.strip_prefix("On(").or(t.strip_prefix("Kw(")) { format!("{} {}", first(&t), first(r)) } else { first(&t) }
}
/// Does nothing and counts as done; does nothing and counts as not done.
fn nothing(fails: bool) -> Op { if fails { Op::Times(Num::N(0), vec![]) } else { Op::Each(Who::You, vec![]) } }
/// An ability in the same place that does nothing.
fn inert() -> Ability { Ability { on: When::Always(What::This, vec![]), once: false, needs: vec![], from: None, below: false, cost: vec![], development: 0, cond: None, text: vec![] } }

/// Goes through a definition in a fixed order; takes out the piece with the number `out`.
#[derive(Default)]
struct Walk { out: Option<(usize, bool)>, list: Vec<Site>, ability: Option<usize> }
impl Walk {
    fn site(&mut self, path: &str, kind: &'static str, word: String, group: bool, lasts: bool, answer: Option<Answer>) -> Option<bool> {
        let n = self.list.len();
        self.list.push(Site { path: path.into(), kind, word, group, lasts, answer, ability: self.ability });
        self.out.filter(|x| x.0 == n).map(|x| x.1)
    }
    fn card(&mut self, d: &mut CardDef) {
        let gone = (0..d.keywords.len()).filter(|&i| self.site(&format!("k{i}"), "keyword", word(&d.keywords[i].0), false, true, None).is_some()).last();
        if let Some(i) = gone { d.keywords.remove(i); }
        let gone = (1..d.names.len()).filter(|&i| self.site(&format!("n{i}"), "name", "also named".into(), false, true, None).is_some()).last();
        if let Some(i) = gone { d.names.remove(i); }
        if d.kind == Kind::Command && d.pilot.is_some() && self.site("p", "side", "Pilot".into(), false, true, None).is_some() { d.pilot = None }
        for (i, a) in d.abilities.iter_mut().enumerate() { self.ability = Some(i); self.effect(a, &i.to_string(), "ability") }
    }
    fn effect(&mut self, a: &mut Ability, path: &str, kind: &'static str) {
        // These are effects beside their text: that something else happens, or another way to play the card.
        let own = matches!(a.on, When::Instead(..) | When::PlayBy(_) | When::PlayAsFor(..));
        if self.site(path, kind, word(&a.on), !own, own, None).is_some() { *a = inert(); return }
        if a.development > 0 { self.site(&format!("{path}?"), "answer", "development".into(), false, false, Some(Answer::Develop(a.clone()))); }
        if let (When::Instead(_, _, true), Some(i)) = (&a.on, self.ability) { self.site(&format!("{path}?"), "answer", "Instead".into(), false, false, Some(Answer::Instead(i))); }
        if let When::Always(_, l) = &mut a.on { self.values(l, path, "constant") }
        for (j, p) in a.text.iter_mut().enumerate() { let (Part::Do(l) | Part::Then(l) | Part::IfYouDo(l) | Part::IfNot(l)) = p; self.ops(l, &format!("{path}.{j}")) }
    }
    fn values(&mut self, l: &mut [Static], path: &str, kind: &'static str) {
        for (i, s) in l.iter_mut().enumerate() {
            let p = format!("{path}.{i}");
            if let Static::Has(a) = s { self.effect(a, &p, "given"); continue }
            // A change of its cost by 0. Unlike AP+0 it stands behind all values, so a condition that reads one still comes to an end.
            if self.site(&p, kind, word(s), false, true, None).is_some() { *s = Static::Cost(0) }
        }
    }
    /// One choice of several, one half of two. If it only chooses cards for what comes after it, it has no parts that could fire for it and is taken out as a whole.
    fn branch(&mut self, l: &mut Vec<Op>, path: String, kind: &'static str, name: &str) {
        let n = self.list.len();
        let out = self.site(&path, kind, name.into(), true, false, None);
        self.ops(l, &path);
        self.list[n].group = self.list[n + 1..].iter().any(|s| s.answer.is_none());
        if let Some(fails) = out { *l = vec![nothing(fails)] }
    }
    fn ops(&mut self, l: &mut [Op], path: &str) {
        let slots: Vec<Option<String>> = l.iter().map(|o| if let Op::Choose(s, ..) = o { Some(s.clone()) } else { None }).collect();
        for (i, o) in l.iter_mut().enumerate() {
            let p = format!("{path}.{i}");
            let ask = |o: &Op| Some(Answer::Op(o.clone()));
            match o {
                Op::Choose(slot, _, least, _) => {
                    let (free, twice) = (*least == 0, slots.iter().filter(|s| s.as_deref() == Some(slot.as_str())).count() > 1);
                    if free { self.site(&format!("{p}?"), "answer", "Choose".into(), false, false, ask(o)); }
                    // One of two choices under one name: the other one could hide that it finds nothing.
                    if twice && self.site(&p, "choice", "Choose".into(), false, false, None).is_some() { *o = nothing(false) }
                }
                Op::EachChoose(..) | Op::ChooseEach(..) | Op::ChooseNumber(_) | Op::ChoosePlayer(..) | Op::ChooseFrom(..) | Op::ChooseUpTo(..) | Op::ChooseJust(..) => {}
                Op::Modes(m) => for (j, l) in m.iter_mut().enumerate() { self.branch(l, format!("{p}.m{j}"), "mode", "Modes") },
                Op::May(_) => { self.site(&format!("{p}?"), "answer", "May".into(), false, false, ask(o)); if let Op::May(l) = o { self.ops(l, &p) } }
                Op::AnyMay(_, l) => { self.site(&format!("{p}?"), "answer", "AnyMay".into(), false, false, Some(Answer::Any(l.clone()))); self.ops(l, &p) }
                Op::If(_, l) | Op::Times(_, l) | Op::Each(_, l) | Op::Owners(_, l) => self.ops(l, &p),
                Op::IfElse(_, a, b) => for (n, l) in [("a", a), ("b", b)] { if !l.is_empty() { self.branch(l, format!("{p}.{n}"), "half", "IfElse") } },
                Op::Give(_, l, _) => self.values(l, &p, "timed"),
                Op::ForTurn(a) => self.effect(a, &p, "given"),
                _ => {
                    if matches!(o, Op::LookTake(..)) || matches!(o, Op::Look(_, t, _) if *t != Take::Nothing) { self.site(&format!("{p}?"), "answer", "Look".into(), false, false, ask(o)); }
                    // These leave something behind that lasts, like a timed value.
                    let lasts = matches!(o, Op::CopyKeywords(..) | Op::GuardArea(..) | Op::ReduceArea(..) | Op::PassDamage(..) | Op::Retarget(_));
                    if let Some(fails) = self.site(&p, "instruction", word(o), false, lasts, None) { *o = nothing(fails) }
                }
            }
        }
    }
}
pub fn sites(d: &CardDef) -> Vec<Site> { let mut w = Walk::default(); w.card(&mut d.clone()); w.list }
/// The card without one of its pieces; `fails`: what stands in its place counts as not done.
pub fn without(d: &CardDef, n: usize, fails: bool) -> CardDef { let mut d = d.clone(); Walk { out: Some((n, fails)), ..Walk::default() }.card(&mut d); d }

/// The finished real cards with an effect, as they read in en. A card with a second text for other days would need rows for that one too, and there is none so far;
/// the text of a Japanese print that says something else has no rows; its cases are played in jp, and tests/cards_prints.rs has the rest.
pub fn cards() -> Vec<&'static CardDef> {
    let db = &sets().0.db;
    let mut out: Vec<&CardDef> = db.finished(&cfg(Duel).date, &cfg(Duel).region).into_iter().filter(|c| real(&c.number) && !sites(c).is_empty()).collect();
    assert!(out.iter().all(|c| c.valid == (None, None)), "a card has two texts: give each of them its rows");
    out.sort_by_key(|c| c.number.clone());
    out
}

// ---------- two games beside each other

/// What lies on the table. Not the log, nor who knows what, nor which keywords a card has.
#[derive(PartialEq)]
struct Table { cards: Vec<(Zone, bool, i32, Option<Cid>, i32, i32)>, piles: Vec<Vec<Cid>>, winners: Option<Vec<Player>> }
fn lies(s: &State) -> Table {
    let values = |c: Cid| if matches!(s.cards[c].zone, Zone::Battle | Zone::Base) && s.cards[c].unit.is_none() { (s.ap(c), s.hp(c)) } else { (0, 0) };
    let cards = s.cards.iter().enumerate().map(|(c, x)| { let v = values(c); (x.zone, x.rested, x.damage, x.pilot, v.0, v.1) }).collect();
    let mut piles: Vec<Vec<Cid>> = s.seats.iter().flat_map(|t| [t.deck.clone(), t.resource_deck.clone(), { let mut h = t.hand.clone(); h.sort(); h }, t.resources.clone()]).collect();
    piles.extend(s.areas.iter().map(|a| a.shields.clone()));
    Table { cards, piles, winners: s.outcome.as_ref().map(|o| o.winners.clone()) }
}
fn known(s: &State) -> (Vec<Vec<Vec<usize>>>, Vec<Mask>) { (s.seats.iter().map(|t| t.told.clone()).collect(), s.cards.iter().map(|c| c.known).collect()) }
/// No effect is at work and none waits.
fn calm(s: &State) -> bool { s.outcome.is_some() || s.ctxs.is_empty() && s.waiting.is_empty() && s.ask.as_ref().is_some_and(|a| matches!(a.why, Why::Main | Why::Action | Why::Block) || a.why == Why::Discard && matches!(s.stack.last(), Some(Task::HandLimit(_)))) }
/// Both games ask the same player the same kind of thing at the same place of the turn.
fn abreast(a: &State, b: &State) -> bool {
    let at = |s: &State| s.ask.as_ref().map(|k| (k.why, k.player));
    a.outcome.is_some() || b.outcome.is_some() || (a.turn, a.step, at(a)) == (b.turn, b.step, at(b))
}
/// The same action in the other game, where cards may have other numbers.
fn over(a: &State, b: &State, x: Action) -> Option<Action> {
    let o = |o: Obj| b.cards.get(a.objs[o.0 as usize]).map(|c| c.obj);
    let act = match x.act {
        Act::Play(c) => Act::Play(o(c)?), Act::Pair(c, u) => Act::Pair(o(c)?, o(u)?), Act::PlayFor(c, u) => Act::PlayFor(o(c)?, o(u)?),
        Act::Attack(c, Target::Unit(u)) => Act::Attack(o(c)?, Target::Unit(o(u)?)), Act::Attack(c, t) => Act::Attack(o(c)?, t),
        Act::Pick(Opt::Card(c)) => Act::Pick(Opt::Card(o(c)?)),
        Act::Pick(Opt::Effect(i)) => {
            let (p, q) = (a.ask.as_ref()?, b.ask.as_ref()?);
            let me = (p.effects.get(i)?, p.places.get(i)?);
            let nth = (0..i).filter(|&j| (&p.effects[j], &p.places[j]) == me).count();
            Act::Pick(Opt::Effect((0..q.effects.len()).filter(|&j| (&q.effects[j], &q.places[j]) == me).nth(nth)?))
        }
        Act::Activate(c, i) => {
            let (there, was) = (o(c)?, a.usable(a.get(c)?).swap_remove(i));
            let l = b.usable(b.get(there)?);
            let same = |k: &Key| match (k, &was.0) { (Key::Printed(x, i), Key::Printed(y, j)) => i == j && o(*y) == Some(*x), (k, w) => k == w };
            Act::Activate(there, l.iter().position(|(k, _)| same(k)).or_else(|| l.iter().position(|(_, x)| *x == was.1))?)
        }
        other => other,
    };
    Some(Action { player: x.player, act })
}
fn choices(s: &State) -> Vec<Action> { s.legal_actions().into_iter().filter(|a| a.act != Act::Concede).collect() }
/// Whether both offer the same.
fn offers_alike(a: &State, b: &State) -> bool {
    let (x, y) = (choices(a), choices(b));
    x.len() == y.len() && x.iter().all(|&m| over(a, b, m).is_some_and(|m| y.contains(&m)))
}
/// If this move is the yes to the question of a site, the no.
fn declines(s: &State, x: Action, to: &Answer) -> Option<Action> {
    let (ask, top) = (s.ask.as_ref()?, s.stack.last()?);
    let ours = match (to, top) {
        (Answer::Op(o), Task::Op { op, .. }) => o == op, (Answer::Any(l), Task::AnyMay { ops, .. }) => l == ops,
        (Answer::Develop(a), Task::Develop(w)) => ask.why == Why::May && matches!(&w.what, Fired::Ability(_, b) if a == b),
        (Answer::Instead(i), _) => ask.why == Why::Replace && matches!(x.act, Act::Pick(Opt::Effect(j)) if ask.places.get(j).is_some_and(|p| p.what == Stands::Text(*i))),
        _ => false,
    };
    if !ours || !ask.picked.is_empty() { return None }
    let act = match x.act { Act::Pick(Opt::Yes) | Act::Pick(Opt::Effect(_)) => Act::Pick(Opt::No), Act::Pick(Opt::Card(_)) => Act::Done, _ => return None };
    let no = Action { player: x.player, act };
    s.legal_actions().contains(&no).then_some(no)
}

/// A game played from a position: the moves, and the position before each of them and after the last.
pub struct Game { pub moves: Vec<Action>, pub states: Vec<State>, tables: Vec<Table> }
/// Begins the position again with other card texts.
pub fn begin(s: &State, texts: &[CardDef]) -> State {
    let (mut s, step) = (s.clone(), s.step);
    if !texts.is_empty() {
        let defs = Arc::make_mut(&mut s.defs);
        for t in texts { for d in defs.iter_mut().filter(|d| d.number == t.number && !d.changed) { *d = t.clone() } }
    }
    s.begin_at(step);
    s
}
/// Where the game without a piece first parts from the one with it: after how many moves, and how it shows.
fn parts(start: &State, g: &Game, site: &Site, other: Option<&CardDef>) -> Option<(usize, String)> {
    let mut b = begin(start, other.map(std::slice::from_ref).unwrap_or_default());
    // All moves went the same way in both so far, and nothing has differed.
    let mut same = true;
    let mut said_no = site.answer.is_none();
    for (k, a) in g.states.iter().enumerate() {
        if said_no {
            let along = abreast(a, &b);
            // What these two do is let somebody know something. That is a part of the state: whose hand is known to whom, and which card has been seen.
            if ["Peek", "Reveal"].contains(&site.word.as_str()) && along && calm(a) && calm(&b) && known(a) != known(&b) { return Some((k, "what a player knows of a hand or a card".into())) }
            if along && (site.lasts && same || calm(a) && calm(&b)) && lies(&b) != g.tables[k] { return Some((k, shows(a, &b))) }
            // That an effect waits for its place in the order only says that it comes, not that it does something.
            let order = [a, &b].iter().any(|s| s.ask.as_ref().is_some_and(|k| k.why == Why::OrderEffects));
            if site.lasts && same && !order && (!along || !offers_alike(a, &b)) { return Some((k, format!("offers: {}", offered(a, &b)))) }
        }
        let Some(&x) = g.moves.get(k) else { break };
        let no = site.answer.as_ref().filter(|_| !said_no).and_then(|w| declines(a, x, w)).and_then(|n| over(a, &b, n));
        said_no |= no.is_some();
        // A question that only one of the two games asks is not answered in the other one, where the same words would mean something else.
        match no.or_else(|| over(a, &b, x)).filter(|_| abreast(a, &b) && b.outcome.is_none()) { Some(y) if b.apply(y).is_ok() => {} _ => same = false }
        // And a question only the other one asks gets the first answer there is, or that game would never come to an end of its effect.
        if g.states.get(k + 1).is_some_and(calm) { for _ in 0..20 { if calm(&b) { break } let y = choices(&b)[0]; b.apply(y).unwrap(); same = false } }
    }
    None
}
fn view(s: &State) -> G { let mut g = G::of(s.clone()); g.deck0.fill(0); g }
fn cut(t: String) -> String { if t.chars().count() > 150 { t.chars().take(147).chain("...".chars()).collect() } else { t } }
/// Each zone that differs: without the piece -> with it.
fn shows(a: &State, b: &State) -> String { let l = view(a).changes(&view(b)); cut(if l.is_empty() { "the order of a pile".into() } else { l.join("; ") }) }
fn offered(a: &State, b: &State) -> String {
    let (x, y) = (view(a).offers(), view(b).offers());
    let less = |l: &[String], m: &[String], sign: &str| -> Vec<String> { let mut m = m.to_vec(); l.iter().filter(|o| if let Some(i) = m.iter().position(|p| p == *o) { m.remove(i); false } else { true }).map(|o| format!("{sign}{o}")).collect() };
    let (why, bwhy) = (view(a).why(), view(b).why());
    let ask = if why != bwhy { format!("{why:?} instead of {bwhy:?} ") } else { String::new() };
    cut(ask + &[less(&x, &y, "+"), less(&y, &x, "-")].concat().join(", "))
}

// ---------- playing towards an effect

/// How much a random player likes the card in question, others, fighting and waiting.
struct Mood { me: usize, help: usize, other: usize, fight: usize, end: usize, pass: usize, no: usize }
impl Mood { fn new(r: &mut Rng) -> Mood { let mut of = |l: &[usize]| l[r.below(l.len())]; Mood { me: of(&[4, 12, 30]), help: of(&[1, 3, 8]), other: of(&[1, 2, 4]), fight: of(&[1, 4, 10]), end: of(&[1, 1, 4]), pass: of(&[1, 4, 12]), no: of(&[0, 1, 2]) } } }
fn likes(s: &State, a: &Action, focus: &str, m: &Mood) -> usize {
    let number = |c: Cid| s.def(c).number.as_str();
    let me = |o: Obj| { let c = s.objs[o.0 as usize]; number(c) == focus || s.cards[c].pilot.is_some_and(|p| number(p) == focus) };
    let helper = |o: Obj| number(s.objs[o.0 as usize]).starts_with("FIX-H");
    match a.act {
        Act::Play(o) | Act::PlayFor(o, _) | Act::Activate(o, _) => if me(o) { m.me } else if helper(o) { m.help } else { m.other },
        Act::Pair(o, u) => if me(o) || me(u) { m.me } else { m.other },
        Act::Attack(o, t) => m.fight * if me(o) || matches!(t, Target::Unit(u) if me(u)) { 3 } else { 1 },
        Act::EndMain => m.end, Act::Pass => m.pass, Act::Pick(Opt::Yes) => 5, Act::Pick(Opt::No) => m.no.max(1), Act::Done => 1 + m.no,
        Act::Pick(Opt::Card(o)) => if me(o) { 6 } else { 4 }, Act::Pick(_) => 4, Act::Concede => 0,
    }
}
fn play(start: State, focus: &str, r: &mut Rng) -> Game {
    let (m, most, last) = (Mood::new(r), 6 + r.below(40), start.turn + 1 + r.below(2) as u32);
    let mut g = Game { moves: vec![], states: vec![start], tables: vec![] };
    while g.moves.len() < most {
        let s = g.states.last().unwrap();
        if s.outcome.is_some() || s.turn > last { break }
        let all = choices(s);
        let w: Vec<usize> = all.iter().map(|a| likes(s, a, focus, &m)).collect();
        let mut n = r.below(w.iter().sum::<usize>().max(1));
        let i = w.iter().position(|&k| if n < k { true } else { n -= k; false }).unwrap_or(0);
        let mut s = s.clone();
        s.apply(all[i]).unwrap();
        g.moves.push(all[i]);
        g.states.push(s);
    }
    g.tables = g.states.iter().map(lies).collect();
    g
}

// ---------- positions made from the words of an entry

/// What an effect speaks of: cards in places, how many; what it wants of the Unit it stands on.
#[derive(Default)]
struct Wish { cards: Vec<(Side, At, Vec<Filter>, usize)>, this: Vec<Filter>, pilot: Vec<Filter>, paired: bool, deck: Vec<Vec<Filter>>, lv: i32, hand: [usize; 2], used: BTreeSet<&'static str> }
impl Wish {
    fn sel(&mut self, side: Side, at: At, f: &[Filter], n: usize) { self.cards.push((side, at, f.to_vec(), n.clamp(1, 6))) }
    fn subject(&mut self, s: &Subject) { if let Subject::Card(side, f) = s { self.sel(*side, At::Battle, f, 1) } }
    fn what(&mut self, w: &What, f: &[Filter], n: usize) {
        match w { What::This => self.this.extend(f.to_vec()), What::ThisPilot => { self.paired = true; self.pilot.extend(f.to_vec()) } What::All(s) => self.sel(s.0, s.1, &[&s.2[..], f].concat(), n), What::Both(a, b) => { self.what(a, f, n); self.what(b, f, n) } What::Card | What::It(_) => {} }
    }
    fn num(&mut self, n: &Num, k: usize) {
        match n { Num::Count(w, f) | Num::Names(w, f) => self.what(w, f, k), Num::Sub(a, b) | Num::Plus(a, b) => { self.num(a, k); self.num(b, k) } Num::Div(a, d) => self.num(a, k * *d as usize), Num::Lv(w) | Num::Ap(w) | Num::Damage(w) => self.what(w, &[], 1), _ => {} }
    }
    fn cond(&mut self, c: &Cond) {
        match c {
            Cond::AtLeast(n, k) => self.num(n, (*k).max(1) as usize), Cond::AtMost(n, k) => self.num(n, (*k).max(1) as usize), Cond::YourLvMin(n) => self.lv = self.lv.max(*n),
            Cond::Fights(f) => self.sel(Side::Enemy, At::Battle, f, 1), Cond::ThisHadPilot | Cond::PairedThisTurn => self.paired = true,
            Cond::All(l) => l.iter().for_each(|c| self.cond(c)), Cond::Someone(_, c) | Cond::Not(c) => self.cond(c),
            Cond::HandAtLeast(who, n) => { let i = (*who != Who::You) as usize; self.hand[i] = self.hand[i].max(*n as usize) }
            Cond::ThisTurn(d) => match d { Deed::Command(f) => self.sel(Side::Your, At::Hand, &[&f[..], &[Filter::Is(Kind::Command)]].concat(), 1), Deed::Lost(f) | Deed::Beat(f) | Deed::Deployed(f) | Deed::Paid(_, f) => { self.sel(Side::Your, At::Battle, f, 1); self.sel(Side::Your, At::Hand, f, 1) } _ => {} },
            Cond::KilledBy(_, side, f) | Cond::RestedBy(side, f) => { self.sel(*side, At::Battle, f, 1); self.sel(*side, At::Hand, f, 1) }
            Cond::FromTrash => { self.used.insert("trash"); }
            _ => {}
        }
    }
    fn ability(&mut self, a: &Ability) {
        match &a.on {
            When::On(_, s) | When::Instead(_, s, _) => self.subject(s),
            When::Destroys { by, whose, what, with, .. } => { self.subject(by); if what.contains(&Prey::Unit) { self.sel(*whose, At::Battle, with, 1) } }
            When::Deals { by, to } => { self.subject(by); self.subject(to) }
            When::Plays(f, _) => self.sel(Side::Your, At::Hand, f, 1), When::Supports(f) | When::PlayBy(f) => self.sel(Side::Your, At::Battle, f, 1), When::PlayAsFor(f, _) => self.sel(Side::Your, At::Hand, f, 1),
            When::Always(w, l) => { self.what(w, &[], 1); self.values(l) }
            _ => {}
        }
        for n in &a.needs { match n { Need::Paired(f) => { self.paired = true; self.pilot.extend(f.clone()) } Need::Linked => { self.paired = true; self.this.push(Filter::Linked) } Need::Attacking => {} } }
        for c in &a.cost { match c { Cost::Discard(f) => self.sel(Side::Your, At::Hand, f, 1), Cost::Destroy(n, s, f) | Cost::DestroyUnlike(n, s, f) | Cost::Rest(n, s, f) => self.sel(*s, At::Battle, f, *n as usize), Cost::Exile(n, f) => self.sel(Side::Your, At::Trash, f, *n as usize), _ => {} } }
        if a.development > 0 { self.sel(Side::Your, At::Trash, &[Filter::Trait(vec!["G Generation".into()])], a.development as usize) }
        if a.from == Some(At::Trash) { self.used.insert("trash"); }
        if let Some(c) = &a.cond { self.cond(c) }
        a.text.iter().for_each(|p| self.ops(p.ops()));
    }
    fn values(&mut self, l: &[Static]) {
        for s in l { match s {
            Static::Has(a) => self.ability(a), Static::ApBy(_, n) | Static::KwBy(_, n) | Static::LvBy(_, n) | Static::CostBy(_, n) => self.num(n, 2),
            Static::MayAttackActive(f) => self.sel(Side::Enemy, At::Battle, &[&f[..], &[Filter::Active]].concat(), 1),
            Static::NoBattleDamageFrom(f) | Static::NoEffectDamageFrom(f) | Static::CantBeAttackedBy(f) | Static::MustBeAttackedBy(f) | Static::GuardShields(f) | Static::Reduce(_, Damage::EnemyBattle(f)) => self.sel(Side::Enemy, At::Battle, f, 1),
            Static::EnemiesArriveRested(f) => self.sel(Side::Enemy, At::Hand, f, 1), Static::ArriveRested(f) => { self.sel(Side::Enemy, At::Hand, f, 1); self.sel(Side::Your, At::Hand, f, 1) }
            Static::CostOn(f, _) | Static::CostOnIs(f, _) | Static::MoreDamage(f, _) => self.sel(Side::Your, At::Battle, f, 1),
            _ => {}
        } }
    }
    fn ops(&mut self, l: &[Op]) {
        for o in l {
            match o {
                Op::Choose(_, s, _, n) | Op::EachChoose(_, _, s, n) | Op::ChooseEach(_, _, s, n) => self.sel(if matches!(o, Op::ChooseEach(..)) { Side::Any } else { s.0 }, s.1, &s.2, *n as usize),
                Op::ChooseUpTo(_, s, n) | Op::ChooseJust(_, s, n) => { self.sel(s.0, s.1, &s.2, 2); self.num(n, 2) }
                Op::Look(_, t, _) => match t { Take::Hand(f, _) | Take::Deploy(f, _) | Take::Top(f, _) | Take::Pair(f) | Take::Just(f, _) => { self.deck.push(f.clone()); self.deck.push(f.clone()) } Take::Nothing => {} },
                Op::LookTake(_, f, _) | Op::ChooseFrom(_, _, f, _) => { self.deck.push(f.clone()); self.deck.push(f.clone()) }
                Op::DiscardOf(_, f) => self.sel(Side::Your, At::Hand, f, 1),
                Op::Give(w, s, _) => { self.what(w, &[], 1); self.values(s) }
                Op::GuardArea(f, _) => self.sel(Side::Enemy, At::Battle, f, 1),
                Op::ForTurn(a) => self.ability(a),
                Op::Draw(n) | Op::Discard(n) | Op::DiscardRandom(_, n) | Op::Mill(_, n) | Op::DamagePlayer(_, n) | Op::ShieldsToHand(n) | Op::DestroyShields(_, n) | Op::DeployTokens(_, n, _) | Op::PlaceExResources(n) | Op::PlaceResources(n) | Op::PlaceRested(n) => self.num(n, 2),
                Op::Damage(w, n) | Op::Recover(w, n) => { self.what(w, &[], 1); self.num(n, 2) }
                Op::Rest(w) | Op::Ready(w) | Op::Destroy(w) | Op::Exile(w) | Op::ToHand(w) | Op::ToDeckBottom(w) | Op::ShuffleIn(w) | Op::Deploy(w) => self.what(w, &[], 1),
                Op::If(c, _) | Op::IfElse(c, ..) => self.cond(c), Op::Times(n, _) => self.num(n, 2), Op::ChoosePlayer(_, l) => l.iter().for_each(|c| self.cond(c)),
                _ => {}
            }
            match o {
                Op::Modes(m) => m.iter().for_each(|l| self.ops(l)), Op::May(l) | Op::Times(_, l) | Op::If(_, l) | Op::AnyMay(_, l) | Op::Each(_, l) | Op::Owners(_, l) => self.ops(l),
                Op::IfElse(_, a, b) => { self.ops(a); self.ops(b) } _ => {}
            }
        }
    }
}
/// Whether a filter, or one inside it, is of that kind.
fn asks(l: &[Filter], f: &dyn Fn(&Filter) -> bool) -> bool { l.iter().any(|x| f(x) || match x { Filter::OneOf(l) | Filter::AllOf(l) => asks(l, f), _ => false }) }
/// Whether a card could fit: what is printed has to, all else can still come.
fn could(d: &CardDef, f: &Filter) -> bool {
    match f {
        Filter::Is(k) => d.kind == *k, Filter::Colour(c) => d.colour == Some(*c), Filter::Trait(t) => t.iter().any(|t| d.bears(t)), Filter::Name(n) => d.names.contains(n), Filter::NameHas(n) => d.names.iter().any(|x| x.contains(n.as_str())),
        Filter::Terrain(t) => d.terrain.contains(t), Filter::LvMax(n) => d.lv.unwrap_or(0) <= *n, Filter::LvMin(n) => d.lv.unwrap_or(0) >= *n, Filter::CostMax(n) => d.cost.unwrap_or(0) <= *n,
        Filter::HpMax(n) => *n > 0 || d.hp == 0, Filter::HpMin(n) => d.hp >= *n, Filter::ApMax(n) => d.ap <= *n, Filter::ApMin(n) => d.ap >= *n, Filter::Token => d.token, Filter::Has(k) => d.keywords.iter().any(|x| x.0 == *k), Filter::AnyKeyword => !d.keywords.is_empty(),
        Filter::LinksTo(n) => d.link.contains(&Link::Name(n.clone())), Filter::OneOf(l) => l.iter().any(|f| could(d, f)), Filter::AllOf(l) => l.iter().all(|f| could(d, f)),
        Filter::Not(f) => match &**f { x @ (Filter::Is(_) | Filter::Colour(_) | Filter::Trait(_) | Filter::Name(_) | Filter::NameHas(_) | Filter::Terrain(_) | Filter::Token) => !could(d, x), _ => true },
        Filter::HasOn(on) => d.abilities.iter().any(|a| matches!(&a.on, When::On(o, Subject::This) if o == on)),
        _ => true,
    }
}
/// Commands and Units that make things happen; both players hold some of them. They cost nothing.
const HELPERS: &str = r#"[
    (number: "FIX-HDRAW", kind: Command, abilities: [(on: MainAction, text: [Do([Draw(N(1))])])]),
    (number: "FIX-HHIT", kind: Command, abilities: [(on: MainAction, text: [Do([Choose("a", (Any, Battle, []), 1, 1), Damage(It("a"), N(1))])])]),
    (number: "FIX-HHIT3", kind: Command, abilities: [(on: MainAction, text: [Do([Choose("a", (Any, Battle, []), 1, 1), Damage(It("a"), N(3))])])]),
    (number: "FIX-HKILL", kind: Command, abilities: [(on: MainAction, text: [Do([Choose("a", (Any, Battle, []), 1, 1), Destroy(It("a"))])])]),
    (number: "FIX-HREST", kind: Command, abilities: [(on: MainAction, text: [Do([Choose("a", (Any, Battle, [Active]), 1, 1), Rest(It("a"))])])]),
    (number: "FIX-HREADY", kind: Command, abilities: [(on: MainAction, text: [Do([Choose("a", (Any, Battle, [Rested]), 1, 1), Ready(It("a"))])])]),
    (number: "FIX-HBACK", kind: Command, abilities: [(on: MainAction, text: [Do([Choose("a", (Any, Battle, []), 1, 1), ToHand(It("a"))])])]),
    (number: "FIX-HHEAL", kind: Command, abilities: [(on: MainAction, text: [Do([Choose("a", (Any, Battle, [Damaged]), 1, 1), Recover(It("a"), N(1))])])]),
    (number: "FIX-HWEAK", kind: Command, abilities: [(on: MainAction, text: [Do([Choose("a", (Any, Battle, []), 1, 1), Give(It("a"), [Ap(-1)], Turn)])])]),
    (number: "FIX-HEX", kind: Command, abilities: [(on: MainAction, text: [Do([PlaceExResources(N(1))])])]),
    (number: "FIX-HRES", kind: Command, abilities: [(on: MainAction, text: [Do([PlaceResources(N(1))])])]),
    (number: "FIX-HWAKE", kind: Command, abilities: [(on: MainAction, text: [Do([Choose("a", (Your, Resources, [Rested]), 1, 1), Ready(It("a"))])])]),
    (number: "FIX-HMIX", kind: Command, abilities: [(on: MainAction, text: [Do([Shuffle])])]),
    (number: "FIX-HDROP", kind: Command, abilities: [(on: MainAction, text: [Do([DiscardRandom(Enemy, N(1))])])]),
    (number: "FIX-HAREA", kind: Command, abilities: [(on: MainAction, text: [Do([DamageArea(Enemy, N(1))])])]),
    (number: "FIX-HUREST", kind: Unit, ap: 1, hp: 3, traits: ["Alpha"], abilities: [(on: ActivateMain, text: [Do([Choose("a", (Any, Battle, [Active]), 1, 1), Rest(It("a"))])]), (on: ActivateAction, text: [Do([Choose("a", (Any, Battle, [Active]), 1, 1), Rest(It("a"))])])]),
    (number: "FIX-HUHIT", kind: Unit, ap: 1, hp: 3, traits: ["Alpha"], abilities: [(on: ActivateMain, once: true, text: [Do([Choose("a", (Any, Battle, []), 1, 1), Damage(It("a"), N(1))])]), (on: ActivateAction, once: true, text: [Do([Choose("a", (Any, Battle, []), 1, 1), Damage(It("a"), N(1))])])]),
    (number: "FIX-HUKILL", kind: Unit, ap: 1, hp: 3, traits: ["Alpha"], abilities: [(on: ActivateMain, once: true, text: [Do([Choose("a", (Any, Battle, []), 1, 1), Destroy(It("a"))])]), (on: ActivateAction, once: true, text: [Do([Choose("a", (Any, Battle, []), 1, 1), Destroy(It("a"))])])]),
    (number: "FIX-HUPAY", kind: Unit, ap: 1, hp: 3, traits: ["Alpha"], abilities: [(on: ActivateMain, once: true, cost: [Resources(2)], text: [Do([Draw(N(1))])])]),
]"#;
const HELP: [&str; 15] = ["HDRAW", "HHIT", "HHIT3", "HKILL", "HREST", "HREADY", "HBACK", "HHEAL", "HWEAK", "HEX", "HRES", "HWAKE", "HMIX", "HDROP", "HAREA"];
const HELP_UNITS: [&str; 4] = ["HUREST", "HUHIT", "HUKILL", "HUPAY"];
/// To be called before the first position is made.
pub fn prepare() {
    OWN.get_or_init(|| {
        let l: Vec<CardDef> = ron_options().from_str(HELPERS).expect("the helpers");
        l.into_iter().map(|c| (c.number.clone(), CardDef { status: Status::Implemented, colour: Some(Colour::Blue), lv: Some(if c.kind == Kind::Unit { 2 } else { 0 }), cost: Some(0), names: vec![c.number.clone()], ..c })).collect()
    });
}
/// What positions are filled with: the finished real cards, and Units of any size without a text.
fn pool() -> &'static Vec<CardDef> {
    static POOL: OnceLock<Vec<CardDef>> = OnceLock::new();
    POOL.get_or_init(|| {
        let fx = gundam::fixtures::Fixtures::new();
        let plain = ["U11", "U22", "U33", "U15", "U51", "U44", "U66", "UG22", "UP22", "TOK"].map(|n| fx.card(&full(n)).unwrap());
        sets().0.db.finished(&cfg(Duel).date, &cfg(Duel).region).into_iter().filter(|c| real(&c.number)).cloned().chain(plain).collect()
    })
}
struct Maker<'a> { r: &'a mut Rng, me: &'a CardDef }
impl Maker<'_> {
    fn odds(&mut self, percent: usize) -> bool { self.r.below(100) < percent }
    /// Any card for which that holds, more often one without a text.
    fn any(&mut self, f: &dyn Fn(&CardDef) -> bool) -> Option<&'static CardDef> {
        let all: Vec<&CardDef> = pool().iter().filter(|d| d.number != self.me.number && f(d)).collect();
        let plain: Vec<&CardDef> = all.iter().copied().filter(|d| d.abilities.is_empty() && d.keywords.is_empty()).collect();
        let from = if !plain.is_empty() && self.odds(65) { plain } else { all };
        if from.is_empty() { None } else { Some(from[self.r.below(from.len())]) }
    }
    fn pilot(&mut self, unit: &CardDef, f: &[Filter], linked: bool) -> Option<String> {
        let fits = |p: &CardDef| p.as_pilot().is_some() && f.iter().all(|f| could(p, f));
        let link = if linked || self.odds(60) { self.any(&|p| fits(p) && unit.links_with(p, true)) } else { None };
        link.or_else(|| self.any(&|p| fits(p) && !p.abilities.iter().any(|a| a.below))).or_else(|| self.any(&|p| fits(p))).map(|p| p.number.clone())
    }
    /// A Unit in play, with its Pilot and its state, as these filters want it.
    fn dress(&mut self, d: &CardDef, f: &[Filter], paired: bool, pilots: &[Filter]) -> String {
        let mut out = d.number.clone();
        let mut of = pilots.to_vec();
        for x in f { if let Filter::PilotIs(l) = x { of.extend(l.clone()) } }
        if asks(f, &|x| *x == Filter::PairedCommand) { of.push(Filter::Is(Kind::Command)) }
        let linked = asks(f, &|x| *x == Filter::Linked);
        if paired || linked || !of.is_empty() || asks(f, &|x| matches!(x, Filter::Paired | Filter::PilotIs(_) | Filter::Linked)) || self.odds(12) && !asks(f, &|x| matches!(x, Filter::Not(n) if **n == Filter::Paired)) { if let Some(p) = self.pilot(d, &of, linked) { out += &format!("/{p}") } }
        if asks(f, &|x| *x == Filter::Rested) || !asks(f, &|x| *x == Filter::Active) && self.odds(35) { out += " r" }
        let most = f.iter().filter_map(|x| if let Filter::HpMax(n) = x { Some(*n) } else { None }).min();
        let hurt = most.map_or(0, |n| d.hp - n).max((asks(f, &|x| *x == Filter::Damaged) || self.odds(15)) as i32);
        if hurt > 0 && hurt < d.hp { out += &format!(" d{hurt}") }
        if self.odds(8) { out += " new" }
        out
    }
    /// A position for one of the abilities of the card, or for what is printed on it beside them.
    fn position(&mut self, ability: Option<usize>) -> String {
        let me = self.me;
        let mut w = Wish::default();
        match ability { Some(i) => w.ability(&me.abilities[i]), None => me.abilities.iter().for_each(|a| w.ability(a)) }
        let on = ability.map(|i| &me.abilities[i].on);
        let burst = on == Some(&When::Burst);
        // Whose card it is, and whose turn.
        let p = 1 + self.r.below(2);
        let own_turn = match on { Some(When::Burst) => self.odds(10), Some(When::Main | When::MainAction | When::ActivateMain | When::On(On::Deployed | On::Attacks | On::AttacksPlayer | On::Paired | On::Linked | On::AttacksUnit, _)) => self.odds(85), _ => self.odds(50) };
        let turn = if own_turn { p } else { 3 - p };
        let end = self.odds(12);
        let mut hand: [Vec<String>; 2] = Default::default();
        let mut battle: [Vec<String>; 2] = Default::default();
        let (mut base, mut shields, mut trash, mut deck): ([Option<String>; 2], [Vec<String>; 2], [Vec<String>; 2], [Vec<String>; 2]) = Default::default();
        // The card itself.
        let host = |m: &mut Self, w: &Wish| m.any(&|u| u.kind == Kind::Unit && u.links_with(me, true) && w.this.iter().all(|f| could(u, f))).filter(|_| m.r.below(100) < 80 || w.this.contains(&Filter::Linked)).or_else(|| m.any(&|u| u.kind == Kind::Unit && w.this.iter().all(|f| could(u, f))));
        let dead = w.used.contains("trash");
        if burst { let k = self.r.below(2); shields[0].extend(vec!["FILL".to_string(); k]); shields[0].push(me.number.clone()) }
        else if dead && self.odds(70) { trash[0].push(me.number.clone()) }
        else {
            match me.kind {
                Kind::Unit => { let (paired, of) = (w.paired && self.odds(80), w.pilot.clone()); if me.token || self.odds(60) { let t = self.dress(me, &w.this, paired, &of); battle[0].push(t) } else { hand[0].push(me.number.clone()); if let Some(q) = self.pilot(me, &of, true) { hand[0].push(q) } } }
                Kind::Pilot => if let Some(u) = host(self, &w) { let hurt = if self.odds(30) && u.hp > 1 { " d1" } else { "" }; if self.odds(60) { let r = if self.odds(30) { " r" } else { "" }; battle[0].push(format!("{}/{}{r}{hurt}", u.number, me.number)) } else { battle[0].push(format!("{}{hurt}", u.number)); hand[0].push(me.number.clone()) } },
                Kind::Command if me.pilot.is_some() && ability.is_none_or(|i| me.abilities[i].below) => { if let Some(u) = host(self, &w) { battle[0].push(u.number.clone()) } hand[0].push(me.number.clone()) }
                Kind::Command => hand[0].push(me.number.clone()),
                Kind::Base => if me.token || self.odds(60) { base[0] = Some(format!("{}{}", me.number, if self.odds(20) { " r" } else { "" })) } else { hand[0].push(me.number.clone()) },
                Kind::Resource => {}
            }
        }
        // What the effect speaks of.
        for (side, at, f, n) in std::mem::take(&mut w.cards) {
            if self.odds(8) { continue }
            let i = match side { Side::Your | Side::Friendly => 0, Side::Enemy | Side::Others => 1, Side::Any => self.r.below(2) };
            let n = if self.odds(70) { n } else { 1 + self.r.below(n + 1) };
            for _ in 0..n {
                let kind = |k: Kind| move |d: &CardDef| d.kind == k;
                match at {
                    At::Battle | At::Pilots | At::Field => {
                        let (f, of) = if at == At::Pilots { (vec![], f.clone()) } else { (f.clone(), vec![]) };
                        let Some(d) = self.any(&|d| d.kind == Kind::Unit && f.iter().all(|f| could(d, f))) else { continue };
                        let t = self.dress(d, &f, at == At::Pilots, &of);
                        battle[i].push(t)
                    }
                    At::Base => if base[i].is_none() { base[i] = self.any(&|d| kind(Kind::Base)(d) && f.iter().all(|f| could(d, f))).map(|d| d.number.clone()) },
                    At::Hand | At::Trash => if let Some(d) = self.any(&|d| !d.token && d.kind != Kind::Resource && f.iter().all(|f| could(d, f))) { if at == At::Hand { hand[i].push(d.number.clone()) } else { trash[i].push(d.number.clone()) } },
                    At::Resources | At::Battled => {}
                }
            }
        }
        for f in &w.deck { let k = self.r.below(3); for _ in 0..k { deck[0].push("FILL".into()) } if let Some(d) = self.any(&|d| !d.token && d.kind != Kind::Resource && f.iter().all(|f| could(d, f))) { deck[0].push(d.number.clone()) } }
        // And whatever may lie about.
        for i in 0..2 {
            let more = [0, 1, 1, 2, 3][self.r.below(5)];
            for _ in 0..more { if let Some(d) = self.any(&|d| d.kind == Kind::Unit) { let t = self.dress(d, &[], false, &[]); battle[i].push(t) } }
            if self.odds(25) { battle[i].push(HELP_UNITS[self.r.below(HELP_UNITS.len())].into()) }
            let helpers = self.r.below(4);
            for _ in 0..helpers { hand[i].push(HELP[self.r.below(HELP.len())].into()) }
            while hand[i].len() < w.hand[i] || self.odds(25) { let d = self.any(&|d| !d.token && d.kind != Kind::Resource); hand[i].push(d.map_or("FILL".into(), |d| d.number.clone())) }
            while self.odds(40) { if let Some(d) = self.any(&|d| !d.token && d.kind != Kind::Resource) { trash[i].push(d.number.clone()) } }
            if base[i].is_none() && !(burst && i == 0) && self.odds(35) { base[i] = if self.odds(50) { Some("EXB".into()) } else { self.any(&|d| d.kind == Kind::Base).map(|d| d.number.clone()) } }
            let k = if burst && i == 0 { self.r.below(3) } else { self.r.below(6) };
            for _ in 0..k { let d = if self.odds(30) { self.any(&|d| !d.token && d.kind != Kind::Resource).map(|d| d.number.clone()) } else { None }; shields[i].push(d.unwrap_or("FILL".into())) }
            battle[i].truncate(6);
            hand[i].truncate(10);
        }
        if burst && battle[1].is_empty() { battle[1].push("U33".into()) }
        // A Burst can only come if nothing stands before it.
        let mut parts = vec![format!("P{turn} {}", if end { "end" } else { "main" })];
        let list = |l: &[String]| if l.is_empty() { "-".to_string() } else { l.join(", ") };
        for i in 0..2 {
            let q = if i == 0 { p } else { 3 - p };
            let (lv, rested, ex) = (if self.odds(75) { 10 } else { (w.lv.max(1) as usize + self.r.below(4)).min(10) }, if self.odds(30) { self.r.below(5) } else { 0 }, if self.odds(25) { 1 + self.r.below(2) } else { 0 });
            let mut res = vec![format!("{}*RES", (lv - rested.min(lv - 1)).max(1))];
            if rested.min(lv - 1) > 0 { res.push(format!("{}*RES r", rested.min(lv - 1))) }
            if ex > 0 { res.push(format!("{ex}*EXR")) }
            deck[i].push("...".into());
            parts.extend([format!("h{q} {}", list(&hand[i])), format!("b{q} {}", list(&battle[i])), format!("B{q} {}", base[i].clone().unwrap_or("-".into())), format!("s{q} {}", list(&shields[i])), format!("t{q} {}", list(&trash[i])), format!("r{q} {}", list(&res)), format!("d{q} {}", list(&deck[i]))]);
        }
        parts.join(" | ")
    }
}
/// A start: the id of a case, or `P1 main | h1 ... | ...` in the notation of tests/scenarios/common.rs with whose turn it is and which step; `P1 royale main`: three players.
pub fn start(text: &str) -> State {
    let Some((head, rest)) = text.split_once(" | ") else {
        let unread = read_setup(&cases()[text]).unread;
        return case_with(text, &unread.iter().map(|u| (u.as_str(), "")).collect::<Vec<_>>()).s;
    };
    let mut g = G::raw(cfg(if head.contains("royale") { RoyaleLastStanding } else { Duel }), rest);
    g.s.active = g.s.side((head.starts_with("P2")) as usize);
    g.s.begin_at(if head.ends_with("end") { Step::EndAction } else { Step::Main });
    g.s
}

// ---------- the search

/// How an effect fired: the start, the moves from it as numbers among the actions on offer, and what differs.
#[derive(Clone, Debug, PartialEq)]
pub struct Witness { pub start: String, pub moves: Vec<usize>, pub shows: String }
#[derive(Clone, Debug)]
pub struct Row { pub card: String, pub site: Site, pub fired: Option<Witness> }
fn seed(t: &str) -> u64 { t.bytes().fold(0xcbf29ce484222325, |h, b| (h ^ b as u64).wrapping_mul(0x100000001b3)) }
/// The games of a piece in which it fires, if it does: both ways to leave an instruction out have to give another game.
fn fires(s: &State, g: &Game, d: &CardDef, n: usize, site: &Site) -> Option<(usize, String)> {
    if site.answer.is_some() { return parts(s, g, site, Some(d)) }
    let first = parts(s, g, site, Some(&without(d, n, false)))?;
    if !["instruction", "choice", "mode", "half"].contains(&site.kind) { return Some(first) }
    let second = parts(s, g, site, Some(&without(d, n, true)))?;
    Some(if second.0 > first.0 { second } else { first })
}
/// Looks for a game for every piece of a card. `tries`: games from each case and for each ability in made positions. Also gives back what went wrong on the way.
pub fn search(d: &CardDef, tries: (usize, usize), known: &BTreeMap<String, Witness>) -> (Vec<Row>, Vec<String>) {
    let list = sites(d);
    let mut found: Vec<Option<Witness>> = list.iter().map(|x| known.get(&x.path).cloned()).collect();
    let mut wrong = vec![];
    let mut attempt = |text: &str, r: &mut Rng, found: &mut Vec<Option<Witness>>, games: usize| {
        let s = match catch_unwind(AssertUnwindSafe(|| begin(&start(text), std::slice::from_ref(d)))) { Ok(s) => s, Err(_) => return false };
        for _ in 0..games {
            let open: Vec<usize> = (0..list.len()).filter(|&n| !list[n].group && found[n].is_none()).collect();
            if open.is_empty() { return true }
            let g = match catch_unwind(AssertUnwindSafe(|| play(s.clone(), &d.number, r))) { Ok(g) => g, Err(e) => { wrong.push(format!("{} {text}: {}", d.number, message(e))); return true } };
            let last = g.states.last().unwrap();
            let me = last.defs.iter().position(|x| x.number == d.number);
            let began = last.begun.keys().any(|k| Some(k.0) == me);
            for n in open {
                // An instruction of an effect that never began cannot have done anything.
                if !list[n].lasts && !began && list[n].answer.is_none() { continue }
                let Ok(Some((k, shows))) = catch_unwind(AssertUnwindSafe(|| fires(&s, &g, d, n, &list[n]))) else { continue };
                let moves = (0..k).map(|i| choices(&g.states[i]).iter().position(|a| *a == g.moves[i]).unwrap()).collect();
                found[n] = Some(Witness { start: text.into(), moves, shows });
            }
        }
        true
    };
    let prefix = format!("{}-", d.number);
    let own: Vec<&String> = cases().keys().filter(|id| id.starts_with(&prefix)).collect();
    let mut r = Rng::new(seed(&d.number));
    // Every case a few times before any of them many times.
    for round in 0..4 { for id in &own { attempt(id, &mut r, &mut found, tries.0.div_ceil(4) * (1 + round) / 2); } }
    for (_, _, text) in BY_HAND.iter().filter(|h| h.0 == d.number) { attempt(text, &mut r, &mut found, 400); }
    let mut of: Vec<Option<usize>> = list.iter().filter(|x| !x.group).map(|x| x.ability).collect();
    of.dedup();
    for a in of {
        for t in 0..tries.1 / 4 {
            if !(0..list.len()).any(|n| !list[n].group && list[n].ability == a && found[n].is_none()) { break }
            let mut r = Rng::new(seed(&d.number) ^ (t as u64 + 1) << 20 ^ a.map_or(0, |a| a as u64 + 1));
            let text = Maker { r: &mut r, me: d }.position(a);
            attempt(&text, &mut r, &mut found, 4);
        }
    }
    (list.into_iter().zip(found).map(|(site, fired)| Row { card: d.number.clone(), site, fired }).collect(), wrong)
}
fn message(e: Box<dyn std::any::Any + Send>) -> String { e.downcast_ref::<String>().cloned().or(e.downcast_ref::<&str>().map(|s| s.to_string())).unwrap_or("?".into()) }
/// Several cards at a time.
pub fn each<T: Sync, R: Send>(list: &[T], jobs: usize, f: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let (next, out) = (AtomicUsize::new(0), Mutex::new(vec![]));
    std::thread::scope(|s| for _ in 0..jobs {
        std::thread::Builder::new().stack_size(16 << 20).spawn_scoped(s, || loop {
            let i = next.fetch_add(1, Relaxed);
            let Some(x) = list.get(i) else { break };
            let r = f(x);
            out.lock().unwrap().push((i, r));
        }).unwrap();
    });
    let mut out = out.into_inner().unwrap();
    out.sort_by_key(|x| x.0);
    out.into_iter().map(|x| x.1).collect()
}

// ---------- what was found, again

/// Plays a witness again. The effect has to fire at its last move, not before.
pub fn again(d: &CardDef, path: &str, w: &Witness) -> Result<Game, String> {
    let list = sites(d);
    let n = list.iter().position(|x| x.path == path).ok_or_else(|| format!("{} has no effect {path}", d.number))?;
    let s = begin(&start(&w.start), std::slice::from_ref(d));
    let mut g = Game { moves: vec![], states: vec![s.clone()], tables: vec![] };
    for &i in &w.moves {
        let mut s = g.states.last().unwrap().clone();
        let a = *choices(&s).get(i).ok_or_else(|| format!("{} {path}: no action {i} at move {}", d.number, g.moves.len() + 1))?;
        s.apply(a).map_err(|e| e.to_string())?;
        g.moves.push(a);
        g.states.push(s);
    }
    g.tables = g.states.iter().map(lies).collect();
    // The same card in the other game: nothing may differ, or the comparison itself is at fault.
    if list[n].answer.is_none() { if let Some((k, t)) = parts(&s, &g, &list[n], Some(d)) { return Err(format!("{} {path}: two games with the same card part after move {k}: {t}", d.number)) } }
    match fires(&s, &g, d, n, &list[n]) { Some((k, _)) if k == w.moves.len() => Ok(g), Some((k, _)) => Err(format!("{} {path}: fires after move {k}, not {}", d.number, w.moves.len())), None => Err(format!("{} {path}: does not fire", d.number)) }
}
/// The game of an answer up to the question, and then the other answer. The game that goes on from there is one with a no in it.
pub fn declined(d: &CardDef, path: &str, g: &Game) -> Option<Game> {
    let to = sites(d).into_iter().find(|x| x.path == path)?.answer?;
    let (k, no) = g.moves.iter().enumerate().find_map(|(k, &x)| Some((k, declines(&g.states[k], x, &to)?)))?;
    let mut s = g.states[k].clone();
    s.apply(no).unwrap();
    Some(Game { moves: g.moves[..k].iter().copied().chain([no]).collect(), states: g.states[..=k].iter().cloned().chain([s]).collect(), tables: vec![] })
}
/// Goes on from the end of such a game at random until somebody has won and holds all of it against what the judge of the random games asks: the invariants and values, the
/// course, the numbers everybody sees, the same game a second time, and two worlds that differ only in what one player may not know.
/// What a card costs is the one question left out: replay.rs asks it for whole games only.
pub fn judge(g: &Game, r: &mut Rng) -> Result<usize, String> {
    // A made-up position may hold a Unit without HP, which the rules would have taken away.
    let sound = |s: &State| match check_invariants(s) { Err(e) if !e.contains("without HP") => Err(e), _ => Ok(()) };
    let first = &g.states[0];
    let (mut s, mut moves, mut hashes) = (first.clone(), vec![], vec![]);
    let mut course = Course::default();
    sound(&s)?;
    while s.outcome.is_none() {
        if moves.len() > 5000 { return Err("the game does not end".into()) }
        let a = match g.moves.get(moves.len()) {
            Some(a) => *a,
            None => { let mut l = choices(&s); if l.len() > 1 && r.below(3) > 0 { l.retain(|a| !matches!(a.act, Act::EndMain | Act::Pass)) } l[r.below(l.len())] }
        };
        let (before, was, told) = (s.clone(), numbers(&s), s.log.len());
        s.apply(a).map_err(|e| e.to_string())?;
        moves.push(a);
        hashes.push(s.hash());
        sound(&s)?;
        course.check(&before, &s, &a, &s.log[told..])?;
        check_numbers(&was, &s, told)?;
    }
    const SPAN: usize = 12;
    let mut s = first.clone();
    for i in 0..moves.len() {
        if i % SPAN == 0 {
            let next = &moves[i..moves.len().min(i + SPAN)];
            for v in 0..=s.seats.len() {
                let (seen, _) = foresee(&s, v, next)?;
                together(s.clone(), hide_from(&s, v, &seen, false, r), v, next)?;
            }
        }
        s.apply(moves[i]).map_err(|e| e.to_string())?;
        if s.hash() != hashes[i] { return Err(format!("another position the second time after move {}", i + 1)) }
    }
    Ok(moves.len())
}

// ---------- the table

/// One line for each effect and each piece: `fired` is `case`, `made` or `hand` for the kind of start, `part` for something that fires with one of its parts, or `no`.
const TABLE: &str = "rules/fires.csv";
/// Why a piece does not fire: `card,effect,reason`, written by whoever has looked at it.
const WHY: &str = "rules/fires_why.csv";
const HEAD: &str = "card,effect,kind,word,fired,start,moves,shows";
fn root(f: &str) -> String { format!("{}/{f}", env!("CARGO_MANIFEST_DIR")) }
/// Whether a row fires: itself, or if it is a group with one of its parts. An answer is no part: it says that one may decline, not that something happens.
fn fired(rows: &[Row], n: usize) -> Option<String> {
    let r = &rows[n];
    if let Some(w) = &r.fired { return Some(if BY_HAND.iter().any(|h| h.0 == r.card && h.2 == w.start) { "hand" } else if w.start.contains('|') { "made" } else { "case" }.into()) }
    let part = rows.iter().find(|x| r.site.group && x.site.answer.is_none() && x.fired.is_some() && x.card == r.card && x.site.path.strip_prefix(r.site.path.as_str()).is_some_and(|t| t.starts_with('.')))?;
    Some(format!("part {}", part.site.path))
}
fn cell(t: &str) -> String { if t.contains([',', '"']) { format!("\"{}\"", t.replace('"', "\"\"")) } else { t.into() } }
fn reasons() -> BTreeMap<(String, String), String> { std::fs::read_to_string(root(WHY)).map_or(BTreeMap::new(), |t| csv(&t).into_iter().skip(1).map(|r| ((r[0].clone(), r[1].clone()), r[2].clone())).collect()) }
pub fn write(rows: &[Vec<Row>]) -> String {
    let (mut out, why) = (format!("{HEAD}\n"), reasons());
    for l in rows { for (n, r) in l.iter().enumerate() {
        let how = fired(l, n);
        let (start, moves, shows) = match (&r.fired, &how) {
            (Some(w), _) => (w.start.clone(), w.moves.iter().map(usize::to_string).collect::<Vec<_>>().join(" "), w.shows.clone()),
            (None, Some(part)) => (String::new(), String::new(), part.clone()),
            (None, None) => (String::new(), String::new(), why.get(&(r.card.clone(), r.site.path.clone())).cloned().unwrap_or("NOT LOOKED AT".into())),
        };
        let how = how.unwrap_or("no".into());
        let l = [&r.card, &r.site.path, r.site.kind, &r.site.word, how.split(' ').next().unwrap(), &start, &moves, &shows].map(cell);
        out += &(l.join(",") + "\n");
    } }
    out
}
/// The rows of the table as they stand in the file.
pub fn lines() -> Vec<Vec<String>> { std::fs::read_to_string(root(TABLE)).map_or(vec![], |t| csv(&t).into_iter().skip(1).collect()) }
pub fn witnesses() -> BTreeMap<(String, String), Witness> {
    lines().into_iter().filter(|r| ["case", "made", "hand"].contains(&r[4].as_str())).map(|r| ((r[0].clone(), r[1].clone()), Witness { start: r[5].clone(), moves: r[6].split_whitespace().map(|x| x.parse().unwrap()).collect(), shows: r[7].clone() })).collect()
}
/// The numbers of the table: rows, and how many of them fired and how, for the effects and for the pieces inside them.
fn sum(rows: &[Vec<Row>]) -> String {
    let mut n: BTreeMap<(bool, &str), [usize; 5]> = BTreeMap::new();
    for l in rows { for (i, r) in l.iter().enumerate() {
        let how = fired(l, i).unwrap_or("no".into());
        let k = ["case", "made", "hand", "part", "no"].iter().position(|h| how.starts_with(h)).unwrap();
        n.entry((!["ability", "keyword", "name", "side", "mode", "half", "given"].contains(&r.site.kind), r.site.kind)).or_default()[k] += 1;
    } }
    let line = |what: &str, k: [usize; 5]| format!("{what:12} {:6} {:6} {:6} {:6} {:6} {:6}\n", k.iter().sum::<usize>(), k[0], k[1], k[2], k[3], k[4]);
    let mut out = format!("{:12} {:>6} {:>6} {:>6} {:>6} {:>6} {:>6}\n", "", "rows", "case", "made", "hand", "parts", "no");
    for inner in [false, true] {
        let mut all = [0; 5];
        for ((_, kind), k) in n.iter().filter(|x| x.0.0 == inner) { out += &line(kind, *k); for i in 0..5 { all[i] += k[i] } }
        out += &line(if inner { "PIECES" } else { "EFFECTS" }, all);
    }
    out
}

// ---------- mistakes made on purpose

/// Entries broken in memory, to see what this check can find: the card, what is wrong with it, the words in the packet file and what stands there instead.
pub const PLANTED: &[(&str, &str, &str, &str)] = &[
    ("GD01-001", "a condition that never holds", "[Other])), []), 2)", "[Other])), []), 12)"),
    ("GD01-078", "the wrong side as target", "(Enemy, Battle, [])", "(Your, Battle, [])"),
    ("GD01-100", "an amount of 0", "Draw(N(2))", "Draw(N(0))"),
    ("GD05-060", "the wrong trigger", "On(Deployed, This)", "On(Destroyed, This)"),
    ("GD01-105", "a duration that is over at once", "[Ap(2)], Turn", "[Ap(2)], Battle"),
    ("GD01-119", "a filter that no card fits", "[LvMax(4)]", "[LvMax(4), LvMin(5)]"),
    ("GD01-069", "a cost that nobody can pay", "cost: [Resources(1)]", "cost: [Resources(20)]"),
    ("ST04-012", "a choice that does nothing", "[DeployTokens(\"T-009\", N(1), false)]", "[DeployTokens(\"T-009\", N(0), false)]"),
    ("GD01-003", "a part under the wrong word: if not, in place of if so", "IfYouDo(", "IfNot("),
    ("GD01-118", "an instruction is missing", ", Then([Discard(N(1))])", ""),
    ("GD02-014", "the wrong amount, but not 0", "[Ap(1)]", "[Ap(2)]"),
    ("GD01-069", "once per turn is missing", "once: true, ", ""),
    ("GD01-119", "a filter that lets too much through", "[LvMax(4)]", "[LvMax(5)]"),
    ("GD01-078", "a filter that lets too little through", "(Enemy, Battle, [])", "(Enemy, Battle, [LvMax(3)])"),
    ("GD01-119", "a duration that is shorter than it should be", "[Ap(-2)], Turn", "[Ap(-2)], Battle"),
];
/// The card with other words in its entry, past the loader, so that this check stands alone.
pub fn twisted(card: &str, from: &str, to: &str) -> CardDef {
    let whole = ron_options().to_string(cards().into_iter().find(|c| c.number == card).unwrap()).unwrap();
    let (from, to) = (from.replace(", ", ",").replace(": ", ":"), to.replace(", ", ",").replace(": ", ":"));
    assert!(whole.contains(&from), "{card} has no {from}: {whole}");
    ron_options().from_str(&whole.replacen(&from, &to, 1)).unwrap()
}
/// What the loader says to such an entry when it reads it from the packet file.
pub fn refused(card: &str, from: &str, to: &str) -> Vec<String> {
    let read = |f: &str| std::fs::read_to_string(root(&format!("cards/{f}"))).unwrap();
    let mut files = vec![];
    for f in std::fs::read_dir(root("cards/sets")).unwrap() {
        let path = f.unwrap().path();
        let name = path.file_stem().unwrap().to_string_lossy().into_owned();
        if path.extension().is_none_or(|x| x != "ron") || name == "guests" { continue }
        let mut t = std::fs::read_to_string(&path).unwrap();
        if let Some(at) = t.find(&format!("\n    \"{card}\":")) {
            let end = at + 1 + t[at + 1..].find("\n    \"").unwrap_or(t.len() - at - 1);
            assert_eq!(t[at..end].matches(from).count().min(1), 1, "{card} has no {from}");
            t = format!("{}{}{}", &t[..at], t[at..end].replacen(from, to, 1), &t[end..]);
        }
        files.push((name, t));
    }
    files.sort();
    gundam::sets::Sets::build(&read("spec/cards.csv"), &read("sets/packets.csv"), &files).unwrap().mistakes()
}
/// What a broken entry gives away: what a new search finds no game for, and which games of the table no longer hold.
pub fn exposed(d: &CardDef, tries: (usize, usize)) -> [Vec<String>; 2] {
    let (rows, _) = search(d, tries, &BTreeMap::new());
    let quiet = (0..rows.len()).filter(|&n| fired(&rows, n).is_none()).map(|n| rows[n].site.path.clone()).collect();
    let was: BTreeSet<String> = lines().into_iter().filter(|l| l[0] == d.number).map(|l| l[1].clone()).collect();
    let is: BTreeSet<String> = rows.iter().map(|r| r.site.path.clone()).collect();
    let held = |path: &str, w: &Witness| catch_unwind(AssertUnwindSafe(|| again(d, path, w).is_ok())).unwrap_or(false);
    let mut lost: Vec<String> = witnesses().iter().filter(|(k, w)| k.0 == d.number && is.contains(&k.1) && !held(&k.1, w)).map(|(k, _)| k.1.clone()).collect();
    lost.extend(was.symmetric_difference(&is).map(|p| format!("another row {p}")));
    [quiet, lost]
}

const USAGE: &str = "gundam fires list                 how many effects the real cards have, by kind
gundam fires search [--cases N] [--made N] [--jobs N] [--fresh] [CARD...]   looks for a game for each one without a row that fires and writes rules/fires.csv
gundam fires check [--games N] [--jobs N] [CARD...]   plays every game of the table again and goes on from there to the end with the judge, N times
gundam fires show CARD EFFECT     such a game, move by move
gundam fires planted              entries broken on purpose, and whether this check sees it";
/// The command line: `gundam fires ...`.
#[allow(dead_code)]
pub fn run(args: &[String]) -> Result<(), String> {
    let (mut numbers, mut names, mut fresh) = (BTreeMap::from([("--cases", 400), ("--made", 4000), ("--jobs", 4), ("--games", 1)]), vec![], false);
    let mut it = args.iter().skip(1);
    while let Some(a) = it.next() {
        if a == "--fresh" { fresh = true } else if let Some(n) = numbers.get_mut(a.as_str()) { *n = it.next().and_then(|x| x.parse().ok()).ok_or(USAGE)? } else if a.starts_with("--") { return Err(USAGE.into()) } else { names.push(a.clone()) }
    }
    prepare();
    let all = cards();
    let mine: Vec<&CardDef> = all.iter().copied().filter(|c| names.is_empty() || names.contains(&c.number)).collect();
    match args.first().map(|a| a.as_str()) {
        Some("list") => { print!("{} cards\n{}", mine.len(), sum(&mine.iter().map(|d| sites(d).into_iter().map(|site| Row { card: d.number.clone(), site, fired: None }).collect()).collect::<Vec<_>>())); Ok(()) }
        Some("search") => {
            // Positions that cannot be, and pieces taken out where the engine counts on them, may panic; those of the real game are reported below.
            std::panic::set_hook(Box::new(|_| {}));
            let old = witnesses();
            let done = AtomicUsize::new(0);
            let out = each(&all, numbers["--jobs"], |d| {
                let new = mine.iter().any(|c| c.number == d.number);
                let known = old.iter().filter(|x| x.0.0 == d.number && !(fresh && new)).map(|x| (x.0.1.clone(), x.1.clone())).collect();
                let r = search(d, if new { (numbers["--cases"], numbers["--made"]) } else { (0, 0) }, &known);
                let k = done.fetch_add(1, Relaxed) + 1;
                if k % 100 == 0 { println!("{k} cards") }
                r
            });
            let (rows, wrong): (Vec<_>, Vec<_>) = out.into_iter().unzip();
            std::fs::write(root(TABLE), write(&rows)).map_err(|e| e.to_string())?;
            for w in wrong.concat() { println!("WENT WRONG: {w}") }
            for l in &rows { for (n, r) in l.iter().enumerate() { if fired(l, n).is_none() { println!("no: {} {} {} {}", r.card, r.site.path, r.site.kind, r.site.word) } } }
            print!("{}", sum(&rows));
            Ok(())
        }
        Some("check") => {
            let rows: Vec<((String, String), Witness)> = witnesses().into_iter().filter(|r| mine.iter().any(|c| c.number == r.0.0)).collect();
            let out = each(&rows, numbers["--jobs"], |((card, path), w)| catch_unwind(AssertUnwindSafe(|| {
                let d = all.iter().find(|c| c.number == *card).ok_or("no such card")?;
                let g = again(d, path, w)?;
                let mut r = Rng::new(seed(&w.start) ^ seed(path));
                let other = declined(d, path, &g);
                if path.ends_with('?') && other.is_none() { return Err(format!("{card} {path}: nobody can say no")) }
                (0..numbers["--games"]).flat_map(|_| std::iter::once(&g).chain(&other)).map(|g| judge(g, &mut r)).sum::<Result<usize, String>>().map_err(|e| format!("{card} {path}: the judge: {e}"))
            })).unwrap_or_else(|e| Err(format!("{card} {path}: {}", message(e)))));
            let bad: Vec<&String> = out.iter().filter_map(|r| r.as_ref().err()).collect();
            bad.iter().for_each(|e| println!("{e}"));
            let answers = rows.iter().filter(|r| r.0.1.ends_with('?')).count();
            println!("{} games of the table; {} played to the end, {} moves with the judge; {} rows failed", out.len(), (rows.len() + answers) * numbers["--games"], out.iter().flatten().sum::<usize>(), bad.len());
            if bad.is_empty() { Ok(()) } else { Err("not all of them hold".into()) }
        }
        Some("planted") => {
            std::panic::set_hook(Box::new(|_| {}));
            for l in each(PLANTED, numbers["--jobs"], |&(card, what, from, to)| {
                let [quiet, lost] = exposed(&twisted(card, from, to), (numbers["--cases"], numbers["--made"]));
                format!("{card}: {what}\n    no game found for: {}\n    games of the table that no longer hold: {}\n    the loader: {}", quiet.join(", "), lost.join(", "), refused(card, from, to).join("; "))
            }) { println!("{l}") }
            Ok(())
        }
        Some("show") if names.len() == 2 => {
            let d = all.iter().find(|c| c.number == names[0]).ok_or("no such card")?;
            let w = witnesses().remove(&(names[0].clone(), names[1].clone())).ok_or("no game for it in the table")?;
            println!("{}\nwithout it: {}", w.start, w.shows);
            let g = again(d, &names[1], &w)?;
            let s = g.states.last().unwrap();
            for l in s.log_for(s.seats.len()) { println!("  {l}") }
            Ok(())
        }
        _ => Err(USAGE.into()),
    }
}
