//! The judge's own books. It believes nothing that the engine writes about itself: from the actions, the texts of the cards and the lines of the log it keeps
//! for itself what is at work, what has still to come, and what has happened to which card. Then every line of the log needs a cause that the rules or a text
//! at work allow (`grounds`), and every cause has to bring its line (`owed`). What exactly a text does is not asked: only that it can do such a thing at all.
use crate::cards::*;
use crate::engine::*;
use crate::ledger::front;
use crate::observe::Ev;
use crate::rules::Switch;
use crate::state::*;
use std::collections::HashMap;

// ---- what a text can bring about

/// From every place (by its number) to which others a text can move cards, and which other lines it can bring.
#[derive(Clone, Copy, Debug, Default)]
struct Reach { moves: [u16; 12], marks: u32 }
const HURT: u32 = 1; const HEAL: u32 = 2; const REST: u32 = 4; const WAKE: u32 = 8; const FELL: u32 = 16; const MIX: u32 = 32; const LOOK: u32 = 64; const FIGHT: u32 = 128; const PAY: u32 = 256;
const HIT: u32 = 512; const SHOW: u32 = 1024; const GIVE: u32 = 2048; const LESS: u32 = 4096;
const ORDER: u32 = 8192; const CHANCE: u32 = 16384;
use Zone::{Base, Battle, Deck, Gone, Hand, Limbo, Outside, Removal, ResourceDeck, Resources, Shields, Trash};
fn bit(z: Zone) -> u16 { 1 << z as u16 }
/// Where a card may lie that a text names or chooses. What lies in a deck is only drawn, looked at or milled.
const OPEN: &[Zone] = &[Battle, Base, Resources, Trash, Hand, Removal, Limbo, Shields];
impl Reach {
    const ALL: Reach = Reach { moves: [u16::MAX; 12], marks: u32::MAX };
    fn go(&mut self, from: &[Zone], to: &[Zone]) { for f in from { for t in to { self.moves[*f as usize] |= bit(*t) } } }
    fn goes(&self, from: Zone, to: Zone) -> bool { self.moves[from as usize] & bit(to) != 0 }
}
/// Whether it takes HP away.
fn less(w: &Static) -> bool { matches!(w, Static::Hp(..=-1)) || matches!(w, Static::Has(_)) && format!("{w:?}").contains("Hp(-") }
/// Adds what these instructions can bring about; true if somebody else than the player of the effect may be asked in them.
fn reach(ops: &[Op], r: &mut Reach) -> bool {
    let mut others = false;
    for o in ops {
        let from = |w: &What| if matches!(w, What::This) { &OPEN[..3] } else { OPEN };
        match o {
            Op::Draw(_) => r.go(&[Deck], &[Hand]),
            Op::Discard(_) | Op::DiscardOf(..) | Op::DiscardRandom(..) => r.go(&[Hand], &[Trash]),
            Op::Shuffle => r.marks |= MIX,
            Op::Mill(..) => r.go(&[Deck], &[Trash]),
            Op::Peek(_) => r.marks |= LOOK,
            // The enemy card this battles can be a Shield (OQ-28).
            // What falls of its damage is asked by the HP (`Books::fall`).
            Op::Damage(..) | Op::DamageArea(..) => { r.marks |= HURT; r.go(&[Shields], &[Limbo]) }
            Op::DestroyArea(..) | Op::DestroyShields(..) => { r.marks |= FELL; r.go(&[Shields], &[Limbo]) }
            Op::DamagePlayer(..) => r.marks |= HIT,
            Op::Recover(..) => r.marks |= HEAL,
            Op::Rest(_) => r.marks |= REST,
            Op::Ready(_) => r.marks |= WAKE,
            Op::Destroy(_) => r.marks |= FELL,
            Op::Exile(w) => r.go(from(w), &[Removal]),
            Op::ToHand(w) => r.go(from(w), &[Hand]),
            Op::ToDeckBottom(w) | Op::ToDeckTop(w) => r.go(from(w), &[Deck]),
            Op::ShuffleIn(w) => { r.marks |= MIX; r.go(from(w), &[Deck]) }
            Op::Give(_, l, _) if l.iter().any(less) => r.marks |= GIVE | LESS,
            Op::Give(..) | Op::PassDamage(..) | Op::GuardArea(..) | Op::ReduceArea(..) | Op::CopyKeywords(..) | Op::ForTurn(_) => r.marks |= GIVE,
            Op::ShieldsToHand(_) => r.go(&[Shields], &[Hand]),
            Op::Deploy(w) | Op::DeployRested(w) => r.go(from(w), &[Battle, Base]),
            Op::DeployPaying(w) => { r.marks |= PAY; r.go(from(w), &[Battle, Base]) }
            Op::DeployAsUnit(..) => r.go(OPEN, &[Battle]),
            Op::DeployTokens(..) | Op::DeployTokenList(..) | Op::DeployCopy(..) | Op::DeployExBase => r.go(&[Outside], &[Battle, Base]),
            Op::PlaceExResources(_) | Op::PlaceExRested(_) => r.go(&[Outside], &[Resources]),
            Op::PlaceResources(_) | Op::PlaceRested(_) => r.go(&[ResourceDeck], &[Resources]),
            Op::Look(_, take, back) => {
                r.marks |= LOOK | SHOW;
                r.go(&[Deck], &[Deck]);
                match take { Take::Nothing => {} Take::Hand(..) | Take::Just(..) => r.go(&[Deck], &[Hand]), Take::Deploy(..) => r.go(&[Deck], &[Battle, Base]), Take::Pair(_) => r.go(&[Deck], &[Battle]), Take::Top(..) => {} }
                match back { Back::Trash | Back::TopOrTrash => r.go(&[Deck], &[Trash]), Back::HandOrTrash => r.go(&[Deck], &[Hand, Trash]), Back::AnyOrder | Back::OneOnTopAnyOrder => r.marks |= ORDER, Back::Random | Back::OneOnTop => r.marks |= CHANCE, Back::TopOrBottom => {} }
            }
            Op::LookTake(..) => { r.marks |= LOOK | SHOW | ORDER; r.go(&[Deck], &[Deck, Hand]) }
            Op::Pair(..) => r.go(OPEN, &[Battle]),
            Op::Battle(..) => r.marks |= FIGHT | HURT,
            Op::Retarget(_) => r.marks |= FIGHT,
            // The text of another card.
            Op::ActivateMain(_) | Op::ActivateAction(_) => { *r = Reach::ALL; others = true }
            Op::Pay(_) => r.marks |= PAY,
            Op::Reveal(_) => r.marks |= SHOW,
            Op::EachChoose(..) | Op::Each(..) | Op::AnyMay(..) | Op::Owners(..) => others = true,
            Op::Choose(..) | Op::ChooseNumber(_) | Op::ChoosePlayer(..) | Op::ChooseEach(..) | Op::ChooseFrom(..) | Op::ChooseUpTo(..) | Op::ChooseJust(..) | Op::Modes(_) | Op::May(_) | Op::Times(..) | Op::If(..) | Op::IfElse(..) => {}
        }
        for l in o.inner() { others |= reach(l, r) }
    }
    others
}
/// Whether the first part of a text can be carried out whatever lies on the table, and does something: it needs no target (10-2-2), and it draws, looks,
/// mills or brings tokens. Nobody plays on without a deck (11-2-1-2), and there is always room for a token, for a Unit makes way (11-4-2).
pub(crate) fn sure(text: &[Part]) -> bool {
    let Some(Part::Do(l)) = text.first() else { return false };
    let some = |n: &Num| matches!(n, Num::N(1..));
    let does = |o: &Op| match o { Op::Draw(n) | Op::DeployTokens(_, n, _) => some(n), Op::Mill(Who::You, n) => some(n), Op::DeployTokenList(..) | Op::Look(..) | Op::LookTake(..) => true, _ => false };
    let free = |o: &Op| does(o) || matches!(o, Op::Discard(_) | Op::Shuffle | Op::PlaceResources(_) | Op::PlaceRested(_) | Op::PlaceExResources(_) | Op::PlaceExRested(_) | Op::DamagePlayer(..));
    l.first().is_some_and(does) && l.iter().all(free)
}

// ---- the price of a card

/// Lv. and cost of playing a card, worked out from its text and not by `State::price_of`: printed, changed by what it says about itself where it lies.
pub(crate) fn price(s: &State, a: &Action) -> Option<(i32, i32)> {
    if let Act::PlayFor(o, _) = a.act { let n = s.def(s.get(o)?).abilities.iter().find_map(|x| if let When::PlayAsFor(_, n) = x.on { Some(n) } else { None }).unwrap_or(0); return Some((n, n)) }
    let (Act::Play(o) | Act::Pair(o, _)) = a.act else { return None };
    let on = if let Act::Pair(_, u) = a.act { s.get(u) } else { None };
    let c = s.get(o)?;
    let (mut lv, mut n) = (s.def(c).lv.unwrap_or(0), s.def(c).cost.unwrap_or(0));
    let place = match s.cards[c].zone { Hand => Some(At::Hand), Trash => Some(At::Trash), _ => None };
    let x = Ctx::new(a.player, o, o, Source::Ability);
    let many = |m: &Num| { let mut i = 0; while s.holds(&x, &Cond::AtLeast(m.clone(), i + 1)) { i += 1 } i };
    let under = |f: &[Filter]| on.is_some_and(|u| f.iter().all(|f| s.passes(u, f, a.player, None)));
    let mut instead = None;
    for y in s.def(c).abilities.iter().filter(|y| place.is_some() && y.from == place && y.cond.as_ref().is_none_or(|k| s.holds(&x, k))) {
        let When::Always(_, l) = &y.on else { continue };
        for t in l { match t {
            Static::Cost(k) => n += k,
            Static::CostBy(k, m) => n += k * many(m),
            Static::CostOn(f, k) if under(f) => n += k,
            Static::Lv(k) => lv += k,
            Static::LvBy(k, m) => lv += k * many(m),
            Static::CostOnIs(f, k) if under(f) => instead = Some((None, *k)),
            Static::PlayAs(k) => instead = Some((Some(*k), *k)),
            _ => {}
        } }
    }
    // Nothing else changes the cost of a card with one of these two.
    if let Some((l, k)) = instead { (lv, n) = (l.unwrap_or(lv), k) }
    Some((lv.max(0), n.max(0)))
}

// ---- the books

/// A text at work: whose effect it is, what it can bring about, and whether others are asked in it as well.
#[derive(Clone, Debug)]
struct Work { player: Player, reach: Reach, others: bool }
/// What is about to happen to several cards at once: whether they are destroyed or rested, and which. `owed`: whether it is for this list to say so if it never comes.
#[derive(Clone, Debug)]
struct Batch { falls: bool, cards: Sets, owed: bool }
/// Faces in order, and all that a line may name: which of several cards something else has taken the place of is not in the log.
type Sets = Vec<Vec<usize>>;
/// What has to come before anything else begins.
#[derive(Clone, Debug, PartialEq)]
enum Due {
    /// The price of a card or an effect: Resources; so many cards rested, destroyed or removed from the trash, and which, as soon as they are chosen;
    /// a card discarded, which one likewise; the card under its deck. For a destruction the card itself stands apart if it falls with the others.
    Pay(Player, usize), Rest(Player, usize, Sets), Destroy(Player, usize, Option<usize>, Sets), Exile(Player, usize, Sets), Discard(Player, Option<usize>), Bottom(Player, usize),
    /// The card that is played arrives there.
    Comes(Player, usize, Zone),
    /// An effect of this card triggers, for its event was there.
    Answer(Player, usize, Place),
}
impl Due {
    fn player(&self) -> Player { match *self { Due::Pay(p, _) | Due::Rest(p, ..) | Due::Destroy(p, ..) | Due::Discard(p, _) | Due::Exile(p, ..) | Due::Bottom(p, _) | Due::Comes(p, ..) | Due::Answer(p, ..) => p } }
    /// The cards it is about.
    fn about(&self) -> &[usize] {
        match self { Due::Bottom(_, c) | Due::Comes(_, c, _) | Due::Answer(_, c, _) | Due::Discard(_, Some(c)) => std::slice::from_ref(c), Due::Rest(_, _, l) | Due::Destroy(_, _, _, l) | Due::Exile(_, _, l) => l.first().map_or(&[], |x| x), _ => &[] }
    }
    fn price(&self) -> bool { !matches!(self, Due::Comes(..) | Due::Answer(..)) }
    /// The question about it, if there can be one.
    fn why(&self) -> Option<Why> {
        match self {
            Due::Pay(..) => Some(Why::ExForCost), Due::Discard(_, None) => Some(Why::Discard), Due::Bottom(..) => Some(Why::OrderCards),
            Due::Rest(_, _, l) | Due::Destroy(_, _, _, l) if l.is_empty() => Some(Why::Target), Due::Exile(_, _, l) if l.is_empty() => Some(Why::Development), _ => None,
        }
    }
}
/// The face of an event, who has the card and which Pilot lies under it, if there is no doubt.
type Whose = Option<(Player, Option<usize>)>;
/// What has been written down since the last moment at which nothing was left over: somebody could act freely, or a step began, which waits for every effect (7-1-3, 8-5-4).
#[derive(Clone, Debug, Default)]
pub(crate) struct Books {
    /// Whether there was such a moment. Before it nobody knows what is at work.
    known: bool,
    works: Vec<Work>, dues: Vec<Due>,
    /// Whether a text at work can have given something for a time in the last action.
    gave: bool,
    /// The cards between two places, and where they come from.
    limbo: Vec<(Player, usize, Zone)>,
    /// What is about to happen to several cards at once, while somebody is asked what happens in its place.
    batch: Option<Batch>,
    /// Something has taken the place of a rest or a destruction of which nobody can say here what is left.
    loose: bool,
    /// Something is at work whose text nobody can read here.
    unread: bool,
    /// The card whose effect somebody has activated, and the price of that effect; and whether there may be too few left to pay it, for somebody has fallen by the rules
    /// in the middle of it (11-1-2) or a text that nobody can follow here has taken the place of something.
    payer: Option<(Obj, Vec<Cost>)>, thin: bool,
    /// The cards that the last answer has chosen for a price.
    chosen: Vec<Obj>,
    /// How often each card has fallen by the rules alone in this action.
    fallen: HashMap<usize, usize>,
    /// Whether the last destruction was by damage, or one that a text or a price brings about; both if either can be.
    by: (bool, bool),
    /// The same for each line of this action that tells of a destruction; and for each that brings Pilots, whether one of them is linked.
    ways: HashMap<usize, (bool, bool)>, bonds: HashMap<usize, bool>,
    /// The Pilot that is played, and the Unit it was played for.
    under: Option<(Cid, Obj)>,
    /// What a line has shown to be wrong about something owed.
    wrong: Option<String>,
    /// How often a card was named by an event of a kind (`usize::MAX`: nobody can say which card), and how often an effect of it has triggered.
    events: HashMap<(On, usize), usize>, told: HashMap<(usize, Place), usize>,
}
/// The face of a card in any of its lives.
pub(crate) fn def_of(s: &State, o: Obj) -> usize { s.cards[s.objs[o.0 as usize]].def }
fn free(s: &State) -> bool { s.started && s.ask.as_ref().is_some_and(|k| matches!(k.why, Why::Main | Why::Action)) }
fn is_play(a: &Action) -> bool { matches!(a.act, Act::Play(_) | Act::Pair(..) | Act::PlayFor(..)) }
fn after<T: PartialEq>(l: &mut Vec<T>, x: &T) -> bool { match l.iter().position(|y| y == x) { Some(i) => { l.remove(i); true } None => false } }
pub(crate) type Said = Vec<(&'static str, String)>;

impl Books {
    fn clean(&mut self) { *self = Books { known: true, under: self.under, ..Default::default() } }
    /// How this line destroys, and whether it links a Unit with its Pilot, if that is known.
    pub(crate) fn way(&self, i: usize) -> Option<(bool, bool)> { self.ways.get(&i).copied() }
    pub(crate) fn bond(&self, i: usize) -> Option<bool> { self.bonds.get(&i).copied() }
    /// Nothing may be left over.
    fn settle(&self, s: &State, said: &mut Said) {
        self.forgotten(s, said);
        if let Some(d) = self.dues.iter().find(|d| self.owed(s, d)) { said.push(("owed", format!("{d:?} has not come when everything is over: {}", names(s, d.about())))) }
    }
    /// The first part of a price that is still open.
    fn unpaid(&self, s: &State) -> Option<&Due> { self.dues.iter().find(|d| d.price() && self.owed(s, d)) }
    /// Whether this has to come: its player is there, somebody is left who can do it, and it is certain that something is left to be done.
    fn owed(&self, s: &State, d: &Due) -> bool {
        s.order.contains(&s.side(d.player())) && self.fewer(s, d) != Some(0) && !matches!(d, Due::Rest(_, _, l) | Due::Destroy(_, _, _, l) if l.iter().any(|x| x.is_empty()))
    }
    /// How many cards can still be chosen for this part of a price, if there are not enough any more (`thin`).
    fn fewer(&self, s: &State, d: &Due) -> Option<usize> {
        let (Due::Rest(p, n, l) | Due::Destroy(p, n, _, l)) = d else { return None };
        let (o, cost) = self.payer.as_ref().filter(|_| self.thin && l.is_empty())?;
        let (side, fits, rests) = cost.iter().find_map(|c| match (c, d) { (Cost::Rest(_, side, f), Due::Rest(..)) => Some((side, f, true)), (Cost::Destroy(_, side, f) | Cost::DestroyUnlike(_, side, f), Due::Destroy(..)) => Some((side, f, false)), _ => None })?;
        let sel = Sel(*side, At::Battle, fits.clone());
        Some(s.field().into_iter().filter(|&c| !(rests && s.cards[c].rested) && s.fits(c, &sel, *p, Some(*o))).count()).filter(|k| k < n)
    }
    /// The card that has to pay leaves the field in the middle of the price, with the last of these lines (11-1-2) or `next`, the card that goes after it. Nobody waits any more for what it should have done itself.
    /// Of several copies all that leave in this action have to have gone by now, or nobody can say that it is this one.
    fn pays_no_more(&mut self, b: &State, s: &State, told: &[Ev], next: Option<usize>) {
        let Some((o, cost)) = self.payer.as_ref().filter(|x| s.on_field(x.0).is_none()) else { return };
        let f = front(s, def_of(s, *o));
        let gone = b.field().into_iter().filter(|&c| front(b, b.cards[c].def) == f && s.on_field(b.cards[c].obj).is_none()).count();
        let named: usize = told.iter().map(|e| if let Ev::Move { cards, from: Battle | Base, .. } = e { cards.iter().filter(|c| front(s, c.0) == f).count() } else { 0 }).sum();
        if next.is_some_and(|x| x != f) || named + usize::from(next.is_some()) < gone { return }
        let rests = cost.contains(&Cost::RestThis);
        self.dues.retain(|d| match d { Due::Rest(_, 1, l) => !rests || !l.contains(&vec![f]), Due::Destroy(_, 0, ..) | Due::Bottom(..) => false, _ => true });
        for d in &mut self.dues { if let Due::Destroy(_, _, itself, _) = d { *itself = None } }
    }
    /// After the answer about one card, the same still happens to all the others.
    fn forgotten(&self, s: &State, said: &mut Said) {
        if let Some(x) = self.batch.as_ref().filter(|x| x.owed && s.outcome.is_none() && x.cards.iter().all(|l| !l.is_empty())) { said.push(("owed", format!("nothing has happened to {}", names(s, &x.cards[0])))) }
    }
    fn work(&mut self, player: Player, text: &[Part]) {
        let (mut reach_, mut others) = (Reach::default(), false);
        for p in text { others |= reach(p.ops(), &mut reach_) }
        self.works.push(Work { player, reach: reach_, others })
    }
    /// Whether something can have been given for a time in the last action, also by a text that is forgotten by now.
    pub(crate) fn gave(&self) -> bool { self.gave }
    fn can(&self, m: u32) -> bool { self.works.iter().any(|w| w.reach.marks & m != 0) }
    /// What an action sets in motion: its price, and the text or the card that follows.
    fn open(&mut self, b: &State, a: &Action) {
        let (p, face) = (a.player, |o: Obj| front(b, def_of(b, o)));
        match a.act {
            Act::Play(o) | Act::Pair(o, _) | Act::PlayFor(o, _) => {
                let (d, f) = (&b.defs[def_of(b, o)], face(o));
                let as_for = d.abilities.iter().any(|x| matches!(x.on, When::PlayAsFor(..)));
                if let Act::PlayFor(_, x) = a.act { self.dues.push(if as_for { Due::Discard(p, Some(face(x))) } else { Due::Destroy(p, 1, None, vec![vec![face(x)]]) }) }
                if let Some((_, n @ 1..)) = price(b, a) { self.dues.push(Due::Pay(p, n as usize)) }
                self.under = if let Act::Pair(_, u) = a.act { b.get(o).map(|c| (c, u)) } else { None };
                match (d.kind, self.under) {
                    (_, Some(_)) => self.dues.push(Due::Comes(p, f, Battle)),
                    (Kind::Command, _) => { let text: Vec<Part> = d.abilities.iter().filter(|x| matches!(x.on, When::Main | When::Action | When::MainAction | When::AfterCommand)).flat_map(|x| x.text.clone()).collect(); self.work(p, &text) }
                    (Kind::Base, _) => self.dues.push(Due::Comes(p, f, Base)),
                    _ => self.dues.push(Due::Comes(p, f, Battle)),
                }
            }
            Act::Activate(o, i) => {
                let (f, x) = (face(o), b.usable(b.get(o).unwrap()).swap_remove(i).1);
                let some = x.cost.iter().any(|c| matches!(c, Cost::Destroy(..) | Cost::DestroyUnlike(..)));
                for c in &x.cost {
                    self.dues.push(match c {
                        Cost::Resources(n) => Due::Pay(p, *n as usize),
                        Cost::RestThis => Due::Rest(p, 1, vec![vec![f]]),
                        Cost::DiscardThis => Due::Discard(p, Some(f)),
                        Cost::DestroyThis if some => continue,
                        Cost::DestroyThis => Due::Destroy(p, 0, Some(f), vec![vec![f]]),
                        Cost::Discard(_) => Due::Discard(p, None),
                        Cost::Destroy(n, ..) | Cost::DestroyUnlike(n, ..) => Due::Destroy(p, *n as usize, x.cost.contains(&Cost::DestroyThis).then_some(f), vec![]),
                        Cost::Exile(n, _) => Due::Exile(p, *n as usize, vec![]),
                        Cost::Rest(n, ..) => Due::Rest(p, *n as usize, vec![]),
                        Cost::BottomThis => Due::Bottom(p, f),
                    })
                }
                self.work(p, &x.text);
                self.payer = Some((o, x.cost))
            }
            _ => {}
        }
    }
    /// The last card of a price is chosen, so it is known now what has to go for it; and somebody is asked about one of several cards to which the same is about to happen.
    fn answered(&mut self, b: &State, a: &Action, said: &mut Said) {
        let (Act::Pick(o), Some(k), Some(top)) = (a.act, &b.ask, b.stack.last()) else { return };
        let faces = |l: &[Obj]| { let mut f: Vec<usize> = l.iter().map(|&o| front(b, def_of(b, o))).collect(); f.sort(); f };
        if let (Why::Replace, Task::Event { would, cards, .. }) = (k.why, top) {
            let falls = *would == Would::BeDestroyed;
            let l: Vec<Obj> = cards.iter().map(|d| d.obj).filter(|&o| b.on_field(o).is_some_and(|c| falls || !b.cards[c].rested)).collect();
            if !l.is_empty() { self.batch = Some(Batch { falls, cards: vec![faces(&l)], owed: true }) }
        }
        let Opt::Card(o) = o else { return };
        // That it is rested at all is asked by `Course::blocks`.
        if k.why == Why::Block { self.batch = Some(Batch { falls: false, cards: vec![faces(&[o])], owed: false }) }
        let mut l: Vec<Obj> = k.picked.iter().filter_map(|x| if let Opt::Card(o) = x { Some(*o) } else { None }).chain([o]).collect();
        if l.len() < k.max { return }
        // The first of the parts that this can be the answer for.
        let k = self.dues.iter().position(|d| d.player() == a.player && match (d, top) {
            (Due::Rest(_, _, l), Task::Price { cost: Cost::Rest(..), .. }) | (Due::Exile(_, _, l), Task::Price { cost: Cost::Exile(..), .. }) | (Due::Destroy(_, _, _, l), Task::DestroyFor { .. }) => l.is_empty(),
            (Due::Discard(_, l), Task::DiscardFor { .. }) => l.is_none(),
            _ => false,
        });
        let few = k.and_then(|k| self.fewer(b, &self.dues[k]));
        match top {
            Task::Price { .. } | Task::DiscardFor { .. } => {}
            Task::DestroyFor { this, n, picked, too, .. } if picked.len() + l.len() == few.unwrap_or(*n as usize) => l = picked.iter().copied().chain(l).chain(too.then_some(*this).filter(|&o| b.on_field(o).is_some())).collect(),
            _ => return,
        }
        let f = faces(&l);
        let due = k.map(|k| &mut self.dues[k]);
        match due {
            Some(d @ (Due::Rest(..) | Due::Exile(..) | Due::Destroy(..))) => {
                let itself = matches!(d, Due::Destroy(_, _, Some(_), _));
                if let Due::Rest(_, n, l) | Due::Exile(_, n, l) | Due::Destroy(_, n, _, l) = d {
                    let n = few.unwrap_or(*n) + usize::from(itself);
                    if f.len() != n { said.push(("owed", format!("{} cards are chosen for a price of {n}", f.len()))) }
                    *l = vec![f]
                }
            }
            Some(Due::Discard(_, l)) => *l = Some(f[0]),
            _ => return,
        }
        self.chosen = l;
    }
    /// Goes through the lines of an action. Every line has a cause, or it is named here.
    pub(crate) fn walk(&mut self, b: &State, s: &State, a: &Action, new: &[Ev]) -> Said {
        let mut said = vec![];
        if free(b) { self.clean(); self.under = None; if a.act != Act::Concede { self.open(b, a) } }
        (self.batch, self.chosen, self.fallen) = (None, vec![], HashMap::new());
        let (mut ways, mut bonds) = (HashMap::new(), HashMap::new());
        if self.known { self.answered(b, a, &mut said) }
        let mut gives = !self.known || self.can(GIVE);
        // `inner`: in a battle by an effect. Its battle end step comes when all is over that has been set off (8-5-4, OQ-23), also that of a battle inside another one.
        let (mut step, mut side, mut inner, mut fell) = (if b.started { b.step } else { Step::Setup }, b.active, b.battles.iter().filter(|x| x.by_effect).count(), vec![]);
        for (i, e) in new.iter().enumerate() {
            if let Ev::Step { step: x, side: y } = e {
                if *x == Step::Damage && i > 0 && matches!(new[i - 1], Ev::Battle { by_effect: true, .. }) { inner += 1; continue }
                // What has triggered before such a battle is still to come when it ends (OQ-46).
                if *x == Step::BattleEnd && inner > 0 { inner -= 1; continue }
                inner = 0;
                // Before the first step of the game nothing was written down.
                if self.known { self.settle(s, &mut said) }
                self.clean();
                (step, side) = (*x, *y);
                if *x == Step::Attack && i > 0 { self.count(b, s, a, new, i - 1, step, None) }
                continue;
            }
            if !self.known { continue }
            let (moves, under) = (matches!(e, Ev::Move { .. }), self.under);
            if !self.ground(b, s, a, new, i, (step, side, inner > 0), &mut fell) { said.push(("grounds", format!("nothing brings about {e:?}: {}", named(s, e)))) }
            if let Some(e) = self.wrong.take() { said.push(("owed", e)) }
            // A text that nobody can follow may take away the card that has to pay.
            if moves && self.loose { self.pays_no_more(b, s, &new[..=i], None) }
            if !moves { fell = if let Ev::Destroy { cards } = e { cards.iter().map(|&d| front(s, d)).collect() } else { vec![] } }
            if let Ev::Trigger { .. } = e { self.triggers(b, s, &new[..=i], &mut said); gives |= self.can(GIVE) }
            if let Ev::Use { .. } = e { gives |= self.can(GIVE) }
            // An attack has happened when its step begins.
            if !matches!(e, Ev::Battle { by_effect: false, .. }) { self.count(b, s, a, new, i, step, under) }
            if let Ev::Destroy { .. } = e { ways.insert(i, self.by); }
            if moves { let l = pairings(b, s, new, i, under); if !l.is_empty() { bonds.insert(i, l.iter().any(|x| x.2)); } }
        }
        (self.gave, self.ways, self.bonds) = (gives, ways, bonds);
        if s.outcome.is_some() || !s.started { return said }
        let fresh = s.mods.iter().any(|m| !b.mods.iter().any(|x| x.id == m.id)) || s.passes.iter().any(|m| !b.passes.iter().any(|x| x.id == m.id)) || s.guards.len() > b.guards.len() || s.standing.iter().any(|m| !b.standing.iter().any(|x| x.id == m.id));
        if fresh && !gives { said.push(("grounds", "nothing gives what lasts for a time".into())) }
        let replaced = s.ask.as_ref().is_some_and(|k| k.why == Why::Replace);
        if free(s) && self.known { self.settle(s, &mut said) } else if !replaced { self.forgotten(s, &mut said) }
        // The cards themselves, for two copies have one face.
        if !replaced && !self.loose && !new.iter().any(|e| matches!(e, Ev::Ready { .. }) || matches!(e, Ev::Trigger { place, .. } if crate::course::printed(s, place).is_some_and(|x| matches!(x.on, When::Instead(..))))) {
            let rests = matches!(b.stack.last(), Some(Task::Price { cost: Cost::Rest(..), .. }));
            if let Some(o) = self.chosen.iter().find(|&&o| if rests { s.on_field(o).is_some_and(|c| !s.cards[c].rested) } else { s.get(o).is_some() }) { said.push(("owed", format!("{} was chosen for the price and has not paid it", s.defs[def_of(s, *o)].number))) }
        }
        self.asks(s, &mut said);
        said
    }
    /// Whether the rules or a text at work allow this line here.
    #[allow(clippy::too_many_arguments)]
    fn ground(&mut self, b: &State, s: &State, a: &Action, new: &[Ev], i: usize, (step, side, inner): (Step, SideId, bool), fell: &mut Vec<usize>) -> bool {
        let why = b.ask.as_ref().map(|k| k.why).filter(|_| matches!(a.act, Act::Pick(_) | Act::Done));
        let picks = |o: Opt| if let Opt::Card(o) = o { Some(o) } else { None };
        // The cards of the answer.
        let chosen = || { let done = if let Act::Pick(o) = a.act { Some(o) } else { None }; b.ask.iter().flat_map(|k| k.picked.clone()).chain(done).filter_map(picks).collect::<Vec<Obj>>() };
        let on = |z: Zone| matches!(z, Battle | Base | Resources);
        match &new[i] {
            Ev::Move { player: p, cards, from, to } => {
                let (p, from, to, n) = (*p, *from, *to, cards.len());
                // With those who are out (`leaves`).
                if to == Gone { return true }
                let faces: Vec<usize> = cards.iter().map(|c| front(s, c.0)).collect();
                let mut whence = vec![];
                if from == Limbo { for &f in &faces { if let Some(k) = self.limbo.iter().position(|x| (x.0, x.1) == (p, f)) { whence.push(self.limbo.remove(k).2) } } }
                if to == Limbo { for &f in &faces { self.limbo.push((p, f, from)) } }
                let text = self.works.iter().any(|w| w.reach.goes(from, to) || to == Outside && on(from) && [Hand, Deck, Removal].iter().any(|&z| w.reach.goes(from, z)));
                let mine = s.side(p) == side;
                match (from, to) {
                    // One that somebody plays, or a Command from the trash whose effect another one activates (3-4-3).
                    (Hand | Trash, Limbo) => i == 1 && is_play(a) || from == Trash && n == 1 && text && s.defs[faces[0]].kind == Kind::Command,
                    // The number of Shields is asked by `damage`.
                    (Shields, Limbo) => step == Step::Damage || text,
                    (Limbo, Battle | Base) if n == 1 && after(&mut self.dues, &Due::Comes(p, faces[0], to)) => {
                        // A Pilot goes under the Unit named, as long as both are there afterwards.
                        if let Some((c, u)) = self.under.take() { if s.cards[c].unit.is_some_and(|x| s.obj(x) != u) && s.on_field(u).is_some() { self.wrong = Some("a Pilot goes under another Unit than the one named".into()) } }
                        true
                    }
                    // A Shield, a Command that is over, or a Pilot whose Unit is gone (OQ-39).
                    (Limbo, Trash) => {
                        // It was played for that Unit alone, and may come back from there under another one.
                        if n == 1 && self.under.is_some_and(|x| s.on_field(x.1).is_none()) && after(&mut self.dues, &Due::Comes(p, faces[0], Battle)) { self.under = None; return true }
                        text || whence.len() < n || whence.iter().zip(&faces).all(|(z, &f)| *z == Shields || s.defs[f].kind == Kind::Command && !self.dues.contains(&Due::Comes(p, f, Battle)))
                    }
                    // Several cards that were not shown to everybody go back at once: their owner knows how all of them lie if they have made the order, and nothing about it if chance has (4-1-6, 5-13-1).
                    (Deck, Deck) if n > 1 && cards.iter().any(|c| c.1 != ALL) => {
                        let told = cards.iter().filter(|c| c.1 >> p & 1 == 1).count();
                        text && (self.loose || told == n && self.can(ORDER) || told == 0 && self.can(CHANCE))
                    }
                    // `begin` counts them.
                    (Deck, Hand) if step == Step::Draw && mine => true,
                    (ResourceDeck, Resources) if step == Step::Resource && mine => true,
                    (Hand, Trash) => {
                        // The price comes before anything that the text discards.
                        let k = self.dues.iter().position(|d| matches!(d, Due::Discard(q, _) if *q == p));
                        if let Some(k) = k { let d = self.dues.remove(k); if d != Due::Discard(p, Some(faces[0])) || n != 1 { self.wrong = Some(format!("{} discarded for {d:?}: {}", names(s, &faces), names(s, d.about()))) } }
                        k.is_some() || step == Step::Hand && mine && why == Some(Why::Discard) || text
                    }
                    (Trash, Removal) => {
                        let k = self.dues.iter().position(|d| matches!(d, Due::Exile(q, ..) if *q == p));
                        if let Some(k) = k { let Due::Exile(_, _, l) = self.dues.remove(k) else { unreachable!() }; if !l.contains(&sorted(&faces)) { self.wrong = Some(format!("{} removed for a price: {l:?}", names(s, &faces))) } }
                        k.is_some() || why == Some(Why::Development) && p == a.player || text
                    }
                    (Battle, Deck | Outside) if self.dues.iter().any(|d| matches!(d, Due::Bottom(q, f) if *q == p && faces.contains(f))) => { self.dues.retain(|d| !matches!(d, Due::Bottom(..))); true }
                    (Battle | Base | Resources, Trash | Outside | ResourceDeck) => {
                        // Right after the line of its destruction, a Pilot with its Unit; an EX Resource right after it was used.
                        if !fell.is_empty() && faces.iter().all(|f| fell.contains(f) || s.defs[*f].as_pilot().is_some()) { if self.by.0 { self.pays_no_more(b, s, &new[..=i], None) } return true }
                        if from == Resources && i > 0 && matches!(new[i - 1], Ev::Pay { player, ex, .. } if player == p && ex == n) { return true }
                        // Those who make way for a seventh Unit (11-4-2), and a Base for the next one (11-5-2).
                        let way: Vec<usize> = if why == Some(Why::MakeRoom) { chosen().into_iter().filter_map(|o| b.get(o)).flat_map(|c| [Some(c), b.cards[c].pilot]).flatten().map(|c| front(b, b.cards[c].def)).collect() } else { vec![] };
                        if from == Battle && faces.iter().all(|f| way.contains(f)) { return true }
                        from == Base && matches!(new.get(i + 1), Some(Ev::Move { player, to: Base, .. }) if s.side(*player) == s.side(p)) || text
                    }
                    _ => text,
                }
            }
            Ev::Damage { battle, .. } => if *battle { inner || step == Step::Damage } else { self.can(HURT) },
            Ev::PlayerHit { battle, .. } => if *battle { step == Step::Damage } else { self.can(HIT) },
            Ev::Recover { .. } => self.can(HEAL),
            // That of a blocker is in the batch (`answered`).
            Ev::Rest { cards } => self.settles(s, false, cards) || self.loose || self.can(REST),
            Ev::Ready { .. } => step == Step::Active && matches!(new[..i].last(), Some(Ev::Step { step: Step::Active, .. })) || self.can(WAKE),
            Ev::Destroy { cards } => {
                let (due, text) = (self.settles(s, true, cards), self.loose || self.can(FELL));
                // What falls by the rules is counted together with all that has fallen like that before. No text destroys anything before its price has been paid.
                let alone = !due && (!text || !self.loose && self.unpaid(s).is_some());
                let slain = self.fall(b, s, new, i, cards, alone);
                self.by = (slain || due, due || text);
                self.thin |= slain && !due;
                due || text || slain
            }
            Ev::Shuffle { .. } => self.can(MIX),
            Ev::Look { .. } | Ev::Place { .. } => self.can(LOOK),
            Ev::Reveal { .. } => i == 0 && is_play(a) || self.can(SHOW),
            Ev::Use { player, card } => {
                if i == 0 && matches!(a.act, Act::Activate(..)) { return true }
                // A Burst that its player wants (13-2-5-1).
                let text = s.defs[*card].abilities.iter().find(|x| x.on == When::Burst).map(|x| x.text.clone());
                let ok = i == 0 && why == Some(Why::Burst) && a.act == Act::Pick(Opt::Yes) && *player == a.player && self.limbo.iter().any(|x| (x.0, x.1) == (*player, front(s, *card)));
                if let Some(t) = &text { self.work(*player, t) }
                ok && text.is_some()
            }
            Ev::Pay { player, normal, ex } => {
                if after(&mut self.dues, &Due::Pay(*player, normal + ex)) || self.can(PAY) { return true }
                // Not what it costs.
                let k = self.dues.iter().position(|d| matches!(d, Due::Pay(p, _) if p == player));
                if let Some(k) = k { self.wrong = Some(format!("{} Resources paid for {:?}", normal + ex, self.dues.remove(k))) }
                k.is_some()
            }
            Ev::Battle { by_effect, .. } => if *by_effect { self.can(FIGHT) } else { i == 0 && matches!(a.act, Act::Attack(..)) },
            // Other questions are asked about these.
            Ev::Trigger { .. } | Ev::Block { .. } | Ev::Pass { .. } | Ev::Concede { .. } | Ev::Defeat { .. } | Ev::End { .. } | Ev::Redraw { .. } | Ev::Step { .. } => true,
        }
    }
    /// Cards that are rested, or destroyed (`falls`), as one event: all that was chosen for a price, and all to which it was about to happen.
    fn settles(&mut self, s: &State, falls: bool, cards: &[usize]) -> bool {
        let faces = sorted(&cards.iter().map(|&d| front(s, d)).collect::<Vec<_>>());
        let batch = self.batch.as_ref().filter(|x| x.falls == falls).map(|x| x.cards.contains(&faces));
        // A part of which nothing may be left does not stand in the way of the next one.
        let due = self.dues.iter().position(|d| matches!((d, falls), (Due::Rest(_, _, l), false) | (Due::Destroy(_, _, _, l), true) if l.contains(&faces) || self.owed(s, d)));
        let meant = due.map(|k| matches!(&self.dues[k], Due::Rest(_, _, l) | Due::Destroy(_, _, _, l) if l.contains(&faces)));
        // After a text that nobody can follow it may be this text that did it, and not the price. What the price takes is still to come.
        if self.loose && batch == Some(true) && meant == Some(false) { self.batch = None; return false }
        // Anything else has no cause here, and what is open stays open.
        if (batch, meant) == (None, None) || batch == Some(false) || meant == Some(false) { return false }
        if batch.is_some() { self.batch = None }
        if let Some(k) = due { self.dues.remove(k); }
        true
    }
    /// Whether these cards fall by the rules alone (11-3-1): each has received as much damage as it had HP left when the action began, and not more HP than are printed on it
    /// and on its Pilot, if that is still there. The lines name faces, so of several copies those that have left are counted that needed least, against all the damage
    /// that the ones still there have not received.
    #[allow(clippy::too_many_arguments)]
    fn fall(&mut self, b: &State, s: &State, new: &[Ev], i: usize, cards: &[usize], alone: bool) -> bool {
        let mut l = sorted(&cards.iter().map(|&d| front(s, d)).collect::<Vec<_>>());
        let mut fallen = self.fallen.clone();
        for &f in &l { *fallen.entry(f).or_default() += 1 }
        if alone { self.fallen = fallen.clone() }
        l.dedup();
        let comes = |e: &Ev, f: usize| if let Ev::Move { cards, to: Battle | Base, .. } = e { cards.iter().filter(|c| front(s, c.0) == f && s.defs[c.0].as_pilot().is_none()).map(|c| s.defs[c.0].hp).collect() } else { vec![] };
        let dealt = |l: &[Ev], f: usize| l.iter().map(|e| if let Ev::Damage { cards, .. } = e { cards.iter().filter(|c| front(s, c.0) == f).map(|c| c.1).sum() } else { 0 }).sum::<i32>();
        let healed = |l: &[Ev], f: usize| l.iter().any(|e| matches!(e, Ev::Recover { cards, .. } if cards.iter().any(|&d| front(s, d) == f)));
        let enough = |f: usize| {
            let here: Vec<Cid> = b.field().into_iter().filter(|&c| front(b, b.cards[c].def) == f).collect();
            let hp = |c: Cid| {
                let left = |p: Cid| new[..i].iter().any(|e| matches!(e, Ev::Move { cards, from: Battle, .. } if cards.iter().any(|x| x.0 == b.cards[p].def)));
                b.def(c).hp + b.cards[c].pilot.filter(|&p| !left(p)).and_then(|p| b.def(p).as_pilot()).map_or(0, |p| p.3)
            };
            let fresh: Vec<i32> = new[..i].iter().flat_map(|e| comes(e, f)).collect();
            // One card alone: line by line.
            if let (&[c], true) = (&here[..], fresh.is_empty()) {
                let mut d = b.cards[c].damage;
                for e in &new[..i] {
                    match e {
                        Ev::Damage { cards, .. } => d += cards.iter().filter(|x| front(s, x.0) == f).map(|x| x.1).sum::<i32>(),
                        Ev::Recover { cards, n } if cards.iter().any(|&x| front(s, x) == f) => d = (d - n).max(0),
                        _ => {}
                    }
                }
                return d >= hp(c);
            }
            let stays = |c: Cid| s.cards[c].obj == b.cards[c].obj;
            let mut needs: Vec<i32> = here.iter().filter(|&&c| !stays(c)).map(|&c| (hp(c) - b.cards[c].damage).max(0)).chain(fresh).collect();
            needs.sort();
            let kept: i32 = if healed(new, f) || dealt(&new[i..], f) > 0 { 0 } else { here.iter().filter(|&&c| stays(c)).map(|&c| s.cards[c].damage - b.cards[c].damage).sum() };
            let k = fallen[&f];
            needs.len() >= k && needs[..k].iter().sum::<i32>() <= dealt(&new[..i], f) - kept
        };
        let takes = |s: &State| s.mods.iter().any(|m| less(&m.what)) || s.board().iter().any(|x| matches!(&x.2.on, When::Always(_, l) if l.iter().any(less)));
        l.iter().all(|&f| enough(f)) || self.can(LESS) || takes(b) || takes(s)
    }
    /// Something else happens in place of a rest or a destruction (Q417, Q418): one of the cards is spared, and the one that stands in for it goes the same way with the others,
    /// or it leaves in another way. Then nothing more happens to it, if it was one of them itself (10-1-9), and if it is the one that has to pay it does so no more.
    fn stands_in(&mut self, b: &State, s: &State, told: &[Ev], x: &Ability, f: usize) {
        let When::Instead(would, subject, _) = &x.on else { return };
        let falls = match would { Would::Lose => return, Would::BeDestroyed => true, _ => false };
        let itself = |o: &Op| if falls { *o == Op::Destroy(What::This) } else { *o == Op::Rest(What::This) };
        // These touch no other card on the field.
        let apart = |o: &Op| matches!(o, Op::Draw(_) | Op::Mill(..) | Op::Recover(..) | Op::ToHand(What::This) | Op::Exile(What::This) | Op::ToDeckBottom(What::This));
        let joins = match &x.text[..] { [Part::Do(l)] => match &l[..] { [o] if itself(o) => Some(true), [Op::If(_, l)] if l.len() == 1 && itself(&l[0]) => Some(true), l if l.iter().all(apart) => Some(false), _ => None }, _ => None };
        let away = joins == Some(false) && x.text.iter().flat_map(|p| p.ops()).any(|o| matches!(o, Op::ToHand(What::This) | Op::Exile(What::This) | Op::ToDeckBottom(What::This)));
        let copies = b.field().into_iter().filter(|&c| front(b, b.cards[c].def) == f).count();
        let part = self.dues.iter().position(|d| matches!((d, falls), (Due::Rest(_, _, l), false) | (Due::Destroy(_, _, _, l), true) if !l.is_empty()));
        // After a text that nobody can follow it may not have been the price at all. If somebody was asked, the cards are known, and then it was another event.
        let another = |k: &usize| self.batch.as_ref().is_some_and(|b| b.falls == falls && !matches!(&self.dues[*k], Due::Rest(_, _, l) | Due::Destroy(_, _, _, l) if l.contains(&b.cards[0])));
        let part = part.filter(|k| !(self.loose && another(k)));
        // Nobody can say here what such a text does. It has taken the place of the part of the price that was being paid; the others are still to come, by whoever is there then.
        let Some(joins) = joins else {
            (self.batch, self.loose, self.thin) = (None, true, true);
            if let Some(k) = part { self.dues.remove(k); }
            return;
        };
        // Whether it can spare itself, and whether it can spare others.
        let (own, others) = (!matches!(subject, Subject::Card(_, l) if l.contains(&Filter::Other)), *subject != Subject::This);
        let meant = |g: usize| match subject {
            Subject::This => g == f,
            Subject::Card(_, l) => l.iter().all(|y| match y { Filter::Is(Kind::Base) => s.defs[g].kind == Kind::Base, Filter::Is(Kind::Unit) => s.defs[g].kind != Kind::Base, _ => true }),
            _ => true,
        };
        let swap = |l: &mut Sets| {
            let mut out: Sets = vec![];
            for x in l.iter() {
                for (i, &g) in x.iter().enumerate().filter(|&(i, &g)| meant(g) && (i == 0 || x[i - 1] != g)) {
                    let mut y = x.clone();
                    y.remove(i);
                    if joins { y.push(f) }
                    let mut ways = if g == f && own { vec![y.clone()] } else { vec![] };
                    // It has saved another one, and is no longer among them itself; or it is a copy that never was.
                    if others && (g != f || copies > 1) {
                        let k = y.iter().position(|&z| away && z == f);
                        if k.is_none() || copies > x.iter().filter(|&&z| z == f).count() { ways.push(y.clone()) }
                        if let Some(k) = k { y.remove(k); ways.push(y) }
                    }
                    for y in ways { let y = sorted(&y); if !out.contains(&y) { out.push(y) } }
                }
            }
            if !out.is_empty() { *l = out }
            l.iter().all(|x| x.is_empty())
        };
        if self.batch.as_mut().is_some_and(|b| b.falls == falls && swap(&mut b.cards)) { self.batch = None }
        // If nobody was asked, that is not known.
        if let Some(k) = part { if let Due::Rest(_, _, l) | Due::Destroy(_, _, _, l) = &mut self.dues[k] { if swap(l) || self.loose { self.dues.remove(k); } } }
        if away { self.pays_no_more(b, s, told, Some(f)) }
    }
    /// An effect that nobody has activated is carried out: its text is at work now, and its event has to have named its card that often (10-1-6-2, 10-1-6-3).
    fn triggers(&mut self, b: &State, s: &State, told: &[Ev], said: &mut Said) {
        let Some(&Ev::Trigger { player, card, place }) = told.last() else { return };
        let f = front(s, card);
        after(&mut self.dues, &Due::Answer(player, f, place));
        let x = match place.what {
            Stands::Keyword(k) => {
                let mut r = Reach::default();
                match k { Keyword::Repair => r.marks |= HEAL, Keyword::Breach => { r.marks |= HURT; r.go(&[Shields], &[Limbo]) } _ => r = Reach::ALL }
                return self.works.push(Work { player, reach: r, others: false });
            }
            Stands::Text(_) => crate::course::printed(s, &place).cloned(),
            Stands::Passing => None,
        };
        let Some(x) = x else { self.unread = true; return self.works.push(Work { player, reach: Reach::ALL, others: true }) };
        self.work(player, &x.text);
        self.stands_in(b, s, told, &x, f);
        let When::On(on, Subject::This) = x.on else { return };
        let Some(kind) = plain(on) else { return };
        let n: usize = [f, usize::MAX].iter().filter_map(|&f| self.events.get(&(kind, f))).sum();
        let k = self.told.entry((f, place)).or_default();
        *k += 1;
        // One that is given may be given several times.
        let given = matches!(place.what, Stands::Text(i) if i >= s.defs[place.card].abilities.len());
        if n == 0 || !given && *k > n { said.push(("counts", format!("{:?} of {} comes {k} times, and its event was there {n} times", x.on, s.defs[card].number))) }
    }
    /// Writes down whom an event names, and which effects have to come of it because nothing can keep them from it (8-2-2, 10-1-6-1).
    #[allow(clippy::too_many_arguments)]
    fn count(&mut self, b: &State, s: &State, a: &Action, new: &[Ev], i: usize, step: Step, under: Option<(Cid, Obj)>) {
        let mut l: Vec<(On, usize, Whose)> = vec![];
        let own = |c: Cid| (b.cards[c].owner, b.cards[c].pilot.map(|p| b.cards[p].def));
        // Whose card of this face it is: all that lie on the field, or have come there in this action, belong to one player. The Pilot only if there is one such card.
        let whose = |d: usize| -> Whose {
            let f = front(s, d);
            let here: Vec<Cid> = b.field().into_iter().filter(|&c| front(b, b.cards[c].def) == f).collect();
            let came = new[..i].iter().filter_map(|e| if let Ev::Move { player, cards, to: Battle | Base, .. } = e { cards.iter().any(|c| front(s, c.0) == f).then_some(*player) } else { None });
            let moved = new[..i].iter().any(|e| matches!(e, Ev::Move { from: Battle, .. } | Ev::Move { to: Battle, .. }));
            let mut l: Vec<Player> = here.iter().map(|&c| b.cards[c].owner).chain(came).collect();
            l.sort(); l.dedup();
            (l.len() == 1).then(|| (l[0], if here.len() == 1 && !moved { own(here[0]).1 } else { None }))
        };
        let mut put = |on: &[On], d: usize, w: Whose| for &on in on { l.push((on, if d == usize::MAX { d } else { front(s, d) }, w)) };
        match &new[i] {
            Ev::Battle { attacker, target, by_effect: false } => {
                let (o, t) = if let Act::Attack(o, t) = a.act { (b.get(o), if let Target::Unit(u) = t { b.get(u) } else { None }) } else { (None, None) };
                put(&[On::Attacks, if target.is_err() { On::AttacksPlayer } else { On::AttacksUnit }], *attacker, o.map(own));
                if let Ok(d) = target { put(&[On::Attacked], *d, t.map(own)) }
            }
            Ev::Block { player, card } => put(&[On::Blocks], *card, whose(*card).filter(|w| w.0 == *player).or(Some((*player, None)))),
            Ev::Destroy { cards } => {
                // The lines that follow tell whose they were.
                let mut gone: Vec<(Player, usize)> = new[i + 1..].iter().map_while(|e| if let Ev::Move { player, cards, from: Battle | Base, to: Trash | Outside } = e { Some(cards.iter().map(|c| (*player, front(s, c.0)))) } else { None }).flatten().collect();
                for &d in cards {
                    let k = gone.iter().position(|x| x.1 == front(s, d));
                    let w = k.map(|k| gone.remove(k).0).map(|p| (p, whose(d).filter(|w| w.0 == p).and_then(|w| w.1)));
                    put(&[On::Destroyed], d, w);
                    if self.by.0 { put(&[On::DestroyedByDamage], d, None) }
                    if self.by.1 { put(&[On::DestroyedByEffect], d, None) }
                }
            }
            Ev::Damage { cards, battle } => for c in cards { put(&[On::Damaged, On::DamagedByEnemy], c.0, None); put(if *battle { &[On::DamagedInBattle][..] } else { &[On::DamagedByEffect, On::DamagedByEnemyEffect][..] }, c.0, None) },
            Ev::Recover { cards, .. } => for &d in cards { put(&[On::Recovered], d, whose(d)) },
            Ev::Rest { cards } => for &d in cards { put(&[On::RestedByEffect], d, whose(d)); put(&[On::RestedByEnemyEffect], d, None) },
            Ev::Ready { cards } => {
                // The first line of a turn is that of the rule.
                let rule = step == Step::Active && matches!(new[..i].last(), Some(Ev::Step { step: Step::Active, .. }));
                for &d in cards { put(&[On::SetActive], d, whose(d)); if !rule { put(&[On::SetActiveByEffect], d, whose(d)) } }
            }
            Ev::Move { player, cards, from, to } => {
                if matches!(to, Battle | Base) {
                    for c in cards.iter().filter(|c| s.defs[c.0].as_pilot().is_none()) { put(&[On::Deployed], c.0, Some((*player, None))) }
                    for (d, u, links) in pairings(b, s, new, i, under) {
                        let w = u.map(|_| (*player, Some(d)));
                        put(if links { &[On::Paired, On::Linked][..] } else { &[On::Paired][..] }, u.unwrap_or(usize::MAX), w);
                    }
                }
                if from.field() && matches!(to, Hand | Outside) { for c in cards { put(&[On::ReturnedToHand], c.0, None) } }
            }
            _ => {}
        }
        for (on, f, w) in l {
            *self.events.entry((on, f)).or_default() += 1;
            let Some((p, pilot)) = w else { continue };
            // Its own effects, and those that its Pilot gives it. A Pilot card that lies there as a Unit has none of its own (GD05-089), but its Pilot gives it those as to any other Unit.
            for (d, below) in [(Some(f), false), (pilot, true)] {
                let Some(d) = d else { continue };
                for (i, x) in s.defs[d].abilities.iter().enumerate().filter(|x| x.1.below == below) {
                    let bare = !x.once && x.needs.is_empty() && x.from.is_none() && x.development == 0 && x.cond.is_none();
                    if x.on == When::On(on, Subject::This) && bare && sure(&x.text) { self.dues.push(Due::Answer(p, f, Place { card: d, what: Stands::Text(i) })) }
                }
            }
        }
    }
    /// Whose question it is, and that the price has been paid before an effect asks one (7-5-2-1, 10-1-7-2, 11-4-2, 12-2-4).
    fn asks(&self, s: &State, said: &mut Said) {
        let Some(k) = &s.ask else { return };
        let p = k.player;
        let cards = |f: &dyn Fn(Cid) -> bool| k.options.iter().all(|o| if let Opt::Card(o) = o { s.get(*o).is_some_and(f) } else { true });
        if self.known && !free(s) {
            if let Some(d) = self.unpaid(s) {
                // After a text that nobody can follow it may be this text that asks.
                let price = matches!(s.stack.last(), Some(Task::Price { .. } | Task::DestroyFor { .. } | Task::DiscardFor { .. } | Task::Pay { .. } | Task::ToBottom { .. }));
                if k.why != Why::Replace && (price || !self.loose) && !self.dues.iter().any(|d| d.why() == Some(k.why)) { said.push(("owed", format!("{d:?} is still open when P{} is asked: {:?}", p + 1, k.why))) }
            }
        }
        let mine = |c: Cid| s.cards[c].owner == p;
        let ok = match k.why {
            Why::Discard => cards(&|c| mine(c) && s.cards[c].zone == Hand) && !(self.known && self.works.is_empty() && self.dues.is_empty() && (s.step != Step::Hand || s.side(p) != s.active)),
            Why::OrderCards => cards(&mine),
            Why::MakeRoom => cards(&|c| s.side(s.cards[c].owner) == s.side(p)),
            Why::Burst => s.limbo.iter().any(|&c| mine(c)),
            Why::OrderEffects => { let Some(Task::Order(l)) = s.stack.last() else { return }; let w: Vec<Player> = l.iter().map(|&i| s.waiting[i].player).collect(); if w.iter().all(|&q| q == w[0]) { p == w[0] } else { s.side(p) == s.side(w[0]) } }
            Why::ExForCost => !self.known || self.dues.iter().any(|d| matches!(d, Due::Pay(q, _) if *q == p)) || self.can(PAY),
            Why::Target | Why::May | Why::Look | Why::OnTop | Why::Number | Why::Mode | Why::Development => match s.stack.last() {
                // Nobody has heard yet of an effect that asks for its Development.
                Some(Task::Develop(w)) => p == w.player && mine(s.objs[w.this.0 as usize]),
                _ => !self.known || self.dues.iter().any(|d| d.price() && d.player() == p) || self.works.iter().any(|w| w.player == p || w.others),
            },
            Why::Replace => !self.known || self.instead(s, k, said),
            Why::GoFirst | Why::Direction | Why::Redraw | Why::Main | Why::Action | Why::Block => true,
        } && (self.unread || answers(s).is_none_or(|q| q == p));
        if !ok { said.push(("asks", format!("P{} is asked, and it is not their question: {:?}", p + 1, k.why))) }
    }
    /// Whether this player is the one to say what happens in place of something: for a rest or a destruction the player of an effect that may take its place, but the owner of the
    /// card if one of several has to (OQ-9); for a defeat whoever would lose. And whether what is about to fall has a reason to.
    fn instead(&self, s: &State, k: &Ask, said: &mut Said) -> bool {
        let p = k.player;
        let (would, cards) = match s.stack.last() {
            Some(Task::Event { would, cards, .. }) => (*would, cards),
            Some(Task::Defeat { sides, .. }) => return sides.iter().any(|l| !l.settled && s.leader(l.side) == p),
            // Battle damage that several effects send on to other cards.
            Some(Task::Deal { hits, .. }) => return hits.iter().any(|h| !h.settled && s.on_field(h.card).is_some_and(|c| s.cards[c].owner == p) && s.passes.iter().filter(|x| x.from == h.card).count() > 1),
            _ => return false,
        };
        let there: Vec<Cid> = cards.iter().filter(|d| !d.settled).filter_map(|d| s.on_field(d.obj)).collect();
        let reason = self.loose || self.can(FELL) || self.dues.iter().any(|d| matches!(d, Due::Destroy(..)));
        if would == Would::BeDestroyed && !reason { if let Some(&c) = there.iter().find(|&&c| s.cards[c].unit.is_none() && s.hp_left(c) > 0) { said.push(("grounds", format!("{} is about to fall and has HP left", s.def(c).number))) } }
        if !k.options.contains(&Opt::No) { return there.iter().any(|&c| s.cards[c].owner == p) }
        let near = |side: Side, q: Player| match side { Side::Your => q == p, Side::Friendly => s.side(q) == s.side(p), Side::Enemy => s.side(q) != s.side(p), Side::Others => q != p, Side::Any => true };
        let board = s.board();
        k.effects.iter().zip(&k.places).all(|(&face, place)| board.iter().any(|(c, key, x)| {
            let of = |y: &Subject| match y { Subject::This => there.contains(c), Subject::Card(side, _) => there.iter().any(|&d| near(*side, s.cards[d].owner)), _ => false };
            s.cards[*c].owner == p && s.cards[*c].def == face && s.place(*key, s.obj(*c)) == *place && matches!(&x.on, When::Instead(w, y, true) if *w != Would::Lose && of(y))
        }))
    }
}
/// Who has to answer, by the work that waits for it: the player who pays, who carries out this text or whose effect it is, or whose turn it is among several.
/// The effects of several players of a team are put in order by the first of them (OQ-19).
fn answers(s: &State) -> Option<Player> {
    match s.stack.last()? {
        Task::Op { ctx, .. } => s.ctxs.iter().find(|x| x.id == *ctx).map(|x| x.player),
        Task::Pay { player, .. } | Task::Price { player, .. } | Task::DiscardFor { player, .. } | Task::DestroyFor { player, .. } | Task::Arrive { player, .. } | Task::HandLimit(player) => Some(*player),
        Task::AnyMay { players, .. } => players.first().copied(),
        Task::EachChoose { players, by, .. } => by.or(players.first().copied()),
        Task::ToBottom { groups, sorted, .. } => groups.get(*sorted).map(|g| g.0),
        Task::Resolve(w) | Task::Develop(w) => Some(w.player),
        Task::Order(l) => { let w: Vec<Player> = l.iter().map(|&i| s.waiting[i].player).collect(); Some(if w.iter().all(|&q| q == w[0]) { w[0] } else { s.leader(s.side(w[0])) }) }
        _ => None,
    }
}
/// The Pilots that a line brings under a Unit: each by its definition, with the Unit if the table still tells it, and whether they are linked, by what is printed on the two (3-2-6-2).
/// `under`: the Pilot that is played, and the Unit it was played for.
pub(crate) fn pairings(b: &State, s: &State, new: &[Ev], i: usize, under: Option<(Cid, Obj)>) -> Vec<(usize, Option<usize>, bool)> {
    let part = s.cfg.rules.new(Switch::LinkPartialName);
    let come = |e: &Ev, p: Player| if let Ev::Move { player, cards, to: Battle, .. } = e { if *player == p { cards.iter().map(|c| c.0).filter(|&d| s.defs[d].as_pilot().is_some()).collect() } else { vec![] } } else { vec![] };
    let Ev::Move { player: p, .. } = new[i] else { return vec![] };
    come(&new[i], p).into_iter().map(|d| {
        let played = under.filter(|x| s.cards[x.0].owner == p && s.cards[x.0].def == d).map(|x| s.objs[x.1.0 as usize]);
        // One that has come just now lies there as another object than before.
        let here = || (0..s.cards.len()).filter(|&c| { let k = &s.cards[c]; k.def == d && k.owner == p && k.unit.is_some() && b.cards.get(c).is_none_or(|x| x.obj != k.obj) }).filter_map(|c| s.cards[c].unit).collect::<Vec<Cid>>();
        let lone = || new.iter().flat_map(|e| come(e, p)).filter(|&x| x == d).count() == 1;
        let unit = played.or_else(|| match here()[..] { [u] if lone() => Some(u), _ => None }).map(|u| front(s, s.cards[u].def));
        (d, unit, unit.is_none_or(|u| s.defs[u].links_with(&s.defs[d], part)))
    }).collect()
}
fn sorted(l: &[usize]) -> Vec<usize> { let mut l = l.to_vec(); l.sort(); l }
fn names(s: &State, l: &[usize]) -> String { l.iter().map(|&d| &s.defs[d].number[..]).collect::<Vec<_>>().join(", ") }
/// The kind of event whose line names the card, for those of which there is one.
fn plain(on: On) -> Option<On> {
    // No line names the card, or the event is one of a player.
    (!on.of_player() && !matches!(on, On::ApReducedByEnemy | On::TurnEffectEnded)).then_some(on)
}
/// The cards a line names, for a complaint.
fn named(s: &State, e: &Ev) -> String {
    let l: Vec<usize> = match e {
        Ev::Move { cards, .. } => cards.iter().map(|c| c.0).collect(), Ev::Damage { cards, .. } => cards.iter().map(|c| c.0).collect(),
        Ev::Rest { cards } | Ev::Ready { cards } | Ev::Destroy { cards } | Ev::Recover { cards, .. } | Ev::Look { cards, .. } => cards.clone(),
        Ev::Use { card, .. } | Ev::Reveal { card, .. } => vec![*card], _ => vec![],
    };
    names(s, &l)
}
