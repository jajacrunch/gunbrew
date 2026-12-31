//! Actions, the task loop, the turn, battle, waiting effects, replacement and defeat.
use crate::cards::*;
use crate::observe::{Ev, Stake};
use crate::rules::*;
use crate::state::*;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Act {
    /// Play a card for what it is: Unit or Base onto the field, Command for its effect.
    Play(Obj),
    /// Play a Pilot, or a Command with a Pilot part, under a Unit.
    Pair(Obj, Obj),
    /// Play a card by destroying this Unit for it, without Lv. and cost.
    PlayFor(Obj, Obj),
    /// Use an effect of a card: its place in `State::usable`.
    Activate(Obj, usize),
    Attack(Obj, Target), EndMain, Pass, Pick(Opt),
    /// No further pick.
    Done,
    Concede,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub struct Action { pub player: Player, pub act: Act }

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Illegal(pub Action);
impl std::fmt::Display for Illegal {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result { write!(f, "not a legal action: {:?}", self.0) }
}

/// Starts a game. Every reason for a refusal is listed; a card that is not implemented is one of them.
/// The list names cards of all decks: it is for whoever runs the game. A player gets the result of `check_deck` for their own deck.
pub fn new_game(db: &CardDb, cfg: Config, decks: &[Deck], seed: u64) -> Result<State, Vec<String>> {
    cfg.check().and_then(|_| cfg.check_seats(decks.len())).map_err(|e| vec![e])?;
    let mut bad: Vec<String> = vec![];
    for (p, d) in decks.iter().enumerate() { bad.extend(check_deck(db, &cfg, d).into_iter().map(|e| format!("P{}: {e}", p + 1))) }
    if !bad.is_empty() { return Err(bad) }
    let mut defs: Vec<CardDef> = vec![];
    let mut add = |n: &str, defs: &mut Vec<CardDef>| -> usize {
        let number = n.split('#').next().unwrap();
        if let Some(i) = defs.iter().position(|d| d.number == number) { return i }
        match db.get(number, &cfg.date, &cfg.region) { Ok(c) => defs.push(c.clone()), Err(e) => { bad.push(e.to_string()); defs.push(CardDef::new(number, Kind::Unit)) } }
        defs.len() - 1
    };
    let ex = (add(&db.ex_base, &mut defs), add(&db.ex_resource, &mut defs));
    let mut lists = vec![];
    for d in decks {
        let mut ids = |l: &[String]| l.iter().map(|n| add(n, &mut defs)).collect::<Vec<_>>();
        lists.push((ids(&d.main), ids(&d.resources), ids(&d.tokens)));
    }
    let tokens: std::collections::BTreeSet<String> = defs.iter().flat_map(|d| db.tokens_of(d, &cfg.date, &cfg.region).0).collect();
    for t in tokens { add(&t, &mut defs); }
    if !bad.is_empty() { return Err(bad) }
    // OQ-35: nobody has said what happens when these two meet.
    let find = |f: &dyn Fn(&When) -> bool| defs.iter().find(|d| d.has(f)).map(|d| d.number.clone());
    if let (Some(a), Some(b)) = (find(&|w| matches!(w, When::PlayBy(_))), find(&|w| matches!(w, When::Instead(Would::BeDestroyed, ..)))) {
        return Err(vec![format!("{a} and {b}: a Unit that is to be destroyed for one card and saved by the other is an open question (OQ-35)")]);
    }
    let mut s = State::empty(cfg, defs, ex, decks.len(), seed);
    for (p, (mut main, mut res, tokens)) in lists.into_iter().enumerate() {
        s.rng.shuffle(&mut main);
        s.rng.shuffle(&mut res);
        for d in main { s.create(d, p, Zone::Deck); }
        for d in res { s.create(d, p, Zone::ResourceDeck); }
        for d in tokens { s.prepare(d, p); }
        s.log.push(Ev::Shuffle { player: p });
    }
    let by = s.cfg.chooser.unwrap_or_else(|| { let n = s.sides.len(); let by = s.rng.below(n); s.leader(by) });
    s.stack.push(Task::ChooseFirst(by));
    s.run();
    Ok(s)
}

pub fn legal_actions(s: &State) -> Vec<Action> { s.legal_actions() }
/// Carries out one action. An illegal one is an error and changes nothing.
pub fn apply(s: &mut State, a: Action) -> Result<(), Illegal> { s.apply(a) }

fn support(n: i32) -> Ability {
    let other = Sel(Side::Friendly, At::Battle, vec![Filter::Other]);
    let text = vec![Part::Do(vec![Op::Choose("a".into(), other, 1, 1), Op::Give(What::It("a".into()), vec![Static::Ap(n)], Until::Turn)])];
    Ability { on: When::ActivateMain, once: false, needs: vec![], from: None, below: false, cost: vec![Cost::RestThis], development: 0, cond: None, text }
}

impl State {
    // ---- what may be done
    /// Only what this player may do. This, not `legal_actions`, is what a player's interface may get.
    pub fn legal_actions_for(&self, p: Player) -> Vec<Action> { self.offers().iter().copied().filter(|a| a.player == p).collect() }
    /// What everybody may do now. The list shows things of several players: never hand it to one of them.
    pub fn legal_actions(&self) -> Vec<Action> { self.offers().to_vec() }
    /// Works them out; `offers` keeps them.
    pub(crate) fn all_actions(&self) -> Vec<Action> {
        let mut out = vec![];
        let Some(ask) = self.ask.as_ref().filter(|_| self.outcome.is_none()) else { return out };
        let side = self.side(ask.player);
        match ask.why {
            Why::Main | Why::Action => {
                for &p in &self.sides[side] { self.free_actions(p, ask.why == Why::Main, &mut out) }
                out.push(Action { player: ask.player, act: if ask.why == Why::Main { Act::EndMain } else { Act::Pass } });
            }
            _ => {
                if ask.picked.len() < ask.max {
                    for &o in ask.options.iter().filter(|o| !ask.picked.contains(o)) {
                        // A block is declared by the Blocker's own player.
                        let player = match (ask.why, o) { (Why::Block, Opt::Card(c)) => self.cards[self.get(c).unwrap()].owner, _ => ask.player };
                        out.push(Action { player, act: Act::Pick(o) });
                    }
                }
                if ask.picked.len() >= ask.min { out.push(Action { player: ask.player, act: Act::Done }) }
            }
        }
        // Anybody still in the game may concede at any moment (1-2-4).
        for &s in &self.order { for &p in &self.sides[s] { out.push(Action { player: p, act: Act::Concede }) } }
        out
    }
    pub fn active_resources(&self, p: Player) -> usize { self.seats[p].resources.iter().filter(|&&c| !self.cards[c].rested).count() }
    /// What it costs to play a card where it lies now: the printed cost and what the card says about itself in the hand, never below 0 (1-3-6).
    pub fn cost(&self, c: Cid) -> i32 {
        self.price_of(c, None).1
    }
    fn free_actions(&self, p: Player, main: bool, out: &mut Vec<Action>) {
        let mut push = |act| out.push(Action { player: p, act });
        let trash = self.seats[p].trash.iter().filter(|&&c| self.def(c).abilities.iter().any(|a| matches!(&a.on, When::Always(_, s) if s.contains(&Static::PlayFromTrash))));
        for &c in self.seats[p].hand.iter().chain(trash) {
            let d = self.def(c);
            if main && self.cards[c].zone == Zone::Hand {
                // The Unit is destroyed before the Lv. is looked at and makes room as well (SO-6).
                for a in &d.abilities { if let When::PlayBy(f) = &a.on {
                    let me = self.obj(c);
                    for &u in &self.seats[p].battle { if f.iter().all(|f| self.passes(u, f, p, Some(me))) { push(Act::PlayFor(me, self.obj(u))) } }
                } }
            }
            let can = |(lv, cost): (i32, i32)| self.level(p) >= lv && self.active_resources(p) as i32 >= cost;
            let playable = match d.kind {
                Kind::Unit | Kind::Base => main,
                Kind::Command => {
                    let a = d.command().unwrap();
                    let time = if main { matches!(a.on, When::Main | When::MainAction) } else { matches!(a.on, When::Action | When::MainAction) };
                    let o = self.obj(c);
                    time && self.text_ok(&Ctx::new(p, o, o, Source::Command), &a.text)
                }
                _ => false,
            };
            if playable && can(self.price_of(c, None)) { push(Act::Play(self.obj(c))) }
            if let (true, Zone::Hand) = (playable, self.cards[c].zone) {
                for a in &d.abilities { if let When::PlayAsFor(f, n) = &a.on { if can((*n, *n)) { for h in self.price(p, f, Some(c)) { push(Act::PlayFor(self.obj(c), self.obj(h))) } } } }
            }
            if main && d.as_pilot().is_some() {
                // One's own Units only, before 1.9.0 too (OQ-21).
                for &u in &self.seats[p].battle { if self.takes_pilot(u) && can(self.price_of(c, Some(u))) { push(Act::Pair(self.obj(c), self.obj(u))) } }
            }
        }
        let s = self.side(p);
        let base = self.areas[s].base.iter().filter(|&&c| self.cards[c].owner == p);
        for &c in self.seats[p].battle.iter().chain(base).chain(&self.seats[p].hand).chain(&self.seats[p].trash) {
            for (i, (key, a)) in self.uses(c).iter().enumerate() {
                let time = if main { a.on == When::ActivateMain } else { a.on == When::ActivateAction };
                if time && self.can_activate(p, c, *key, a) { push(Act::Activate(self.obj(c), i)) }
            }
        }
        if !main { return }
        for &c in &self.seats[p].battle {
            for t in self.attack_targets(c) { push(Act::Attack(self.obj(c), t)) }
        }
    }
    /// Whether a Pilot can be paired with this Unit.
    pub(crate) fn takes_pilot(&self, u: Cid) -> bool { self.cards[u].pilot.is_none() && !self.has(u, &Static::CantBePaired) }
    /// The effects of a card that can work where it lies.
    pub fn usable(&self, c: Cid) -> Vec<(Key, Ability)> { self.uses(c).into_iter().map(|(k, a)| (k, a.into_owned())).collect() }
    fn uses(&self, c: Cid) -> Vec<(Key, Cow<'_, Ability>)> {
        if self.cards[c].zone.field() {
            let mut all: Vec<(Key, Cow<Ability>)> = self.laid().list.iter().filter(|e| e.card == c).map(|e| (e.key, Cow::Borrowed(self.text(e)))).collect();
            let n = self.keyword(c, Keyword::Support);
            if n > 0 { all.push((Key::Support, Cow::Owned(support(n)))) }
            return all;
        }
        let here = match self.cards[c].zone { Zone::Hand => At::Hand, Zone::Trash => At::Trash, _ => return vec![] };
        let fits = |a: &Ability| a.from == Some(here) && (!a.below || self.cfg.rules.new(Switch::PilotPlaceText));
        self.def(c).abilities.iter().enumerate().filter(|(_, a)| fits(a)).map(|(i, a)| (Key::Printed(self.obj(c), i), Cow::Borrowed(a))).collect()
    }
    /// Which effect asks the question on the table, and how much of its work is left: two questions with the same answer to this are the same one. `None`: no effect at work asks.
    fn asker(&self) -> Option<(u32, usize)> {
        let of = |t: &Task| match t {
            Task::Op { ctx, .. } | Task::Part { ctx, .. } | Task::End { ctx } | Task::Forget { ctx, .. } | Task::AnyMay { ctx, .. } | Task::EachChoose { ctx, .. } | Task::EachDo { ctx, .. } => Some(*ctx),
            Task::Deal { ctx, .. } => *ctx,
            _ => None,
        };
        let id = of(self.stack.last()?)?;
        Some((id, self.stack.iter().filter(|t| of(t) == Some(id)).count()))
    }
    /// The cards in hand that can be discarded for an effect; not the card that has the effect.
    fn price(&self, p: Player, fits: &[Filter], but: Option<Cid>) -> Vec<Cid> {
        self.seats[p].hand.iter().copied().filter(|&c| Some(c) != but && fits.iter().all(|f| self.passes(c, f, p, None))).collect()
    }
    /// Cards that may be the next one destroyed for a price of `n` cards in all, so that the price can still be paid in full.
    fn destroyable(&self, p: Player, this: Obj, sel: &Sel, unlike: bool, picked: &[Obj], n: u8) -> Vec<Cid> {
        let all: Vec<Cid> = self.find(sel, p, Some(this)).into_iter().filter(|&c| !picked.contains(&self.obj(c))).collect();
        if !unlike { return all }
        let same = |a: Cid, b: Cid| self.def(a).names.iter().any(|n| self.def(b).names.contains(n));
        // The loader lets two be asked for, no more.
        if picked.len() + 1 >= n as usize { return all.iter().copied().filter(|&c| picked.iter().all(|&o| self.get(o).is_none_or(|q| !same(c, q)))).collect() }
        all.iter().copied().filter(|&c| all.iter().any(|&q| q != c && !same(c, q))).collect()
    }
    /// The cards that could pay a part of a cost for which the player chooses. `me`: the card with the effect.
    fn payable(&self, p: Player, me: Obj, x: &Cost) -> Vec<Cid> {
        match x {
            Cost::Exile(_, f) => self.find(&Sel(Side::Your, At::Trash, f.clone()), p, Some(me)),
            Cost::Rest(_, side, f) => self.find(&Sel(*side, At::Battle, f.clone()), p, Some(me)).into_iter().filter(|&c| !self.cards[c].rested).collect(),
            _ => vec![],
        }
    }
    fn can_activate(&self, p: Player, c: Cid, key: Key, a: &Ability) -> bool {
        let paid = a.cost.iter().all(|x| match x {
            Cost::Resources(n) => self.active_resources(p) >= *n as usize,
            Cost::RestThis => !self.cards[c].rested,
            Cost::DiscardThis => self.cards[c].zone == Zone::Hand,
            Cost::DestroyThis => self.cards[c].zone.field(),
            Cost::Discard(f) => !self.price(p, f, Some(c)).is_empty(),
            Cost::Destroy(n, side, f) | Cost::DestroyUnlike(n, side, f) => self.destroyable(p, self.obj(c), &Sel(*side, At::Battle, f.clone()), matches!(x, Cost::DestroyUnlike(..)), &[], *n).len() >= if matches!(x, Cost::Destroy(..)) { *n as usize } else { 1 },
            Cost::Exile(n, _) | Cost::Rest(n, ..) => self.payable(p, self.obj(c), x).len() >= *n as usize,
            Cost::BottomThis => self.cards[c].zone == Zone::Battle,
        });
        let field = self.cards[c].zone.field();
        paid && !(a.once && self.used.contains(&(self.obj(c), key))) && (!field || self.needs_met(c, a))
            && self.text_ok(&Ctx::new(p, self.obj(c), self.obj(c), Source::Ability), &a.text)
    }
    /// Whether a Unit may attack at all, and then whether it may attack Units alone.
    fn may_attack(&self, c: Cid) -> Option<bool> {
        let has = |s: &Static| self.has(c, s);
        // "Can't" beats every "may" (10-1-5-6).
        if has(&Static::CantAttack) { return None }
        if self.cards[c].entered != self.turn { return Some(false) }
        let may = self.linked(c) || has(&Static::MayAttackWhenDeployed);
        if has(&Static::CantAttackWhenDeployed) || !may && !has(&Static::MayAttackUnitsWhenDeployed) { None } else { Some(!may) }
    }
    /// What a Unit can attack. An active one that may attack is chosen and rested, and only then it names its target (8-2-1). So the targets are those of the
    /// position in which it is rested: an effect that asks who is rested has begun or ended by then (10-1-5-3, 10-1-5-7).
    pub fn attack_targets(&self, c: Cid) -> Vec<Target> {
        if self.cards[c].rested || self.may_attack(c).is_none() { return vec![] }
        let mut then = State::with((**self).clone());
        then.cards[c].rested = true;
        then.aims(c)
    }
    fn aims(&self, c: Cid) -> Vec<Target> {
        let Some(units_only) = self.may_attack(c) else { return vec![] };
        let st = self.applied(c, ALL_VALUES);
        let has = |s: &Static| st.iter().any(|x| x.0 == *s);
        let owner = self.cards[c].owner;
        let me = self.side(owner);
        // Rested Units, and active ones that any of its effects allows. Judged now, not when the effect began.
        let hides = |u: Cid| self.applied(u, ALL_VALUES).iter().any(|(s, _)| matches!(s, Static::CantBeAttackedBy(l) if l.iter().all(|f| self.passes(c, f, self.cards[u].owner, Some(self.obj(u))))));
        let open = |u: Cid| self.cards[u].rested || !units_only && st.iter().any(|(s, _)| matches!(s, Static::MayAttackActive(l) if l.iter().all(|f| self.passes(u, f, owner, Some(self.obj(c))))));
        let mut out = vec![];
        for s in self.from_side(me).into_iter().skip(1) {
            if !units_only && !has(&Static::CantAttackPlayer) && !has(&Static::CantAttackSide(s)) { out.push(Target::Side(s)) }
            for &p in &self.sides[s] {
                for &u in &self.seats[p].battle { if open(u) && !hides(u) { out.push(Target::Unit(self.obj(u))) } }
            }
        }
        // A Unit that has to be chosen, if it can be. One made so for a time goes before one that always is (Q289); among several the player chooses (Q290).
        let forced = |t: &Target, timed: bool| {
            let Target::Unit(o) = *t else { return false };
            let u = self.objs[o.0 as usize];
            // One given for a time binds the Units that were there when it was given (SO-32).
            if timed { return self.mods.iter().any(|m| m.on == o && m.bound.contains(&self.obj(c))) }
            self.applied(u, ALL_VALUES).iter().any(|(s, _)| matches!(s, Static::MustBeAttackedBy(l) if l.iter().all(|f| self.passes(c, f, self.cards[u].owner, Some(o)))))
        };
        for timed in [true, false] { if out.iter().any(|t| forced(t, timed)) { out.retain(|t| forced(t, timed)); break } }
        out
    }

    /// Whether an effect can be activated at all: the targets of its first part must be there (10-2-2, 10-1-8-1-2) and a condition
    /// it opens with must hold (10-2-1, OQ-27). A part after "Then" never matters for triggered effects either (OQ-7).
    pub(crate) fn text_ok(&self, x: &Ctx, text: &[Part]) -> bool {
        // Q100 in full before 1.4.0: every target a Command asks for (OQ-24).
        let all = x.source == Source::Command && self.cfg.rules.old(Switch::CommandTargetsByPortion);
        text.iter().take(if all { text.len() } else { 1 }).enumerate().all(|(i, p)| self.ops_ok(x, p.ops(), i == 0))
    }
    /// Whether so many cards of every one of these players can be chosen (10-2-2, SO-40); before 1.1.0 those that are there were enough.
    pub(crate) fn each_has(&self, x: &Ctx, who: Who, sel: &Sel, n: u8) -> bool {
        let (all, players) = (self.candidates(x, sel), self.whom(x, who));
        if self.cfg.rules.old(Switch::ChooseAsMany) { return !all.is_empty() }
        !players.is_empty() && players.into_iter().all(|p| all.iter().filter(|&&c| self.cards[c].owner == p).count() >= n as usize)
    }
    /// What there is to choose, as far as it may decide whether an effect is activated at all. Whether somebody is asked is seen by everybody, so a hand never counts for more than the number of
    /// its cards (4-8-2, 4-8-3); since 1.4.0 not even for that, for a card in a private place is no target (10-2-2-1): `None`.
    fn on_show(&self, x: &Ctx, sel: &Sel) -> Option<Vec<Cid>> {
        if sel.1 != At::Hand { return Some(self.candidates(x, sel)) }
        if self.cfg.rules.new(Switch::TargetPublicOnly) { return None }
        Some(self.candidates(x, &Sel(sel.0, At::Hand, vec![])).into_iter().filter(|&c| self.obj(c) != x.card).collect())
    }
    /// `opening`: these instructions begin the effect, so an `If` at their head is the condition of the whole.
    pub(crate) fn ops_ok(&self, x: &Ctx, ops: &[Op], opening: bool) -> bool {
        // What follows the choice of a player is judged for each of them.
        if let Some(i) = ops.iter().position(|o| matches!(o, Op::ChoosePlayer(..))) {
            let Op::ChoosePlayer(who, conds) = &ops[i] else { unreachable!() };
            return self.ops_ok(x, &ops[..i], opening) && self.choosable(x, *who, conds).into_iter().any(|p| self.ops_ok(&Ctx { chosen: Some(p), ..x.clone() }, &ops[i + 1..], false));
        }
        ops.iter().enumerate().all(|(i, o)| match o {
            Op::ChooseUpTo(_, sel, n) => self.number(x, n) > 0 && !self.candidates(x, sel).is_empty(),
            Op::ChooseJust(_, sel, n) => { let n = self.number(x, n); n > 0 && self.candidates(x, sel).len() as i32 >= n }
            Op::ChooseEach(_, who, sel, n) => self.each_has(x, *who, sel, *n),
            Op::Each(who, l) => self.whom(x, *who).into_iter().any(|p| self.ops_ok(&Ctx { player: p, ..x.clone() }, l, false)),
            Op::ActivateMain(w @ (What::This | What::It(_))) | Op::ActivateAction(w) => match self.mean(x, w).first() {
                None => !self.lost(x, w),
                Some(_) => self.command_of(x, w, matches!(o, Op::ActivateMain(_))).is_some_and(|(c, _, text)| self.text_ok(&Ctx::new(x.player, self.obj(c), self.obj(c), Source::Command), &text)),
            },
            Op::Choose(slot, sel, least, _) => {
                let Some(here) = self.on_show(x, sel) else { return true };
                // To choose "up to" some needs one that could be chosen as well.
                let least = if self.cfg.rules.old(Switch::ChooseAsMany) { 1 } else { (*least).max(1) };
                // Two choices under one name are two cards, so a card that fits both counts once.
                if let Some(Op::Choose(s, before, k, _)) = i.checked_sub(1).map(|i| &ops[i]) {
                    if s == slot && *k > 0 && least > 0 {
                        let mut both = [self.on_show(x, before).unwrap_or_default(), here.clone()].concat();
                        both.sort(); both.dedup();
                        if both.len() < (*k + least) as usize { return false }
                    }
                }
                here.len() >= least as usize
            }
            // One player who can choose as many as asked for is enough: everybody has an instruction of their own (Q556, SO-40).
            Op::EachChoose(_, who, sel, n) => self.whom(x, *who).into_iter().any(|p| {
                let least = if sel.1 == At::Hand || self.cfg.rules.old(Switch::ChooseAsMany) { 1 } else { *n as usize };
                self.on_show(&Ctx { player: p, ..x.clone() }, sel).is_none_or(|l| l.len() >= least)
            }),
            Op::Modes(m) => m.iter().any(|l| self.ops_ok(x, l, false)),
            Op::ActivateMain(What::Card) => self.get(x.card).and_then(|c| self.def(c).command()).is_some_and(|a| self.text_ok(&Ctx { source: Source::Command, ..x.clone() }, &a.text)),
            Op::May(l) => self.ops_ok(x, l, false),
            Op::Times(n, l) => self.number(x, n) <= 0 || self.ops_ok(x, l, false),
            Op::If(c, l) => if self.holds(x, c) { self.ops_ok(x, l, opening && i == 0) } else { !(opening && i == 0) },
            Op::IfElse(c, a, b) => self.ops_ok(x, if self.holds(x, c) { a } else { b }, opening && i == 0),
            // A card that is known already must be able to be a Pilot: the Command of GD04-021 need not have a Pilot part.
            Op::Pair(w, u) => !self.lost(x, w) && !self.lost(x, u) && self.mean(x, w).first().is_none_or(|&c| self.def(c).as_pilot().is_some()) && self.mean(x, u).first().is_none_or(|&u| self.takes_pilot(u)),
            // They ask for no target of their own: what they act on was chosen before or is named by the text, or they work on a pile, a hand or a player.
            Op::Draw(_) | Op::Discard(_) | Op::DiscardOf(..) | Op::DiscardRandom(..) | Op::Shuffle | Op::Mill(..) | Op::Peek(_) | Op::ChooseNumber(_) | Op::Damage(..) | Op::DamagePlayer(..) | Op::Recover(..)
            | Op::Rest(_) | Op::Ready(_) | Op::Destroy(_) | Op::Exile(_) | Op::ToHand(_) | Op::ToDeckBottom(_) | Op::ToDeckTop(_) | Op::ShuffleIn(_) | Op::Give(..) | Op::ShieldsToHand(_) | Op::DestroyShields(..)
            | Op::Deploy(_) | Op::DeployRested(_) | Op::DeployPaying(_) | Op::DeployTokens(..) | Op::DeployTokenList(..) | Op::DeployCopy(..) | Op::DeployAsUnit(..) | Op::DeployExBase | Op::PlaceExResources(_) | Op::PlaceExRested(_)
            | Op::PlaceResources(_) | Op::PlaceRested(_) | Op::Look(..) | Op::LookTake(..) | Op::Battle(..) | Op::PassDamage(..) | Op::GuardArea(..) | Op::ReduceArea(..) | Op::AnyMay(..) | Op::Pay(_)
            | Op::DamageArea(..) | Op::DestroyArea(..) | Op::ChooseFrom(..) | Op::Owners(..) | Op::Retarget(_) | Op::Reveal(_) | Op::CopyKeywords(..) | Op::ForTurn(_) => true,
            Op::ChoosePlayer(..) | Op::ActivateMain(_) => unreachable!("dealt with above, or refused by the loader"),
        })
    }
    /// Whether these words mean a card that is not where it was any more. One that has still to be chosen is not lost.
    fn lost(&self, x: &Ctx, w: &What) -> bool {
        let named = match w { What::This | What::Card => true, What::It(s) => x.slots.iter().any(|y| y.0 == *s && !y.1.is_empty()), _ => false };
        named && self.mean(x, w).is_empty()
    }
    /// Whether nothing in the text could change anything now, so that a triggered effect is not activated (Q197).
    fn idle(&self, x: &Ctx, text: &[Part]) -> bool {
        text.iter().all(|p| match p { Part::Do(l) | Part::Then(l) => self.idle_ops(x, l), Part::IfYouDo(_) => true, Part::IfNot(_) => false })
    }
    pub(crate) fn idle_ops(&self, x: &Ctx, ops: &[Op]) -> bool {
        // What is chosen later is not known yet; what the event was about is, and it may have left.
        let none = |w: &What, f: &dyn Fn(Cid) -> bool| !matches!(w, What::It(s) if s != "event") && !self.mean(x, w).into_iter().any(f);
        ops.iter().all(|o| match o {
            Op::Ready(w) => none(w, &|c| self.may_ready(c, x.by)),
            Op::Rest(w) => none(w, &|c| !self.cards[c].rested && !self.facing(Would::BeRestedByUnit, c)),
            Op::Recover(w, _) => none(w, &|c| self.cards[c].damage > 0 && !self.has(c, &Static::CantRecover)),
            Op::Destroy(w) => none(w, &|c| !self.facing(Would::BeDestroyed, c)),
            Op::Damage(w, _) | Op::Exile(w) | Op::ToHand(w) | Op::ToDeckBottom(w) | Op::ToDeckTop(w) | Op::ShuffleIn(w) | Op::Give(w, ..) | Op::Deploy(w) | Op::DeployRested(w) | Op::DeployPaying(w) => none(w, &|_| true),
            Op::Draw(n) | Op::Times(n, _) => self.number(x, n) <= 0,
            // How full the resource area is everybody sees.
            Op::PlaceExResources(n) | Op::PlaceExRested(n) => self.number(x, n) <= 0 || self.ex_room(x.player) == 0,
            Op::PlaceResources(n) | Op::PlaceRested(n) => self.number(x, n) <= 0 || self.resource_room(x.player) == 0,
            // What may be done is nothing if it would change nothing. A part that hangs on a hand or a deck is never called idle, so nobody learns from a question left out.
            Op::May(l) => self.idle_ops(x, l),
            Op::If(c, l) => !self.holds(x, c) || self.idle_ops(x, l),
            Op::IfElse(c, a, b) => self.idle_ops(x, if self.holds(x, c) { a } else { b }),
            // These always do something, or whether they do is not known before: they choose, ask, look, or hang on a hand, a deck or a shield area.
            Op::Discard(_) | Op::DiscardOf(..) | Op::DiscardRandom(..) | Op::Shuffle | Op::Mill(..) | Op::Peek(_) | Op::Choose(..) | Op::EachChoose(..) | Op::ChooseEach(..) | Op::ChooseFrom(..) | Op::ChooseUpTo(..)
            | Op::ChooseJust(..) | Op::ChooseNumber(_) | Op::ChoosePlayer(..) | Op::DamagePlayer(..) | Op::ShieldsToHand(_) | Op::DestroyShields(..) | Op::DamageArea(..) | Op::DestroyArea(..) | Op::DeployTokens(..)
            | Op::DeployTokenList(..) | Op::DeployCopy(..) | Op::DeployAsUnit(..) | Op::DeployExBase | Op::Look(..) | Op::LookTake(..) | Op::Pair(..) | Op::Battle(..) | Op::ActivateMain(_) | Op::ActivateAction(_)
            | Op::PassDamage(..) | Op::GuardArea(..) | Op::ReduceArea(..) | Op::Modes(_) | Op::AnyMay(..) | Op::Each(..) | Op::Owners(..) | Op::Pay(_) | Op::Retarget(_) | Op::Reveal(_) | Op::CopyKeywords(..)
            | Op::ForTurn(_) => false,
        })
    }
    /// Cards an effect may choose.
    pub(crate) fn candidates(&self, x: &Ctx, sel: &Sel) -> Vec<Cid> {
        if sel.1 == At::Battled {
            // Read from the battle, which the Unit may have left as the price of this very effect (OQ-28).
            let Some(Battle { target: Target::Side(s), .. }) = self.battles.iter().find(|b| b.attacker == x.this) else { return vec![] };
            return self.areas[*s].base.first().or(self.areas[*s].shields.first()).copied().into_iter().collect();
        }
        let mut all = self.find(&self.settled(x, sel), x.player, Some(x.this));
        if x.source == Source::Command {
            all.retain(|&c| self.side(self.cards[c].owner) == self.side(x.by) || !self.cards[c].zone.field() || !self.has(c, &Static::CantBeChosenByEnemyCommand));
        }
        all
    }
    /// The players an instruction names. "Enemy" is all of them, in turn order (12-2-6).
    pub(crate) fn whom(&self, x: &Ctx, who: Who) -> Vec<Player> {
        match who {
            Who::You => vec![x.player], Who::Each => self.players(), Who::Enemy => self.enemies(x.player),
            Who::Killer => self.last(x.this).and_then(|s| s.cause).and_then(|k| match k { Cause::Battle(o) => Some(self.cards[self.objs[o.0 as usize]].owner), Cause::Damage(_, p) | Cause::Effect(_, p) => Some(p), Cause::Rules => None })
                .filter(|&p| self.order.contains(&self.side(p))).into_iter().collect(),
            Who::Chosen => x.chosen.filter(|&p| self.order.contains(&self.side(p))).into_iter().collect(),
            Who::YouAndKiller => { let by = self.whom(x, Who::Killer); self.players().into_iter().filter(|p| *p == x.player || by.contains(p)).collect() }
            Who::Hit => x.hit.filter(|s| self.order.contains(s)).map_or(vec![], |s| self.sides[s].clone()),
        }
    }
    /// The same as sides: what a team has in common is hit once.
    pub(crate) fn whom_sides(&self, x: &Ctx, who: Who) -> Vec<SideId> {
        let mut out: Vec<SideId> = self.whom(x, who).into_iter().map(|p| self.side(p)).collect();
        out.dedup();
        out
    }

    // ---- doing it
    pub fn apply(&mut self, a: Action) -> Result<(), Illegal> {
        if !self.offers().contains(&a) { return Err(Illegal(a)) }
        let p = a.player;
        match a.act {
            Act::Concede => {
                let (open, asker) = (self.ask.take(), self.asker());
                self.log.push(Ev::Concede { player: p });
                // Nothing can replace it (1-2-5).
                let s = self.side(p);
                self.eliminate(vec![(s, None)]);
                self.run();
                // Somebody else's choice that is half made stays half made, if it is still the same one: what was picked for an effect that is gone is gone with it (12-2-5-2, OQ-42).
                let same = asker == self.asker();
                if let (Some(old), Some(new), true) = (open, &mut self.ask, same) {
                    if (old.player, old.why, old.max) == (new.player, new.why, new.max) && old.picked.iter().all(|o| new.options.contains(o)) {
                        let same = |a: &[Obj], b: &[Obj]| { let mut v = [a.to_vec(), b.to_vec()]; v.iter_mut().for_each(|l| l.sort()); v[0] == v[1] };
                        if same(&old.hidden, &new.hidden) { new.picked = old.picked; new.hidden = old.hidden }
                    }
                }
                return Ok(());
            }
            Act::Pick(_) | Act::Done => {
                let effect = self.asking();
                let mut ask = self.ask.take().unwrap();
                if let Act::Pick(o) = a.act { ask.picked.push(o) }
                let ordered = matches!(ask.why, Why::OrderCards);
                if ordered && ask.picked.len() + 1 == ask.options.len() { let last = *ask.options.iter().find(|o| !ask.picked.contains(o)).unwrap(); ask.picked.push(last) }
                if a.act == Act::Done || ask.picked.len() == ask.max {
                    self.note(&ask, effect);
                    self.answer = Some(ask.picked.iter().map(|&o| if let Opt::Hidden(i) = o { Opt::Card(ask.hidden[i]) } else { o }).collect());
                } else { self.ask = Some(ask); return Ok(()) }
            }
            Act::EndMain => { self.ask = None; self.stack.pop(); self.stack.push(Task::Step(Step::EndAction)) }
            _ => {
                self.ask = None;
                if let Some(Task::Actions { side, mut passed }) = self.stack.last().cloned() {
                    self.stack.pop();
                    if a.act == Act::Pass { self.log.push(Ev::Pass { player: p }); passed.push(side) } else { passed.clear() }
                    let next = self.next_side(side);
                    self.stack.push(Task::Actions { side: next, passed });
                }
                match a.act {
                    Act::Play(o) => self.play(p, o, None, None),
                    Act::Pair(o, u) => self.play(p, o, Some(u), None),
                    Act::PlayFor(o, u) => self.play(p, o, None, Some(u)),
                    Act::Activate(o, i) => self.activate(p, o, i),
                    Act::Attack(o, t) => self.attack(o, t),
                    _ => {}
                }
            }
        }
        self.run();
        Ok(())
    }
    /// `on`: under this Unit; `by`: destroying this one instead of paying.
    fn play(&mut self, p: Player, o: Obj, on: Option<Obj>, by: Option<Obj>) {
        let c = self.get(o).unwrap();
        let cost = self.price_of(c, on.and_then(|u| self.get(u))).1 as usize;
        let less = self.def(c).abilities.iter().find_map(|a| if let When::PlayAsFor(_, n) = &a.on { Some(*n as usize) } else { None });
        self.log.push(Ev::Reveal { player: p, card: self.cards[c].def });
        let card = self.shift(&[c], Zone::Limbo, false)[0];
        self.stack.push(Task::Finish { card, on });
        let Some(u) = by else { return self.stack.push(Task::Pay { player: p, cost }) };
        if let Some(cost) = less {
            let h = self.get(u).unwrap();
            self.shift(&[h], Zone::Trash, false);
            return self.stack.push(Task::Pay { player: p, cost });
        }
        // Its effect of being destroyed waits until the card has been played (SO-6).
        let (unit, cause) = (self.get(u).unwrap(), Cause::Effect(card, p));
        assert!(self.instead(Would::BeDestroyed, cause, &[u], &[], &[]).is_empty(), "OQ-35: what happens to a card when the Unit destroyed for it is saved is not settled");
        self.happen(Would::BeDestroyed, &[unit], cause, None);
    }
    fn activate(&mut self, p: Player, o: Obj, i: usize) {
        let c = self.get(o).unwrap();
        let (key, a) = self.usable(c).swap_remove(i);
        self.log.push(Ev::Use { player: p, card: self.cards[c].def });
        if a.once { self.used.push((o, key)) }
        let card = if a.cost.contains(&Cost::DiscardThis) { self.shift(&[c], Zone::Trash, false)[0] } else { o };
        self.begin(key, Ctx::new(p, o, card, if key == Key::Support { Source::Support } else { Source::Ability }), &a.text);
        // Cards destroyed for one price are destroyed together, this one among them.
        let others = a.cost.iter().any(|x| matches!(x, Cost::Destroy(..) | Cost::DestroyUnlike(..)));
        for x in a.cost.iter().rev() {
            // Resting or destroying the card for the cost is done by its effect, so something else may happen instead (Q417).
            let would = match x { Cost::Resources(n) => { self.paid(p, o, *n); self.stack.push(Task::Pay { player: p, cost: *n as usize }); continue } Cost::Discard(f) => { self.stack.push(Task::DiscardFor { player: p, fits: f.clone() }); continue }
                Cost::Destroy(n, side, f) | Cost::DestroyUnlike(n, side, f) => { self.stack.push(Task::DestroyFor { player: p, this: o, n: *n, sel: Sel(*side, At::Battle, f.clone()), unlike: matches!(x, Cost::DestroyUnlike(..)), picked: vec![], too: a.cost.contains(&Cost::DestroyThis) }); continue }
                Cost::DiscardThis => continue, Cost::DestroyThis if others => continue,
                Cost::Exile(..) | Cost::Rest(..) => { self.stack.push(Task::Price { player: p, this: o, cost: x.clone() }); continue } Cost::BottomThis => { let all = self.with_pilots(&[c]); let g = self.objs_of(&all); self.stack.push(Task::ToBottom { groups: vec![(p, g)], sorted: 0, random: false }); continue }
                Cost::RestThis => Would::BeRestedByUnit, Cost::DestroyThis => Would::BeDestroyed };
            self.happen(would, &[c], Cause::Effect(o, p), None);
        }
    }
    fn attack(&mut self, o: Obj, target: Target) {
        let c = self.get(o).unwrap();
        self.cards[c].rested = true;
        self.begin_battle(o, target, false);
        self.step(Step::Attack);
        self.stack.push(Task::Battle(Step::Block));
        let side = self.side(self.cards[c].owner);
        self.deeds.push(Done::Attacked(side));
        self.fire(On::Attacks, &[o], &[]);
        match target { Target::Side(_) => self.fire(On::AttacksPlayer, &[o], &[]), Target::Unit(u) => { let foe = self.cards[self.objs[u.0 as usize]].owner; self.fire(On::AttacksUnit, &[o], &[foe]); self.fire(On::Attacked, &[u], &[]) } }
    }
    pub(crate) fn begin_battle(&mut self, attacker: Obj, target: Target, by_effect: bool) {
        self.ids += 1;
        let id = self.ids;
        self.battles.push(Battle { id, attacker, target, named: target, by_effect });
        let a = self.cards[self.get(attacker).unwrap()].def;
        let t = match target { Target::Side(s) => Err(s), Target::Unit(u) => Ok(self.cards[self.get(u).unwrap()].def) };
        self.log.push(Ev::Battle { attacker: a, target: t, by_effect });
    }

    /// Starts a made-up position at a step of the active side's turn: for tests and puzzles.
    pub fn begin_at(&mut self, step: Step) {
        for p in 0..self.seats.len() {
            let deck = self.objs_of(&self.seats[p].deck.clone());
            self.unlook(p, &deck);
        }
        self.started = true;
        self.step = step;
        // It may be called again for another side: a question of the first call is not one of this position.
        (self.ask, self.answer) = (None, None);
        self.stack = vec![Task::Step(step)];
        self.run();
    }

    // ---- the loop
    pub(crate) fn run(&mut self) {
        while self.outcome.is_none() && self.ask.is_none() {
            // Rules management comes first, in the middle of anything (11-1-2). What several players do one after the other counts as done at the same
            // time (Q319 to Q321, Q331, SO-124), so there it waits until all have done their part, and then looks at everybody together (11-2-1).
            let together = self.stack.iter().any(|t| matches!(t, Task::EachDo { .. }));
            if self.answer.is_none() && !together && self.manage() { continue }
            let quiet = self.stack.last().expect("the stack never runs empty").quiet();
            if quiet && !self.waiting.is_empty() && !self.fought_out() { self.next_waiting(); continue }
            // An effect that has waited since before a battle an effect began may still speak of cards that have left.
            if quiet && self.waiting.is_empty() { self.snaps.clear() }
            let t = self.stack.pop().unwrap();
            self.exec(t);
            debug_assert!(self.answer.is_none(), "an answer nobody read");
        }
    }
    /// Whether a battle that an effect began ends next, though something waits: nothing of that has triggered in it.
    fn fought_out(&self) -> bool {
        matches!(self.stack.last(), Some(Task::Battle(Step::BattleEnd))) && self.battles.last().is_some_and(|b| b.by_effect) && self.waiting.iter().all(|w| w.generation < *self.inner.last().unwrap())
    }
    /// Asks and keeps the task for the answer.
    pub(crate) fn ask(&mut self, back: Task, player: Player, why: Why, options: Vec<Opt>, min: usize, max: usize) {
        debug_assert!(options.len() >= min);
        self.stack.push(back);
        self.ask = Some(Ask { player, why, options, min, max, picked: vec![], effects: vec![], places: vec![], hidden: vec![] });
    }
    /// Asks for one of several effects; `cards`: the definition of the card each comes from, `places`: where it stands.
    fn ask_effect(&mut self, back: Task, player: Player, why: Why, cards: Vec<usize>, places: Vec<Place>, or_none: bool) {
        let mut o: Vec<Opt> = (0..cards.len()).map(Opt::Effect).collect();
        if or_none { o.push(Opt::No) }
        self.ask(back, player, why, o, 1, 1);
        let ask = self.ask.as_mut().unwrap();
        (ask.effects, ask.places) = (cards, places);
    }
    fn step(&mut self, s: Step) { self.step = s; let side = self.active; self.log.push(Ev::Step { step: s, side }) }
    fn members(&self) -> Vec<Player> { self.sides[self.active].clone() }

    fn exec(&mut self, t: Task) {
        match t {
            Task::ChooseFirst(by) => {
                // Somebody may have conceded already.
                let by = if self.order.contains(&self.side(by)) { by } else { self.leader(self.order[0]) };
                let royale = self.cfg.mode.royale();
                let Some(a) = self.answer.take() else {
                    let options = if royale { self.players().into_iter().map(Opt::Player).collect() } else { vec![Opt::Yes, Opt::No] };
                    return self.ask(Task::ChooseFirst(by), by, Why::GoFirst, options, 1, 1);
                };
                let me = self.side(by);
                let first = match a[0] { Opt::Player(p) => self.side(p), Opt::Yes => me, _ => self.next_side(me) };
                self.order = self.from_side(first);
                self.active = first;
                for t in [Task::Bases, Task::PlaceShields] { self.stack.push(t) }
                let players = self.players();
                let team = self.cfg.mode == Mode::Team && self.cfg.rules.new(Switch::TeamRedraw);
                // Before 1.10.0 a team's players answer one by one, the leader first (OQ-17).
                let redraw = if team { Task::RedrawTeam(self.order.clone(), vec![]) } else { Task::Redraw(players) };
                self.stack.push(redraw);
                self.stack.push(Task::StartingHands);
                if royale { self.stack.push(Task::Direction) }
            }
            Task::Direction => {
                let Some(a) = self.answer.take() else { let p = self.leader(self.active); return self.ask(t, p, Why::Direction, vec![Opt::Mode(0), Opt::Mode(1)], 1, 1) };
                // 0: clockwise, the order of the seats; 1: counterclockwise.
                if a[0] == Opt::Mode(1) {
                    self.order[1..].reverse();
                    let players = self.players();
                    for t in &mut self.stack { if let Task::Redraw(p) = t { *p = players.clone() } }
                }
            }
            Task::StartingHands => for p in self.players() { self.draw(p, 5) },
            Task::Redraw(mut players) => {
                if players.is_empty() { return }
                let Some(a) = self.answer.take() else { let p = players[0]; return self.ask(Task::Redraw(players), p, Why::Redraw, vec![Opt::Yes, Opt::No], 1, 1) };
                let p = players.remove(0);
                self.log.push(Ev::Redraw { player: p, redraw: a[0] == Opt::Yes });
                if a[0] == Opt::Yes { self.redraw(&[p]) }
                if !players.is_empty() { self.stack.push(Task::Redraw(players)) }
            }
            Task::RedrawTeam(mut sides, mut answers) => {
                let team = self.sides[sides[0]].clone();
                if let Some(a) = self.answer.take() {
                    self.log.push(Ev::Redraw { player: team[answers.len()], redraw: a[0] == Opt::Yes });
                    answers.push(a[0] == Opt::Yes);
                }
                if answers.len() < team.len() { let p = team[answers.len()]; return self.ask(Task::RedrawTeam(sides, answers), p, Why::Redraw, vec![Opt::Yes, Opt::No], 1, 1) }
                let who: Vec<Player> = team.into_iter().zip(answers).filter(|x| x.1).map(|x| x.0).collect();
                self.redraw(&who);
                sides.remove(0);
                if !sides.is_empty() { self.stack.push(Task::RedrawTeam(sides, vec![])) }
            }
            Task::PlaceShields => for s in self.order.clone() {
                let mut who = self.sides[s].clone();
                // The left player's first card is the bottom one; before 2026-02-06 the leader's.
                if who.len() > 1 && self.cfg.rules.new(Switch::TeamShieldOrder) { who.reverse() }
                for _ in 0..if who.len() > 1 { 4 } else { 6 } { for &p in &who { let c = self.seats[p].deck[0]; self.shift(&[c], Zone::Shields, false); } }
            },
            Task::Bases => {
                let ex = self.ex;
                for s in self.order.clone() { let p = self.leader(s); self.opening(ex.0, p, Zone::Base); }
                // One for each player of the second team (OQ-18).
                for s in self.order[1..].to_vec() { for p in self.sides[s].clone() { self.opening(ex.1, p, Zone::Resources); } }
                self.started = true;
                let first = self.active;
                self.stack.push(Task::Begin(first));
            }
            Task::Begin(s) => {
                self.active = s;
                self.turn += 1;
                self.used.clear();
                self.deeds.clear();
                // What a trigger of the cleanup step gave "during this turn" is over before the next one, and that triggers nothing (OQ-10).
                self.end_turn_effects();
                self.stack.push(Task::Step(Step::Active));
            }
            Task::Step(s) => self.turn_step(s),
            Task::HandLimit(p) => {
                let n = self.seats[p].hand.len();
                if n <= 10 { return }
                let Some(a) = self.answer.take() else { let o = self.opts(&self.seats[p].hand.clone()); return self.ask(t, p, Why::Discard, o, n - 10, n - 10) };
                let cards = self.picked(&a);
                self.shift(&cards, Zone::Trash, false);
            }
            Task::DrawOne(p) => self.draw(p, 1),
            Task::DestroyFor { player, this, n, sel, unlike, mut picked, too } => {
                if let Some(a) = self.answer.take() { let c = self.picked(&a); picked.append(&mut self.objs_of(&c)) }
                let options = if picked.len() < n as usize { self.destroyable(player, this, &sel, unlike, &picked, n) } else { vec![] };
                if options.is_empty() { let c: Vec<Cid> = picked.iter().copied().chain(too.then_some(this)).filter_map(|o| self.get(o)).collect(); return self.happen(Would::BeDestroyed, &c, Cause::Effect(this, player), None) }
                let o = self.opts(&options);
                self.ask(Task::DestroyFor { player, this, n, sel, unlike, picked, too }, player, Why::Target, o, 1, 1)
            }
            Task::DiscardFor { player, fits } => {
                let hand = self.price(player, &fits, None);
                let Some(a) = self.answer.take() else { let o = self.opts(&hand); return self.ask(Task::DiscardFor { player, fits }, player, Why::Discard, o, 1, 1) };
                let c = self.picked(&a);
                self.shift(&c, Zone::Trash, false);
            }
            Task::Actions { side, passed } => {
                // It ends when everybody who is still in the game has passed since the last action (9-4, 12-2-8).
                if self.order.iter().all(|s| passed.contains(s)) { return }
                let p = self.leader(side);
                self.ask(Task::Actions { side, passed }, p, Why::Action, vec![], 0, 0)
            }
            Task::Battle(s) => self.battle_step(s),
            Task::AskBlock(sides) => self.ask_block(sides),
            Task::Blocked(o) => if let Some(c) = self.on_field(o) {
                self.battles.last_mut().unwrap().target = Target::Unit(o);
                self.log.push(Ev::Block { player: self.cards[c].owner, card: self.cards[c].def });
                self.fire(On::Blocks, &[o], &[]);
            },
            Task::HitBack => {
                let b = self.battles.last().unwrap().clone();
                let foe = match b.target { Target::Side(s) => self.areas[s].base.first().copied(), Target::Unit(u) => self.on_field(u) };
                if let (Some(f), Some(a)) = (foe, self.on_field(b.attacker)) { let hit = self.hit(a, self.ap(f), Cause::Battle(self.obj(f))); self.deal(vec![hit], None) }
            }
            Task::Price { player: p, this, cost } => {
                let cards = self.payable(p, this, &cost);
                let (Cost::Exile(n, _) | Cost::Rest(n, ..)) = cost else { unreachable!() };
                let k = cards.len().min(n as usize);
                let why = if matches!(cost, Cost::Exile(..)) { Why::Development } else { Why::Target };
                let Some(a) = self.answer.take() else { let o = self.opts(&cards); return self.ask(Task::Price { player: p, this, cost }, p, why, o, k, k) };
                let c = self.picked(&a);
                if matches!(cost, Cost::Exile(..)) { self.shift(&c, Zone::Removal, false); } else { self.happen(Would::BeRestedByUnit, &c, Cause::Effect(this, p), None) }
            }
            Task::Pay { player: p, cost } => {
                let ex: Vec<Cid> = self.seats[p].resources.iter().copied().filter(|&c| !self.cards[c].rested && self.def(c).token).collect();
                let normal: Vec<Cid> = self.seats[p].resources.iter().copied().filter(|&c| !self.cards[c].rested && !self.def(c).token).collect();
                let (lo, hi) = (cost.saturating_sub(normal.len()), cost.min(ex.len()));
                let k = match self.answer.take() {
                    Some(a) => match a[0] { Opt::Num(k) => k as usize, _ => unreachable!() },
                    None if lo < hi => return self.ask(t, p, Why::ExForCost, (lo..=hi).map(|n| Opt::Num(n as i32)).collect(), 1, 1),
                    None => lo,
                };
                for &c in &normal[..cost - k] { self.cards[c].rested = true }
                if cost > 0 { self.log.push(Ev::Pay { player: p, normal: cost - k, ex: k }) }
                // A used EX Resource leaves the game (5-17-3-2-3).
                self.shift(&ex[..k], Zone::Outside, false);
                // What is paid for is played next, unless it is the cost of an effect.
                if let (true, Some(&Task::Finish { card, .. })) = (k > 0, self.stack.last()) { self.ex_paid.push(card) }
                if k > 0 { self.fire(On::ExUsed, &[], &[p]) }
            }
            Task::Finish { card, on } => {
                let c = self.get(card).unwrap();
                let p = self.cards[c].owner;
                match (on, self.def(c).kind) {
                    (Some(u), _) => {
                        // The Unit may be gone by now, for its HP can hang on the hand the Pilot has just left. The card was played, so it goes where played cards go (OQ-39).
                        match self.get(u) { Some(u) => self.pair(c, u), None => { self.shift(&[c], Zone::Trash, false); } }
                    }
                    (_, Kind::Command) => {
                        // Effect, then the card moves, then what it triggered (OQ-3).
                        self.stack.push(Task::CardDone { card, main: false });
                        self.command_used(p, card);
                        let text = self.def(c).command().unwrap().text.clone();
                        self.begin(self.printed(c, false, &text), Ctx::new(p, card, card, Source::Command), &text);
                    }
                    _ => self.stack.push(Task::Arrive { player: p, cards: vec![card], tokens: vec![], rested: false }),
                }
            }
            Task::Played { card, seen, .. } => {
                let about = vec![self.obj(self.objs[card.0 as usize])];
                self.enter(seen.into_iter().map(|w| Waiting { about: about.clone(), ..w }).collect());
            }
            Task::CardDone { card, main } => if let Some(c) = self.get(card).filter(|&c| self.cards[c].zone == Zone::Limbo) { let o = self.shift(&[c], Zone::Trash, false)[0]; if main { self.stack.push(Task::AfterCommand(o)) } },
            Task::AfterCommand(o) => if let Some(c) = self.get(o).filter(|&c| self.cards[c].zone == Zone::Trash) {
                let (text, x) = (self.def(c).abilities.iter().find(|a| a.on == When::AfterCommand).map(|a| a.text.clone()), Ctx::new(self.cards[c].owner, o, o, Source::Command));
                if let Some(text) = text.filter(|t| self.text_ok(&x, t)) { self.begin(self.printed(c, true, &text), x, &text) }
            },
            Task::Arrive { player, cards, tokens, rested } => self.arrive(player, cards, tokens, rested),
            Task::Order(list) => {
                let Some(a) = self.answer.take() else {
                    // In a team the leader settles the order between teammates (OQ-19); one's own effects one orders oneself (10-1-6-5).
                    let p = self.waiting[list[0]].player;
                    let who = if list.iter().all(|&i| self.waiting[i].player == p) { p } else { self.leader(self.side(p)) };
                    let cards = list.iter().map(|&i| self.face(self.waiting[i].card)).collect();
                    let places = list.iter().map(|&i| self.place_of(&self.waiting[i])).collect();
                    return self.ask_effect(Task::Order(list), who, Why::OrderEffects, cards, places, false);
                };
                if let Opt::Effect(i) = a[0] { self.take_waiting(list[i]) }
            }
            Task::Resolve(w) => self.resolve(w),
            Task::Develop(w) => self.develop(w),
            Task::Agreed(_) => unreachable!("taken away with its question"),
            Task::Deal { hits, ctx } => self.deal(hits, ctx),
            Task::Event { id, would, cards } => self.event(id, would, cards),
            Task::Defeat { id, sides } => self.defeat(id, sides),
            Task::Part { ctx, part } => {
                let x = self.ctx(ctx);
                let run = match &part {
                    Part::Do(_) | Part::Then(_) => { x.first = None; true }
                    // In a chain of these each one speaks of the last part that was carried out; `IfNot` of the one before the chain.
                    Part::IfYouDo(_) => { x.first.get_or_insert(x.done); x.done }
                    Part::IfNot(_) => !x.first.unwrap_or(x.done),
                };
                if !run { return }
                x.done = true;
                self.push_ops(ctx, part.ops());
            }
            Task::Forget { ctx, slots } => self.ctx(ctx).slots.retain(|s| !slots.contains(&s.0)),
            Task::AnyMay { ctx, mut players, ops } => {
                if let Some(a) = self.answer.take() {
                    if a[0] == Opt::Yes { let x = Ctx { agreed: Some(ctx), ..self.as_player(ctx, players[0]) }; return self.start(x, &[Part::Do(ops)], self.origin.get(&ctx).copied()) }
                    players.remove(0);
                }
                while let Some(&p) = players.first() {
                    if self.feasible(&self.as_player(ctx, p), &ops) { return self.ask(Task::AnyMay { ctx, players, ops }, p, Why::May, vec![Opt::Yes, Opt::No], 1, 1) }
                    players.remove(0);
                }
                self.failed(ctx);
            }
            Task::Op { ctx, op } => self.op(ctx, op),
            Task::End { ctx } => {
                self.origin.remove(&ctx);
                let undone: Vec<u32> = self.ctxs.iter().filter(|x| x.id == ctx && !x.done).filter_map(|x| x.agreed).collect();
                for x in undone { self.failed(x) }
                self.ctxs.retain(|x| x.id != ctx)
            }
            Task::EachDo { ctx, mut players, ops, once } => {
                if players.is_empty() { if !once.fall.is_empty() { self.condemn(Would::BeDestroyed, once.fall) } return }
                let x = self.as_player(ctx, players.remove(0));
                self.stack.push(Task::EachDo { ctx, players, ops: ops.clone(), once });
                self.start(x, &[Part::Do(ops)], self.origin.get(&ctx).copied());
            }
            Task::EachChoose { ctx, slot, mut players, sel, n, by } => {
                if let Some(a) = self.answer.take() { players.remove(0); let mut o = cards_of(&a); self.slot(ctx, &slot).append(&mut o) }
                while let Some(&p) = players.first() {
                    let mut options = self.candidates(&self.as_player(ctx, by.unwrap_or(p)), &sel);
                    if by.is_some() { options.retain(|&c| self.cards[c].owner == p) }
                    // Fewer than asked for are chosen from one's own hand only, and before 1.1.0 (Q556).
                    let partly = sel.1 == At::Hand || self.cfg.rules.old(Switch::ChooseAsMany);
                    let k = if partly || options.len() >= n as usize { options.len().min(n as usize) } else { 0 };
                    // Whether a card of the hand fits, only its player can say (OQ-53).
                    let unseen = sel.1 == At::Hand && !sel.2.is_empty() && !self.seats[p].hand.is_empty();
                    if k > 0 || unseen { let o = self.opts(&options); return self.ask(Task::EachChoose { ctx, slot, players, sel, n, by }, by.unwrap_or(p), Why::Target, o, k, k) }
                    players.remove(0);
                }
                if self.slot(ctx, &slot).is_empty() { self.failed(ctx) }
            }
            Task::ToBottom { mut groups, mut sorted, random } => {
                if let Some(a) = self.answer.take() { groups[sorted].1 = cards_of(&a); sorted += 1 }
                while let Some((p, cards)) = groups.get_mut(sorted) {
                    if random {
                        // The player who has looked at them knows how they lay, so that order must not steer the new one, and the log must not show it (5-13-1).
                        let mut c: Vec<Cid> = cards.iter().filter_map(|&o| self.get(o)).collect();
                        c.sort_by_key(|&c| (self.cards[c].def, c));
                        self.rng.shuffle(&mut c);
                        for &c in &c { self.cards[c].known = 0 }
                        *cards = self.objs_of(&c);
                    } else if cards.len() > 1 {
                        let (p, o, n) = (*p, cards.iter().map(|&o| Opt::Card(o)).collect(), cards.len());
                        return self.ask(Task::ToBottom { groups, sorted, random }, p, Why::OrderCards, o, n, n);
                    }
                    sorted += 1;
                }
                // One event, whoever owns the cards: nobody judges what is left on the field in between.
                let c: Vec<Cid> = groups.iter().flat_map(|g| &g.1).filter_map(|&o| self.get(o)).collect();
                self.shift(&c, Zone::Deck, true);
            }
        }
    }
    pub(crate) fn pair(&mut self, pilot: Cid, unit: Cid) {
        let p = self.cards[pilot].owner;
        self.shift(&[pilot], Zone::Battle, false);
        self.seats[p].battle.retain(|&x| x != pilot);
        (self.cards[pilot].unit, self.cards[unit].pilot) = (Some(unit), Some(pilot));
        let o = self.obj(unit);
        self.fire(On::Paired, &[o], &[]);
        if self.linked(unit) { self.fire(On::Linked, &[o], &[]) }
    }
    pub(crate) fn opts(&self, cards: &[Cid]) -> Vec<Opt> { cards.iter().map(|&c| Opt::Card(self.obj(c))).collect() }
    pub(crate) fn picked(&self, a: &[Opt]) -> Vec<Cid> { cards_of(a).into_iter().filter_map(|o| self.get(o)).collect() }
    /// Cards that leave the deck together leave it as one event (4-2-3).
    pub(crate) fn draw(&mut self, p: Player, n: usize) {
        let d = &self.seats[p].deck;
        let cards = d[..n.min(d.len())].to_vec();
        self.shift(&cards, Zone::Hand, false);
    }
    fn redraw(&mut self, players: &[Player]) {
        for &p in players { let hand = self.seats[p].hand.clone(); self.shift(&hand, Zone::Deck, true); }
        for &p in players { self.draw(p, 5) }
        for &p in players { self.shuffle(p) }
    }
    pub(crate) fn shuffle(&mut self, p: Player) {
        let mut d = std::mem::take(&mut self.seats[p].deck);
        self.rng.shuffle(&mut d);
        for &c in &d { self.new_obj(c); }
        self.seats[p].deck = d;
        self.log.push(Ev::Shuffle { player: p });
    }

    fn turn_step(&mut self, s: Step) {
        if s != Step::TurnOver && !(s == Step::Main && self.step == Step::Main) { self.step(s) }
        let who = self.members();
        match s {
            Step::Active => {
                let base = self.areas[self.active].base.clone();
                let all: Vec<Cid> = who.iter().flat_map(|&p| [&self.seats[p].battle, &self.seats[p].resources]).flatten().chain(&base).copied().filter(|&c| self.can_ready(c)).collect();
                self.stack.push(Task::Step(Step::Start));
                self.ready(&all);
            }
            Step::Start => { self.stack.push(Task::Step(Step::Draw)); self.fire(On::TurnStart, &[], &who) }
            Step::Draw => {
                // The start phase is over.
                let gone: Vec<u32> = self.mods.iter().filter(|m| m.until == Until::NextStart && self.on_field(m.on).is_none_or(|c| self.side(self.cards[c].owner) == self.active)).map(|m| m.id).collect();
                self.mods.retain(|m| !gone.contains(&m.id));
                self.stack.push(Task::Step(Step::Resource)); for &p in who.iter().rev() { self.stack.push(Task::DrawOne(p)) }
            }
            Step::Resource => { self.stack.push(Task::Step(Step::Main)); for &p in &who { self.place_resources(p, 1, false); } }
            Step::Main => self.ask(Task::Step(s), who[0], Why::Main, vec![], 0, 0),
            Step::EndAction => { self.stack.push(Task::Step(Step::End)); let side = self.next_side(self.active); self.stack.push(Task::Actions { side, passed: vec![] }) }
            Step::End => {
                self.stack.push(Task::Step(Step::Hand));
                self.fire(On::TurnEnd, &[], &who);
                for &p in &who {
                    for c in self.seats[p].battle.clone() {
                        let n = self.keyword(c, Keyword::Repair);
                        if self.cards[c].damage > 0 && n > 0 { let o = self.obj(c); self.wait(p, o, Fired::Repair, n) }
                    }
                }
            }
            Step::Hand => { self.stack.push(Task::Step(Step::Cleanup)); for &p in who.iter().rev() { self.stack.push(Task::HandLimit(p)) } }
            Step::Cleanup => {
                self.stack.push(Task::Step(Step::TurnOver));
                let mut objs = each_once(self.mods.iter().filter(|m| m.until == Until::Turn).map(|m| m.on));
                self.end_turn_effects();
                objs.retain(|&o| self.on_field(o).is_some());
                if !objs.is_empty() { self.fire(On::TurnEffectEnded, &objs, &[]) }
            }
            Step::TurnOver => {
                let next = self.next_side(self.active);
                self.stack.push(Task::Begin(next));
            }
            _ => unreachable!(),
        }
    }
    fn end_turn_effects(&mut self) { self.mods.retain(|m| m.until != Until::Turn); self.passes.retain(|m| m.until != Until::Turn); self.guards.retain(|m| m.until != Until::Turn); self.standing.clear(); self.felled.clear(); self.ex_paid.clear() }
    pub(crate) fn can_ready(&self, c: Cid) -> bool { self.cards[c].rested && !(matches!(self.step, Step::Active | Step::Start) && self.has(c, &Static::StaysRested)) && !self.has(c, &Static::CantReady) }
    /// Whether an effect of this player can set it active.
    pub(crate) fn may_ready(&self, c: Cid, p: Player) -> bool { self.can_ready(c) && !self.applied(c, ALL_VALUES).iter().any(|(s, by)| *s == Static::CantBeReadiedByEnemies && self.side(*by) != self.side(p)) }
    pub(crate) fn ready(&mut self, cards: &[Cid]) {
        for &c in cards { self.cards[c].rested = false }
        let objs: Vec<Obj> = cards.iter().map(|&c| self.obj(c)).collect();
        if !objs.is_empty() { self.log.push(Ev::Ready { cards: self.defs_of(cards) }); self.fire(On::SetActive, &objs, &[]) }
    }
    pub(crate) fn defs_of(&self, cards: &[Cid]) -> Vec<usize> { cards.iter().map(|&c| self.cards[c].def).collect() }
    /// Returns how many it was.
    /// How many EX Resources and how many cards of the Resource Deck a player can still place: 15 Resources at most, 5 of them EX.
    pub(crate) fn ex_room(&self, p: Player) -> usize {
        let r = &self.seats[p].resources;
        5usize.saturating_sub(r.iter().filter(|&&c| self.def(c).token).count()).min(15usize.saturating_sub(r.len()))
    }
    fn resource_room(&self, p: Player) -> usize { 15usize.saturating_sub(self.seats[p].resources.len()).min(self.seats[p].resource_deck.len()) }
    pub(crate) fn place_resources(&mut self, p: Player, n: usize, rested: bool) -> usize {
        let cards = self.seats[p].resource_deck[..n.min(self.resource_room(p))].to_vec();
        if !cards.is_empty() {
            self.shift(&cards, Zone::Resources, false);
            for &c in &cards { self.cards[c].rested = rested }
            self.fire(On::ResourcePlaced, &[], &[p]);
        }
        cards.len()
    }

    // ---- battle
    /// Attacker or target has left, so the battle ends (8-2-4, 8-3-5, 8-4-2).
    fn broken(&self) -> bool {
        let b = self.battles.last().unwrap();
        self.on_field(b.attacker).is_none() || match b.target { Target::Unit(u) => self.on_field(u).is_none(), Target::Side(s) => !self.order.contains(&s) }
    }
    fn battle_step(&mut self, s: Step) {
        let s = if self.broken() { Step::BattleEnd } else { s };
        if s == Step::BattleEnd && self.battles.last().unwrap().by_effect {
            // The step in which the effect began it goes on (8-6-2, OQ-23).
            self.log.push(Ev::Step { step: s, side: self.active });
            self.inner.pop();
        } else { self.step(s) }
        match s {
            Step::Block => {
                self.stack.push(Task::Battle(Step::BattleAction));
                let b = self.battles.last().unwrap();
                let hit = match b.target { Target::Side(s) => s, Target::Unit(u) => self.side(self.cards[self.get(u).unwrap()].owner) };
                if self.keyword(self.get(b.attacker).unwrap(), Keyword::HighManeuver) > 0 { return }
                // Before 1.10.0 every player who is not active is asked in turn (OQ-15).
                let all = self.cfg.mode.royale() && self.cfg.rules.old(Switch::RoyaleBlockerScope);
                let sides = if all { self.from_side(self.active)[1..].to_vec() } else { vec![hit] };
                self.stack.push(Task::AskBlock(sides));
            }
            Step::BattleAction => {
                self.stack.push(Task::Battle(Step::Damage));
                let side = self.next_side(self.active);
                self.stack.push(Task::Actions { side, passed: vec![] });
            }
            Step::Damage => { self.stack.push(Task::Battle(Step::BattleEnd)); self.battle_damage() }
            Step::BattleEnd => {
                let b = self.battles.pop().unwrap();
                self.mods.retain(|m| m.until != Until::Battle || m.battle != b.id);
                self.passes.retain(|m| m.until != Until::Battle || m.battle != b.id);
                self.guards.retain(|m| m.until != Until::Battle || m.battle != b.id);
            }
            _ => unreachable!(),
        }
    }
    fn ask_block(&mut self, mut sides: Vec<SideId>) {
        if let Some(a) = self.answer.take() {
            if let Some(&o) = cards_of(&a).first() {
                let c = self.get(o).unwrap();
                // <Blocker> is an effect, and it rests the Unit (8-3-1, 13-1-4-1, SO-18), so something else may happen in place of that (Q417).
                self.stack.push(Task::Blocked(o));
                return self.happen(Would::BeRestedByUnit, &[c], Cause::Effect(o, self.cards[c].owner), None);
            }
            sides.remove(0);
        }
        while let Some(&s) = sides.first() {
            let named = self.battles.last().unwrap().named;
            let units: Vec<Cid> = self.sides[s].iter().flat_map(|&p| self.seats[p].battle.clone()).collect();
            let able: Vec<Cid> = units.into_iter().filter(|&c| !self.cards[c].rested && Target::Unit(self.obj(c)) != named && self.keyword(c, Keyword::Blocker) > 0 && !self.has(c, &Static::CantBlock)).collect();
            if !able.is_empty() { let o = self.opts(&able); let p = self.leader(s); return self.ask(Task::AskBlock(sides), p, Why::Block, o, 0, 1) }
            sides.remove(0);
        }
    }
    /// The damage step's damage. The area is looked at now, not when the attack was declared (8-5-2-1).
    pub(crate) fn battle_damage(&mut self) {
        let b = self.battles.last().unwrap().clone();
        let a = self.get(b.attacker).unwrap();
        let ap = self.ap(a);
        let foe = match b.target {
            Target::Unit(u) => self.get(u).unwrap(),
            Target::Side(s) => match self.areas[s].base.first() {
                Some(&base) => base,
                None if ap <= 0 => return,
                None if self.areas[s].shields.is_empty() => { let by = self.cards[a].owner; self.log.push(Ev::PlayerHit { side: s, n: ap, battle: true }); return self.beaten.push((s, by)) }
                None => { let n = if self.keyword(a, Keyword::Suppression) > 0 { 2 } else { 1 }; self.break_shields(&[(s, n)], Cause::Battle(b.attacker)); return }
            },
        };
        let hit = self.hit(foe, ap, Cause::Battle(b.attacker));
        if self.keyword(a, Keyword::FirstStrike) > 0 { self.stack.push(Task::HitBack); return self.deal(vec![hit], None) }
        // A Base hits back with its AP, like a Unit (OQ-4).
        let back = self.hit(a, self.ap(foe), Cause::Battle(self.obj(foe)));
        self.deal(vec![hit, back], None);
    }
    pub(crate) fn hit(&self, c: Cid, n: i32, cause: Cause) -> Hit { Hit { card: self.obj(c), n, cause, weighed: vec![], passed: vec![], settled: false } }
    /// The next one to decide about: the active player's first, then in turn order (1-3-4, 12-2-4).
    fn next_open(&self, open: impl Iterator<Item = (usize, Player)>) -> Option<usize> {
        let order = self.players();
        open.min_by_key(|&(i, p)| (order.iter().position(|&q| q == p), i)).map(|x| x.0)
    }
    /// Damage to Units and Bases as one event. Destruction follows by rules management.
    pub(crate) fn deal(&mut self, mut hits: Vec<Hit>, ctx: Option<u32>) {
        // Whether a Command is at work decides for some protections (3-4-1, SO-12): a [Burst] with a text of its own is none.
        let command = ctx.is_some_and(|x| self.ctxs.iter().any(|y| y.id == x && y.source == Source::Command));
        // All damage of one event is dealt at once (8-5-3-2), so every protection is judged before any of it lies on a card: it may ask for the HP of the other Unit.
        // First what the card itself forbids and takes off (`received`). What is left of battle damage may be passed on, and there it is weighed again (SO-126);
        // each effect that passes it on works once for one event (10-1-9-1, Q494), and so do the protections of a card to which it comes back.
        while let Some(i) = self.next_hit(&hits) {
            let h = &hits[i];
            if !h.weighed.contains(&h.card) {
                let (n, once, next) = self.received(h, command);
                self.used.extend(once);
                self.mods.retain(|m| !next.contains(&m.id));
                hits[i].n = n;
                let card = hits[i].card;
                hits[i].weighed.push(card);
            }
            let h = &hits[i];
            let on = self.takers(h);
            let k = match (on.len(), self.answer.take()) {
                (0, _) => { hits[i].settled = true; continue }
                (1, _) => 0,
                (_, Some(a)) => if let Opt::Effect(k) = a[0] { k } else { 0 },
                _ => {
                    let owner = self.cards[self.get(h.card).unwrap()].owner;
                    let cards: Vec<usize> = on.iter().map(|x| self.cards[self.get(x.1).unwrap()].def).collect();
                    let places = cards.iter().map(|&card| Place { card, what: Stands::Passing }).collect();
                    return self.ask_effect(Task::Deal { hits, ctx }, owner, Why::Replace, cards, places, false);
                }
            };
            hits[i].card = on[k].1;
            hits[i].passed.push(on[k].0);
        }
        let mut done = vec![];
        for h in &hits {
            let c = self.get(h.card).unwrap();
            if h.n <= 0 { if let Some(x) = ctx { self.failed(x) } continue }
            self.cards[c].damage += h.n;
            self.hits.push((h.card, h.cause));
            done.push((h.card, self.cards[c].def, h.n));
        }
        if done.is_empty() { return }
        let objs: Vec<Obj> = done.iter().map(|d| d.0).collect();
        let battle = matches!(hits[0].cause, Cause::Battle(_));
        self.log.push(Ev::Damage { cards: done.iter().map(|d| (d.1, d.2)).collect(), battle });
        self.fire(On::Damaged, &objs, &[]);
        if battle { self.fire(On::DamagedInBattle, &objs, &[]) }
        let foreign = |c: Cid, k: Cause| matches!(k, Cause::Damage(_, by) if self.side(by) != self.side(self.cards[c].owner));
        let objs: Vec<Obj> = hits.iter().filter(|h| objs.contains(&h.card) && foreign(self.objs[h.card.0 as usize], h.cause)).map(|h| h.card).collect();
        let real: Vec<(Obj, Cause)> = hits.iter().filter(|h| done.iter().any(|d| d.0 == h.card)).map(|h| (h.card, h.cause)).collect();
        let by = |f: &dyn Fn(Obj, Cause) -> bool| real.iter().filter(|h| f(h.0, h.1)).map(|h| h.0).collect::<Vec<Obj>>();
        let any = by(&|_, k| matches!(k, Cause::Damage(..)));
        let enemy = by(&|o, k| match k { Cause::Battle(f) => self.side(self.cards[self.objs[f.0 as usize]].owner) != self.side(self.cards[self.objs[o.0 as usize]].owner), k => foreign(self.objs[o.0 as usize], k) });
        self.fire(On::DamagedByEnemyEffect, &objs, &[]);
        self.fire(On::DamagedByEffect, &any, &[]);
        self.fire(On::DamagedByEnemy, &enemy, &[]);
        // Who dealt battle damage to whom (5-21): once for each effect, whatever number of cards it concerns (10-1-6-3).
        let seen = self.watch(|a, x, owner| {
            let When::Deals { by, to } = a else { return None };
            let about = each_once(real.iter().filter_map(|&(o, k)| match k { Cause::Battle(f) if self.meets(by, &[f], &[], x, owner) && self.meets(to, &[o], &[], x, owner) => Some(if *to == Subject::This { f } else { o }), _ => None }));
            (!about.is_empty()).then_some((None, about))
        });
        self.enter(seen);
    }
    /// What is left of damage to a card, the once-per-turn effects this has used, and the timed ones for the next damage only.
    fn received(&self, h: &Hit, command: bool) -> (i32, Vec<(Obj, Key)>, Vec<u32>) {
        let c = self.get(h.card).unwrap();
        let (owner, me) = (self.cards[c].owner, Some(h.card));
        let foreign = |p: Player| self.side(p) != self.side(owner);
        let from = match h.cause { Cause::Battle(o) | Cause::Damage(o, _) | Cause::Effect(o, _) => Some(o), Cause::Rules => None };
        let battle = matches!(h.cause, Cause::Battle(_));
        let effect = matches!(h.cause, Cause::Damage(_, by) if foreign(by));
        // The AP of the other Unit is the one it has now, when the damage would be dealt (SO-3).
        let foe = from.filter(|_| battle).and_then(|o| self.on_field(o)).filter(|&f| self.cards[f].zone == Zone::Battle && foreign(self.cards[f].owner));
        let fights = |l: &[Filter]| foe.is_some_and(|f| l.iter().all(|x| self.passes(f, x, owner, me)));
        let stops = |s: &Static| match s {
            Static::NoBattleDamageFrom(l) => fights(l), Static::NoEffectDamageFrom(l) => effect && from.is_some_and(|o| self.comes_from(o, l, owner, me)),
            Static::NoEnemyEffectDamage => effect, Static::NoEnemyCommandDamage => effect && command, _ => false,
        };
        let less = |s: &Static| match s {
            Static::ReduceDamage(r) => *r,
            Static::Reduce(r, d) => if match d {
                Damage::Enemy => effect || battle && from.is_some_and(|o| foreign(self.cards[self.objs[o.0 as usize]].owner)),
                Damage::EnemyEffect => effect, Damage::EnemyBattle(l) => fights(l), Damage::AnyBattle => battle, Damage::Next => false,
            } { *r } else { 0 },
            _ => 0,
        };
        let (st, side, base) = (self.statics(c), self.side(owner), self.cards[c].zone == Zone::Base);
        // What a card deals more counts for the Unit it hits; damage that was passed on has it already.
        let mut n = h.n + if h.passed.is_empty() { self.more_damage(c, h) } else { 0 };
        // "Can't" comes first (10-1-5-6): what is forbidden uses up no reduction.
        if n <= 0 || st.iter().any(stops) || base && self.guarded(side, h.cause) { return (0, vec![], vec![]) }
        let single = self.single(c);
        if let Some(x) = single.iter().find(|x| x.2.iter().any(stops)) { return (0, vec![(x.0, x.1)], vec![]) }
        // All reductions meet the damage together. Those for one time are used up with it, also where fewer would do (5-21-2, Q488, SO-31, SO-125).
        let (mut once, mut next) = (vec![], vec![]);
        n -= st.iter().map(less).sum::<i32>() + if base { self.area_less(side, h.cause) } else { 0 };
        for (o, key, l) in single {
            let r: i32 = l.iter().map(less).sum();
            if r > 0 { n -= r; once.push((o, key)) }
        }
        for m in &self.mods { if let (true, Static::Reduce(r, Damage::Next)) = (m.on == h.card, &m.what) { n -= r; next.push(m.id) } }
        // The one border that is judged by what is left (Q416).
        if effect && st.iter().any(|s| matches!(s, Static::NoEnemyEffectDamageUpTo(k) if n <= *k)) { n = 0 }
        (n.max(0), once, next)
    }
    /// How much more a card deals to an enemy Unit because of constant effects of its player.
    fn more_damage(&self, c: Cid, h: &Hit) -> i32 {
        let (Cause::Battle(o) | Cause::Damage(o, _)) = h.cause else { return 0 };
        let from = self.objs[o.0 as usize];
        let p = self.cards[from].owner;
        if h.n <= 0 || self.def(c).kind != Kind::Unit || self.side(p) == self.side(self.cards[c].owner) { return 0 }
        self.seats[p].battle.iter().flat_map(|&u| self.statics(u)).map(|s| if let Static::MoreDamage(l, n) = s { if l.iter().all(|f| self.passed(o, f, p, None)) { n } else { 0 } } else { 0 }).sum()
    }
    /// Whether damage comes from a Unit that fits, also when that one has left as the price of its effect or together with the one it destroyed.
    fn comes_from(&self, o: Obj, l: &[Filter], by: Player, this: Option<Obj>) -> bool {
        (self.on_field(o).is_some() || self.last(o).is_some()) && self.passed(o, &Filter::Is(Kind::Unit), by, this) && l.iter().all(|f| self.passed(o, f, by, this))
    }
    /// Whether a timed effect keeps this damage away from the shield area of a side.
    fn guarded(&self, s: SideId, cause: Cause) -> bool {
        let (Cause::Battle(o) | Cause::Damage(o, _)) = cause else { return false };
        self.guards.iter().any(|g| g.less == 0 && g.side == s && self.side(self.cards[self.objs[o.0 as usize]].owner) != s && self.comes_from(o, &g.from, g.by, None))
    }
    /// How much less an effect of an enemy deals to the cards of a shield area.
    fn area_less(&self, s: SideId, cause: Cause) -> i32 { match cause { Cause::Damage(_, by) if self.side(by) != s => self.guards.iter().filter(|g| g.side == s).map(|g| g.less).sum(), _ => 0 } }
    /// Damage of an effect to the first card of these shield areas, the Base or without one the first Shield: one event (Q356, 10-1-6-3).
    pub(crate) fn area_hit(&mut self, sides: &[SideId], n: i32, cause: Cause, ctx: Option<u32>) {
        let (based, bare): (Vec<SideId>, Vec<SideId>) = sides.iter().partition(|&&s| !self.areas[s].base.is_empty());
        let hits = based.iter().map(|&s| self.hit(self.areas[s].base[0], n, cause)).collect();
        let (n, heard) = self.shield_hit(&bare, n, cause);
        if n < bare.len() { if let Some(x) = ctx { self.failed(x) } }
        if !based.is_empty() && !heard.is_empty() { self.blow = Blow { event: 0, heard } }
        self.deal(hits, ctx);
    }
    /// Damage of an effect to the first Shield of these sides. Any damage destroys one, if something is left of it. Returns what `break_shields` does.
    pub(crate) fn shield_hit(&mut self, sides: &[SideId], n: i32, cause: Cause) -> (usize, Vec<(Obj, Key)>) {
        let open: Vec<(SideId, usize)> = sides.iter().filter(|&&s| n > self.area_less(s, cause)).map(|&s| (s, 1)).collect();
        self.break_shields(&open, cause)
    }
    /// Whether the Shields of a side can be destroyed at all by this.
    fn exposed(&self, s: SideId, cause: Cause) -> bool {
        if self.guarded(s, cause) { return false }
        // Units that keep battle damage of enemy Units away from the Shields of their side (GD03-070).
        let Cause::Battle(o) = cause else { return true };
        !self.on_field(o).is_some_and(|f| self.side(self.cards[f].owner) != s && self.field().into_iter().any(|u| {
            let owner = self.cards[u].owner;
            self.side(owner) == s && self.applied(u, ALL_VALUES).iter().any(|(x, _)| matches!(x, Static::GuardShields(l) if l.iter().all(|x| self.passes(f, x, owner, Some(self.obj(u))))))
        }))
    }
    /// So many top Shields of each of these sides are destroyed together: shown, their Bursts wait, the others go to the trash (5-10-3, 13-1-7-4).
    /// Returns how many, and the effects that have triggered for it.
    pub(crate) fn break_shields(&mut self, sides: &[(SideId, usize)], cause: Cause) -> (usize, Vec<(Obj, Key)>) {
        let (mut cards, mut fallen) = (vec![], vec![]);
        for &(s, n) in sides.iter().filter(|x| self.exposed(x.0, cause)) {
            for &c in self.areas[s].shields.iter().take(n) { cards.push(c); fallen.push(Fallen { cause, prey: Prey::Shield, side: s, card: None }) }
        }
        let seen = self.destroyers(&fallen);
        let mut plain = vec![];
        for (&c, o) in cards.iter().zip(self.shift(&cards, Zone::Limbo, false)) {
            let burst = self.def(c).abilities.iter().position(|a| a.on == When::Burst);
            let owner = self.cards[c].owner;
            match burst {
                Some(i) => { let what = Fired::Ability(Key::Printed(o, i), self.def(c).abilities[i].clone()); let w = Waiting { generation: self.generation, player: owner, burst: true, this: o, card: o, hit: None, about: vec![], number: 0, what }; self.waiting.push(w) }
                None => plain.push(c),
            }
        }
        self.shift(&plain, Zone::Trash, false);
        let heard = seen.iter().filter_map(heard_as).collect();
        self.enter(seen);
        (cards.len(), heard)
    }
    fn arrive(&mut self, player: Player, cards: Vec<Obj>, tokens: Vec<usize>, rested: bool) {
        let mut ids: Vec<Cid> = cards.iter().filter_map(|&o| self.get(o)).collect();
        // More than six at once never fit (4-5-4); the rest stays where it is.
        ids.truncate(6);
        let new = tokens.len().min(6 - ids.len());
        let Some(kind) = ids.first().map(|&c| self.def(c).kind).or(tokens.first().map(|&d| self.defs[d].kind)) else { return };
        let zone = if kind == Kind::Base { Zone::Base } else { Zone::Battle };
        let s = self.side(player);
        if zone == Zone::Base { let old = self.areas[s].base.clone(); self.shift(&old, Zone::Trash, false); }
        else {
            // The limit is the team's since 1.4.0; the player whose Unit arrives picks from all of them (OQ-20).
            let group = if self.cfg.rules.new(Switch::TeamUnitLimit) { self.sides[s].clone() } else { vec![player] };
            let units: Vec<Cid> = group.iter().flat_map(|&p| self.seats[p].battle.clone()).collect();
            // Only as many as are needed to stay at six (OQ-12).
            let over = (units.len() + ids.len() + new).saturating_sub(6).min(units.len());
            if over > 0 {
                let Some(a) = self.answer.take() else { let o = self.opts(&units); return self.ask(Task::Arrive { player, cards, tokens, rested }, player, Why::MakeRoom, o, over, over) };
                let out = self.with_pilots(&self.picked(&a));
                self.shift(&out, Zone::Trash, false);
            }
        }
        // Not before there is room: until now nobody can tell whether the tokens were prepared (5-17-4-2, 5-17-4-3).
        for &d in &tokens[..new] { let taken = self.objs_of(&ids); let c = self.token(player, d, &taken); ids.push(c) }
        let objs = self.shift(&ids, zone, false);
        for &c in &ids {
            // Whoever deploys it, and also the one that has this effect, if it fits itself.
            let made = zone == Zone::Battle && self.field().into_iter().any(|u| { let by = self.cards[u].owner; self.statics(u).iter().any(|x| (self.side(by) != self.side(player) || !matches!(x, Static::EnemiesArriveRested(_))) && matches!(x, Static::ArriveRested(l) | Static::EnemiesArriveRested(l) if l.iter().all(|f| self.passes(c, f, by, Some(self.obj(u)))))) });
            self.cards[c].rested = rested || made;
        }
        for (&c, &o) in ids.iter().zip(&objs) { let (by, who) = (self.cards[c].owner, self.doer(o)); self.deeds.push(Done::Deployed(by, who)) }
        self.fire(On::Deployed, &objs, &[]);
    }

    // ---- waiting effects
    fn wait(&mut self, player: Player, this: Obj, what: Fired, number: i32) { let w = Waiting { generation: self.generation, player, burst: false, this, card: this, hit: None, about: vec![], number, what }; self.waiting.push(w) }
    /// One event, with every card it happened to at the same moment; an effect triggers once for it (10-1-6-3).
    /// An event in which cards leave the field goes through `notice` before and `enter` after it instead.
    pub(crate) fn fire(&mut self, on: On, objs: &[Obj], who: &[Player]) { let seen = self.notice(on, objs, who); self.enter(seen) }
    /// The effects that notice an event, judged by the state as it is now. For an event in which cards leave the field that is
    /// the state just before it, for the card itself, for the one that destroyed it and for every other (13-2-8-2-1, OQ-30).
    pub(crate) fn notice(&self, on: On, objs: &[Obj], who: &[Player]) -> Vec<Waiting> {
        if objs.is_empty() && who.is_empty() { return vec![] }
        self.watch(|a, x, owner| {
            let When::On(o, subject) = a else { return None };
            // The attacked Unit has to be an enemy of the one whose effect it is.
            if on == On::AttacksUnit && who.iter().any(|&p| self.side(p) == self.side(owner)) { return None }
            if *o != on || !self.meets(subject, objs, who, x, owner) { return None }
            // "It" in the text of such an effect: the cards of the event that fit.
            let about = if matches!(subject, Subject::Card(..)) { objs.iter().copied().filter(|&o| self.meets(subject, &[o], who, x, owner)).collect() } else { vec![] };
            Some((None, about))
        })
    }
    /// The same for the <Support> of a Unit, which has raised the AP of these.
    pub(crate) fn supported(&mut self, by: Obj, units: &[Cid]) {
        let seen = self.watch(|a, x, owner| matches!(a, When::Supports(f) if self.obj(x) == by && units.iter().any(|&c| f.iter().all(|f| self.passes(c, f, owner, Some(by))))).then_some((None, vec![])));
        self.enter(seen);
    }
    /// The same for effects that name the destroyer.
    fn destroyers(&self, list: &[Fallen]) -> Vec<Waiting> {
        self.watch(|a, x, owner| {
            let When::Destroys { by, how, whose, what, with } = a else { return None };
            let hits: Vec<&Fallen> = list.iter().filter(|f| {
                let (from, kind) = match f.cause { Cause::Battle(o) => (o, How::Battle), Cause::Damage(o, _) => (o, How::EffectDamage), Cause::Effect(o, _) => (o, How::Effect), Cause::Rules => return false };
                (*how == kind || *how == How::Any || *how == How::Damage && kind != How::Effect) && self.meets(by, &[from], &[], x, owner)
                    && self.of(*whose, f.side, f.card.map(|c| self.cards[c].owner), owner) && what.contains(&f.prey) && with.iter().all(|w| f.card.is_some_and(|c| self.passes(c, w, owner, Some(self.obj(x)))))
            }).collect();
            // "It" is what destroyed them.
            let about = each_once(hits.iter().filter_map(|f| if let Cause::Battle(o) | Cause::Damage(o, _) | Cause::Effect(o, _) = f.cause { Some(o) } else { None }));
            hits.first().map(|f| (Some(f.side), about))
        })
    }
    /// Goes through every effect on the field. `hit` says whether the event concerns it, which side it names and which cards it is about.
    fn watch(&self, hit: impl Fn(&When, Cid, Player) -> Option<(Option<SideId>, Vec<Obj>)>) -> Vec<Waiting> {
        let mut out = vec![];
        for e in &self.laid().list {
            let (x, key, a) = (e.card, e.key, self.text(e));
            let (me, owner) = (self.obj(x), self.cards[x].owner);
            if !matches!(a.on, When::On(..) | When::Destroys { .. } | When::Supports(_) | When::Deals { .. } | When::Plays(..)) || a.once && self.used.contains(&(me, key)) || !self.runs(e) { continue }
            if let Some((side, about)) = hit(&a.on, x, owner) { out.push(Waiting { generation: 0, player: owner, burst: false, this: me, card: me, hit: side, about, number: 0, what: Fired::Ability(key, a.clone()) }) }
        }
        // Effects set up for the turn. They have no card on the field, so they never speak of "this" one (check.rs).
        for t in &self.standing {
            if let Some((side, about)) = hit(&t.what.on, self.objs[t.this.0 as usize], t.by) { out.push(Waiting { generation: 0, player: t.by, burst: false, this: t.this, card: t.this, hit: side, about, number: 0, what: Fired::Ability(Key::Standing(t.id), t.what.clone()) }) }
        }
        out
    }
    /// The [Main] or [Action] of a Command is activated, from the hand or in another way. What listens for that is noticed at this moment (10-1-6-1), so a Unit the Command brings does not hear it and one it
    /// takes away does (10-1-6-4). It waits until the Command is over (Q349 has the same for an EX Resource paid for one), when the card has left for the trash.
    pub(crate) fn command_used(&mut self, p: Player, card: Obj) {
        let (c, ex) = (self.objs[card.0 as usize], self.ex_paid.contains(&card));
        let who = self.doer(card);
        self.deeds.push(Done::Command(p, who));
        // What the card says about afterwards belongs to this effect. A [Burst] that does something else does not bring it along (Q409).
        for t in &mut self.stack { if let Task::CardDone { card: o, main } = t { *main |= *o == card } }
        let seen = self.watch(|a, x, owner| matches!(a, When::Plays(f, with) if owner == p && (ex || !with) && f.iter().all(|f| self.passes(c, f, owner, Some(self.obj(x))))).then(|| (None, vec![card])));
        if seen.is_empty() { return }
        let at = self.stack.iter().rposition(|t| matches!(t, Task::CardDone { card: o, .. } if *o == card)).unwrap_or(self.stack.len());
        self.stack.insert(at, Task::Played { player: p, card, seen });
    }
    /// Puts noticed effects among the waiting ones, now that the event has happened. "This card" is where the event has put it.
    pub(crate) fn enter(&mut self, seen: Vec<Waiting>) {
        for w in seen { let c = self.objs[w.card.0 as usize]; let w = Waiting { generation: self.generation, card: self.obj(c), ..w }; if !self.heard(&w) { self.waiting.push(w) } }
    }
    /// Whether this effect has triggered already for the same instruction in the part of another player (`AtOnce`). Then that one is about these cards too.
    fn heard(&mut self, w: &Waiting) -> bool {
        let work = self.stack.len();
        let (Fired::Ability(key, _), Some(i)) = (&w.what, self.stack.iter().rposition(|t| matches!(t, Task::EachDo { .. }))) else { return false };
        let Task::EachDo { players, once: AtOnce { heard, .. }, .. } = &mut self.core.stack[i] else { unreachable!() };
        let Some(k) = heard.iter().position(|h| (h.0, h.1, h.2) == (w.this, *key, work - i) && h.3 != players.len()) else { heard.push((w.this, *key, work - i, players.len())); return false };
        heard[k].3 = players.len();
        // Each line of `heard` has its entry among the waiting effects, in the same order and after all older ones.
        let later = heard[k + 1..].iter().filter(|h| (h.0, h.1) == (w.this, *key)).count();
        let first = self.waiting.iter_mut().rev().filter(|x| x.this == w.this && matches!(&x.what, Fired::Ability(k, _) if k == key)).nth(later).expect("an effect that has triggered waits until all players are through");
        first.about.extend(&w.about);
        true
    }
    /// Whether an event about these cards or players is about the subject of an effect of `x`.
    fn meets(&self, subject: &Subject, objs: &[Obj], who: &[Player], x: Cid, owner: Player) -> bool {
        match subject {
            Subject::This => objs.contains(&self.obj(x)),
            Subject::You => who.contains(&owner),
            Subject::Us => who.iter().any(|&p| self.side(p) == self.side(owner)),
            Subject::Foe => who.iter().any(|&p| self.side(p) != self.side(owner)),
            Subject::Card(side, f) => objs.iter().any(|&o| {
                let c = self.objs[o.0 as usize];
                let p = self.cards[c].owner;
                self.of(*side, self.side(p), Some(p), owner) && f.iter().all(|f| self.passed(o, f, owner, Some(self.obj(x))))
            }),
        }
    }
    /// Whether something belongs to a side as seen by a player; `p` its owner, where a teammate's is not one's own.
    fn of(&self, side: Side, s: SideId, p: Option<Player>, by: Player) -> bool {
        match side { Side::Your => p.map_or(s == self.side(by), |p| p == by), Side::Friendly => s == self.side(by), Side::Enemy => s != self.side(by), Side::Any => true, Side::Others => p.map_or(s != self.side(by), |p| p != by) }
    }
    /// The one place that decides which waiting effect is next (10-1-6-5 to 10-1-6-8-1).
    fn next_waiting(&mut self) {
        let w = &self.waiting;
        let burst = w.iter().filter(|w| w.burst).map(|w| w.generation).max();
        let other = w.iter().filter(|w| !w.burst).map(|w| w.generation).max();
        let (is_burst, generation) = match (burst, other) {
            // An effect triggered while Bursts are being resolved goes ahead of the next Burst, since 1.3.0.
            (Some(b), Some(o)) if o > b && self.cfg.rules.new(Switch::TriggerDuringBursts) => (false, o),
            (Some(b), _) => (true, b),
            (None, Some(o)) => (false, o),
            (None, None) => return,
        };
        let group: Vec<usize> = (0..w.len()).filter(|&i| w[i].burst == is_burst && w[i].generation == generation).collect();
        let first = self.from_side(self.active).into_iter().find(|&s| group.iter().any(|&i| self.side(w[i].player) == s)).unwrap();
        let mine: Vec<usize> = group.into_iter().filter(|&i| self.side(w[i].player) == first).collect();
        if mine.len() == 1 { self.take_waiting(mine[0]) } else { self.stack.push(Task::Order(mine)) }
    }
    fn take_waiting(&mut self, i: usize) {
        self.generation += 1;
        let w = self.waiting.remove(i);
        self.stack.push(Task::Resolve(Box::new(w)));
    }
    fn resolve(&mut self, w: Box<Waiting>) {
        let (p, this) = (w.player, w.this);
        let (key, a) = match &w.what {
            // Both have triggered, with the number the Unit had then, whether or not it still has them (10-1-6-1, 10-1-6-4, OQ-44).
            Fired::Repair => {
                if let Some(c) = self.on_field(this) { self.tell_trigger(p, this, self.place_of(&w)); self.recover(&[c], w.number); }
                return;
            }
            Fired::Breach(s) => {
                self.tell_trigger(p, this, self.place_of(&w));
                return self.area_hit(&[*s], w.number, Cause::Damage(this, p), None);
            }
            Fired::Ability(key, a) => (*key, a.clone()),
        };
        let x = w.ctx();
        if w.burst {
            // Free, and only if the player wants it; not offered without a target (13-2-5-1, 10-2-2).
            let yes = match self.answer.take() {
                Some(a) => a[0] == Opt::Yes,
                None if self.text_ok(&x, &a.text) => return self.ask(Task::Resolve(w), p, Why::Burst, vec![Opt::Yes, Opt::No], 1, 1),
                None => false,
            };
            self.stack.push(Task::CardDone { card: w.card, main: false });
            if yes { let c = self.get(w.card).unwrap(); self.log.push(Ev::Use { player: p, card: self.cards[c].def }); self.begin(key, x, &a.text) }
            return;
        }
        // Whether it activates is judged now, and only an effect that does uses up its once per turn (10-2-1, 13-2-13-1, Q197).
        if a.once && self.used.contains(&(this, key)) || a.development == 0 && !self.activates(&x, &a.text) { return }
        if a.development > 0 { return self.stack.push(Task::Develop(w)) }
        self.tell_trigger(p, this, self.place_of(&w));
        self.begin(key, Ctx { once: a.once.then_some((this, key)), ..x }, &a.text)
    }
    fn activates(&self, x: &Ctx, text: &[Part]) -> bool { self.text_ok(x, text) && !self.idle(x, text) }
    /// Development n: exile n (G Generation) cards from the trash, or nothing of the text happens (13-1-8).
    fn develop(&mut self, w: Box<Waiting>) {
        let Fired::Ability(key, a) = &w.what else { unreachable!() };
        let (key, p, n, text, once) = (*key, w.player, a.development as usize, a.text.clone(), a.once.then_some((w.this, *key)));
        let cards = self.find(&Sel(Side::Your, At::Trash, vec![Filter::Trait(vec!["G Generation".into()])]), p, None);
        // The task below is `Agreed` only between the yes and the choice of the cards, which may be asked for again after a concession.
        let agreed = matches!(self.stack.last(), Some(Task::Agreed(_)));
        if agreed { self.stack.pop(); }
        match self.answer.take().or(agreed.then(|| vec![Opt::Yes])) {
            None if cards.len() < n => {}
            None => self.ask(Task::Develop(w), p, Why::May, vec![Opt::Yes, Opt::No], 1, 1),
            Some(a) if a[0] == Opt::No => {}
            Some(a) if a[0] == Opt::Yes => { self.stack.push(Task::Agreed(p)); let o = self.opts(&cards); self.ask(Task::Develop(w), p, Why::Development, o, n, n) }
            Some(a) => {
                let out = self.picked(&a);
                self.shift(&out, Zone::Removal, false);
                self.used.extend(once);
                let x = w.ctx();
                if self.activates(&x, &text) { self.tell_trigger(p, w.this, self.place_of(&w)); self.begin(key, x, &text) }
            }
        }
    }
    /// The effect of a card that has this text.
    /// `after`: what follows the Command. Its words alone do not tell, for a [Burst] can have the same.
    pub(crate) fn printed(&self, c: Cid, after: bool, text: &[Part]) -> Key {
        let is = |a: &Ability| a.text == text && if after { a.on == When::AfterCommand } else { matches!(a.on, When::Main | When::Action | When::MainAction) };
        Key::Printed(self.obj(c), self.def(c).abilities.iter().position(is).unwrap())
    }
    /// Where an effect stands behind the abilities of the card that gives it, for the count.
    pub(crate) fn lent(&self, def: usize, a: &Ability) -> Option<(usize, usize)> {
        let d = &self.defs[def];
        d.given().iter().position(|x| *x == a).map(|i| (def, d.abilities.len() + i))
    }
    /// The card an effect stands on and its place there, as far as that is known.
    fn stands(&self, key: Key) -> Option<(usize, usize)> {
        match key {
            Key::Printed(o, i) => Some((self.face(o), i)),
            Key::Given(n) | Key::Standing(n) => self.origin.get(&n).copied(),
            // A constant effect of a card on the field gives it. No card so far gives one that does something in this way.
            Key::Aura(_) => {
                let laid = self.laid();
                if let Some(e) = laid.list.iter().find(|e| e.key == key) {
                    let giver = match e.root { crate::kept::Root::Def(d, _) => Some(d), crate::kept::Root::Mod(i) => self.origin.get(&self.mods[i].id).map(|x| x.0) };
                    return giver.and_then(|d| self.lent(d, self.text(e)));
                }
                // It has left since: the key was made from one of its lives and the place in its text. Never a card that only has the same words, for it may lie in a hand.
                self.snaps.iter().rev().flat_map(|s| [Some((s.obj, s.def)), s.crew].into_iter().flatten().map(move |x| (s.obj, x))).find_map(|(at, (o, d))| {
                    self.defs[d].abilities.iter().enumerate().find_map(|(i, a)| {
                        let When::Always(_, l) = &a.on else { return None };
                        l.iter().enumerate().find_map(|(j, x)| if let Static::Has(x) = x { (Key::Printed(o, i).inner(at, j) == key).then(|| self.lent(d, x)).flatten() } else { None })
                    })
                })
            }
            // A keyword.
            Key::Support => None,
        }
    }
    /// The same for the eyes of the players. An effect whose origin is not known is said to stand on the card that has it, `this`.
    pub(crate) fn place(&self, key: Key, this: Obj) -> Place {
        let card = self.face(this);
        match (key, self.stands(key)) {
            (Key::Support, _) => Place { card, what: Stands::Keyword(Keyword::Support) },
            (_, Some((card, i))) => Place { card, what: Stands::Text(i) },
            (_, None) => Place { card, what: Stands::Text(self.defs[card].abilities.len()) },
        }
    }
    pub(crate) fn place_of(&self, w: &Waiting) -> Place {
        let card = self.face(w.this);
        match &w.what { Fired::Ability(key, _) => self.place(*key, w.this), Fired::Breach(_) => Place { card, what: Stands::Keyword(Keyword::Breach) }, Fired::Repair => Place { card, what: Stands::Keyword(Keyword::Repair) } }
    }
    /// Everybody hears that an effect which nobody activated is carried out now.
    fn tell_trigger(&mut self, player: Player, this: Obj, place: Place) {
        // An effect for the rest of the turn can outlast the card that has set it up, and then only the text is left to name it by.
        let known = self.get(this).is_some() || self.last(this).is_some() || self.cards[self.objs[this.0 as usize]].zone.public();
        let card = if known { self.face(this) } else { place.card };
        self.log.push(Ev::Trigger { player, card, place })
    }
    /// Puts an effect on the stack and counts it for the card it stands on, which need not be the one that has it: a Pilot's counts for the Pilot,
    /// a given one for the card that gave it.
    pub(crate) fn begin(&mut self, key: Key, x: Ctx, text: &[Part]) {
        let from = self.stands(key);
        if let Some(place) = from { *self.begun.entry(place).or_default() += 1 }
        self.start(x, text, from)
    }
    /// `from`: where it stands, as far as that is known.
    fn start(&mut self, x: Ctx, text: &[Part], from: Option<(usize, usize)>) {
        self.ids += 1;
        let id = self.ids;
        if let Some(place) = from { self.origin.insert(id, place); }
        self.ctxs.push(Ctx { id, ..x });
        self.stack.push(Task::End { ctx: id });
        for part in text.iter().rev() { self.stack.push(Task::Part { ctx: id, part: part.clone() }) }
    }

    // ---- rules management
    /// Puts what the rules demand on the stack; true if there was something.
    fn manage(&mut self) -> bool {
        if !self.started { return false }
        // What a replacement effect at work saves is not judged again before that effect is over, and the event it belongs to (OQ-31).
        let mut saving: Vec<Fate> = self.ctxs.iter().filter_map(|x| x.stead.as_ref().and_then(|s| s.saves)).collect();
        saving.extend(self.saved.iter().filter(|s| self.stack.iter().any(|t| matches!(t, Task::Event { id, .. } | Task::Defeat { id, .. } if *id == s.batch))).map(|s| s.fate));
        // It may save the same card again once the danger has passed, not before (OQ-32).
        let over: Vec<Fate> = self.saved.iter().map(|s| s.fate).filter(|f| !saving.contains(f) && match f {
            Fate::Card(o) => self.on_field(*o).is_none_or(|c| self.hp_left(c) > 0),
            Fate::Side(s) => !self.order.contains(s) || !self.empty_deck(*s),
        }).collect();
        self.saved.retain(|s| !over.contains(&s.fate));
        let used = |f: Fate| self.saved.iter().filter(|s| s.fate == f).map(|s| s.key).collect::<Vec<_>>();
        let (mut doomed, mut losing) = (vec![], vec![]);
        for t in &self.stack { match t { Task::Event { would: Would::BeDestroyed, cards, .. } | Task::EachDo { once: AtOnce { fall: cards, .. }, .. } => doomed.extend(cards.iter().map(|d| d.obj)), Task::Defeat { sides, .. } => losing.extend(sides.iter().map(|s| s.side)), _ => {} } }
        let mut out: Vec<Loser> = self.beaten.iter().map(|&(side, p)| Loser { side, by: Some(p), used: used(Fate::Side(side)), settled: false }).collect();
        for &side in &self.order { if self.empty_deck(side) && !out.iter().any(|o| o.side == side) { out.push(Loser { side, by: None, used: used(Fate::Side(side)), settled: false }) } }
        out.retain(|o| !losing.contains(&o.side) && !saving.contains(&Fate::Side(o.side)));
        // Zero HP destroys, with or without new damage (OQ-25). The cause is the last damage, also if something else happened in its place first.
        let cards: Vec<Doomed> = self.field().into_iter().filter(|&c| self.hp_left(c) <= 0).map(|c| self.obj(c)).filter(|o| !doomed.contains(o) && !saving.contains(&Fate::Card(*o))).map(|obj| {
            let cause = self.hits.iter().rev().find(|h| h.0 == obj).map(|h| h.1).or(self.saved.iter().find(|s| s.fate == Fate::Card(obj)).map(|s| s.cause)).unwrap_or(Cause::Rules);
            Doomed { obj, cause, used: used(Fate::Card(obj)), settled: false }
        }).collect();
        self.beaten.clear();
        // Defeat first; the damage is remembered for what comes after it.
        if !out.is_empty() { self.ids += 1; let id = self.ids; self.stack.push(Task::Defeat { id, sides: out }); return true }
        self.hits.clear();
        let any = !cards.is_empty();
        // No Base has fallen with the Shields.
        if !any && self.blow.event == 0 { self.blow.heard.clear() }
        if any { self.condemn(Would::BeDestroyed, cards) }
        any
    }
    fn empty_deck(&self, s: SideId) -> bool { self.sides[s].iter().any(|&p| self.seats[p].deck.is_empty()) }
    /// Whether this is already about to happen to a card.
    fn facing(&self, what: Would, c: Cid) -> bool {
        let o = self.obj(c);
        self.stack.iter().any(|t| match t { Task::Event { would, cards, .. } => *would == what && cards.iter().any(|d| d.obj == o), Task::EachDo { once, .. } => what == Would::BeDestroyed && once.fall.iter().any(|d| d.obj == o), _ => false })
    }
    fn condemn(&mut self, would: Would, cards: Vec<Doomed>) {
        self.ids += 1;
        let id = self.ids;
        if would == Would::BeDestroyed && !self.blow.heard.is_empty() && self.blow.event == 0 { self.blow.event = id }
        self.stack.push(Task::Event { id, would, cards })
    }
    /// Something is about to happen to cards. Inside a replacement for the same kind of event it becomes part of that event (OQ-31).
    pub(crate) fn happen(&mut self, would: Would, cards: &[Cid], cause: Cause, stead: Option<&Stead>) {
        let used = stead.map_or(vec![], |s| s.used.clone());
        let mut new: Vec<Doomed> = cards.iter().filter(|&&c| !self.facing(would, c)).map(|&c| Doomed { obj: self.obj(c), cause, used: used.clone(), settled: false }).collect();
        for t in &mut self.stack { if let Task::Event { id, would: w, cards } = t { if stead.is_some_and(|s| s.batch == *id) && *w == would { cards.append(&mut new); return } } }
        // What several players destroy in one effect falls together when all of them are through.
        if let (Would::BeDestroyed, Some(Task::EachDo { once, .. })) = (would, self.stack.iter_mut().rev().find(|t| matches!(t, Task::EachDo { .. }))) { return once.fall.append(&mut new) }
        if !new.is_empty() { self.condemn(would, new) }
    }
    /// Replacement effects for an event, one line each.
    fn instead(&self, would: Would, cause: Cause, objs: &[Obj], who: &[Player], used: &[Key]) -> Vec<Substitute> {
        // Resting is replaced only if the effect of a Unit does it.
        if would == Would::BeRestedByUnit && !matches!(cause, Cause::Effect(o, by) if self.passed(o, &Filter::Is(Kind::Unit), by, None)) { return vec![] }
        self.laid().list.iter().filter_map(|e| {
            let (x, key, a) = (e.card, e.key, self.text(e));
            let When::Instead(w, subject, may) = &a.on else { return None };
            let (me, owner) = (self.obj(x), self.cards[x].owner);
            // Only the effect of a Unit of the same player, if it says so (Q425).
            let same = *w == would || *w == Would::BeRestedByYourUnit && would == Would::BeRestedByUnit && matches!(cause, Cause::Effect(_, by) if by == owner);
            if !same || used.contains(&key) || a.once && self.used.contains(&(me, key)) || !self.runs(e) || !self.meets(subject, objs, who, x, owner) { return None }
            let mut ctx = Ctx::new(owner, me, me, Source::Ability);
            if let (Would::BeRestedByUnit, Cause::Effect(o, _)) = (would, cause) { ctx.slots.push(("cause".into(), vec![o])) }
            // It takes nothing's place while its condition is false or its target is missing (10-2-1, 10-2-2). One that need not be used is no choice either if it could do nothing.
            if !self.text_ok(&ctx, &a.text) || *may && self.idle(&ctx, &a.text) { return None }
            Some(Substitute { key, may: *may, once: a.once, ctx, text: a.text.clone() })
        }).collect()
    }
    /// One card's replacement: Err(()) while asking, Ok(None) if the event stands. The affected player chooses one, and none is used twice (OQ-9).
    fn choose_instead(&mut self, back: Task, options: &[Substitute], player: Player) -> Result<Option<usize>, ()> {
        if options.is_empty() { return Ok(None) }
        match self.answer.take() {
            Some(a) => Ok(if let Opt::Effect(i) = a[0] { Some(i) } else { None }),
            None if options.len() == 1 && !options[0].may => Ok(Some(0)),
            None => {
                let cards = options.iter().map(|o| self.face(o.ctx.this)).collect();
                let places = options.iter().map(|o| self.place(o.key, o.ctx.this)).collect();
                self.ask_effect(back, player, Why::Replace, cards, places, options.iter().all(|x| x.may));
                Err(())
            }
        }
    }
    fn substitute(&mut self, o: Substitute, batch: u32, mut used: Vec<Key>, saves: Option<(Fate, Cause)>) {
        used.push(o.key);
        if o.once { self.used.push((o.ctx.this, o.key)) }
        self.tell_trigger(o.ctx.player, o.ctx.this, self.place(o.key, o.ctx.this));
        if let Some((fate, cause)) = saves { self.saved.push(Saved { fate, key: o.key, cause, batch }) }
        self.begin(o.key, Ctx { stead: Some(Stead { batch, used, saves: saves.map(|s| s.0) }), ..o.ctx }, &o.text)
    }
    /// What may take the place of this for one card of the event, and the one player it is offered to if none of it has to be used.
    fn savers(&self, would: Would, d: &Doomed) -> (Vec<Substitute>, Option<Player>) {
        // A Pilot is no Unit: nothing happens in place of its destruction, and no effect about destroyed cards speaks of it.
        let mut options = if self.pilots(d.obj) { vec![] } else { self.instead(would, d.cause, &[d.obj], &[], &d.used) };
        // What may be used is offered to the player whose effect it is, whatever card it saves, one player after the other; between effects that
        // have to be used the owner of the card chooses (OQ-9).
        let offered = if options.iter().all(|x| x.may) { self.next_open(options.iter().map(|x| x.ctx.player).enumerate()).map(|k| options[k].ctx.player) } else { None };
        if let Some(p) = offered { options.retain(|x| x.ctx.player == p) }
        (options, offered)
    }
    fn next_doomed(&self, cards: &[Doomed]) -> Option<usize> { self.next_open(cards.iter().enumerate().filter(|d| !d.1.settled).map(|(i, d)| (i, self.cards[self.objs[d.obj.0 as usize]].owner))) }
    fn next_hit(&self, hits: &[Hit]) -> Option<usize> { self.next_open(hits.iter().enumerate().filter(|h| !h.1.settled).map(|(i, h)| (i, self.cards[self.objs[h.card.0 as usize]].owner))) }
    fn next_loser(&self, sides: &[Loser]) -> Option<usize> { self.next_open(sides.iter().enumerate().filter(|l| !l.1.settled).map(|(i, l)| (i, self.leader(l.side)))) }
    /// The cards to which these effects pass battle damage on.
    fn takers(&self, h: &Hit) -> Vec<(u32, Obj)> { self.passes.iter().filter(|p| h.n > 0 && matches!(h.cause, Cause::Battle(_)) && p.from == h.card && !h.passed.contains(&p.id) && self.on_field(p.to).is_some()).map(|p| (p.id, p.to)).collect() }
    /// What the open question is about: the card or side to which something is going to happen unless something else takes its place, or what the event was about for which the
    /// asking effect triggered; and for each effect among the options the card that has it, with what it is about.
    pub(crate) fn stake(&self) -> (Vec<Stake>, Vec<(Obj, Vec<Obj>)>) {
        let plain = |l: Vec<Substitute>| l.into_iter().map(|o| (o.ctx.this, vec![])).collect();
        match self.stack.last() {
            Some(Task::Event { would, cards, .. }) => self.next_doomed(cards).map(|i| (vec![Stake::Card(cards[i].obj)], plain(self.savers(*would, &cards[i]).0))),
            Some(Task::Deal { hits, .. }) => self.next_hit(hits).map(|i| (vec![Stake::Card(hits[i].card)], self.takers(&hits[i]).into_iter().map(|x| (x.1, vec![])).collect())),
            Some(Task::Defeat { sides, .. }) => self.next_loser(sides).map(|i| (vec![Stake::Side(sides[i].side)], plain(self.instead(Would::Lose, Cause::Rules, &[], &self.sides[sides[i].side], &sides[i].used)))),
            Some(Task::Order(list)) => Some((vec![], list.iter().map(|&i| (self.waiting[i].this, self.waiting[i].about.clone())).collect())),
            _ => self.at_work().map(|x| {
                let about: Vec<Obj> = match x { Err(w) => w.about.clone(), Ok(x) => x.slots.iter().filter(|s| s.0 == "event").flat_map(|s| s.1.clone()).collect() };
                (about.into_iter().map(Stake::Card).collect(), vec![])
            }),
        }.unwrap_or_default()
    }
    fn event(&mut self, id: u32, would: Would, mut cards: Vec<Doomed>) {
        cards.retain(|d| self.on_field(d.obj).is_some());
        while let Some(i) = self.next_doomed(&cards) {
            let d = cards[i].clone();
            let owner = self.cards[self.get(d.obj).unwrap()].owner;
            // The batch stays in sight, for a card in it cannot be destroyed or rested once more in place of another.
            self.stack.push(Task::Event { id, would, cards: cards.clone() });
            let (mut options, offered) = self.savers(would, &d);
            self.stack.pop();
            match self.choose_instead(Task::Event { id, would, cards: cards.clone() }, &options, offered.unwrap_or(owner)) {
                Err(()) => return,
                Ok(None) if offered.is_some() => cards[i].used.extend(options.iter().map(|x| x.key)),
                Ok(None) => cards[i].settled = true,
                Ok(Some(k)) => {
                    assert!(would != Would::BeDestroyed || !matches!(d.cause, Cause::Effect(..)) || !self.hangs(), "OQ-35: whether a card counts as destroyed for \"if you do\" when something else takes the place of that is not settled");
                    cards.remove(i);
                    // The others wait for what happens in its place: it is all one event.
                    self.stack.push(Task::Event { id, would, cards });
                    let saves = (would == Would::BeDestroyed).then_some((Fate::Card(d.obj), d.cause));
                    return self.substitute(options.swap_remove(k), id, d.used, saves);
                }
            }
        }
        let heard = if self.blow.event == id { std::mem::take(&mut self.blow).heard } else { vec![] };
        if cards.is_empty() { return }
        if would == Would::BeDestroyed { return self.destroy(cards, &heard) }
        let ids: Vec<Cid> = cards.iter().filter_map(|d| self.get(d.obj)).filter(|&c| !self.cards[c].rested).collect();
        for &c in &ids { self.cards[c].rested = true }
        if ids.is_empty() { return }
        self.log.push(Ev::Rest { cards: self.defs_of(&ids) });
        let objs = self.objs_of(&ids);
        self.fire(On::RestedByEffect, &objs, &[]);
        let objs: Vec<Obj> = cards.iter().filter(|d| objs.contains(&d.obj) && matches!(d.cause, Cause::Effect(_, by) if self.side(by) != self.side(self.cards[self.objs[d.obj.0 as usize]].owner))).map(|d| d.obj).collect();
        self.fire(On::RestedByEnemyEffect, &objs, &[])
    }
    /// Whether the effect at work goes on only if what it has just done was done.
    fn hangs(&self) -> bool {
        self.stack.iter().rev().find_map(|t| match t { Task::Part { part, .. } => Some(matches!(part, Part::IfYouDo(_) | Part::IfNot(_))), Task::End { .. } => Some(false), _ => None }) == Some(true)
    }
    fn pilots(&self, o: Obj) -> bool { self.cards[self.objs[o.0 as usize]].unit.is_some() }
    /// Destroys cards as one event. `heard`: the effects that have noticed the Shields destroyed in the same event (`Blow`).
    fn destroy(&mut self, cards: Vec<Doomed>, heard: &[(Obj, Key)]) {
        let ids: Vec<Cid> = cards.iter().map(|d| self.get(d.obj).unwrap()).collect();
        let mut fallen = vec![];
        for (d, &c) in cards.iter().zip(&ids) {
            let side = self.side(self.cards[c].owner);
            let prey = match self.def(c).kind { Kind::Unit => Prey::Unit, Kind::Base => Prey::Base, _ => continue };
            fallen.push(Fallen { cause: d.cause, prey, side, card: Some(c) });
            let Cause::Battle(by) = d.cause else { continue };
            let killer = self.objs[by.0 as usize];
            let p = self.cards[killer].owner;
            let breach = match self.on_field(by) { Some(k) => self.keyword(k, Keyword::Breach), None => self.last(by).map_or(0, |s| s.keyword(Keyword::Breach)) };
            let area = &self.areas[side];
            // In one's own turn, against an enemy, and not against an empty shield area (13-1-2-1, 13-1-2-4).
            if prey == Prey::Unit && breach > 0 && self.side(p) == self.active && self.side(p) != side && !(area.base.is_empty() && area.shields.is_empty()) { self.wait(p, by, Fired::Breach(side), breach) }
        }
        self.felled.extend(cards.iter().map(|d| d.obj));
        let by = |f: &dyn Fn(&Cause) -> bool| cards.iter().filter(|d| f(&d.cause) && !self.pilots(d.obj)).map(|d| d.obj).collect::<Vec<_>>();
        let mut seen = self.notice(On::Destroyed, &by(&|_| true), &[]);
        seen.extend(self.notice(On::DestroyedByDamage, &by(&|c| matches!(c, Cause::Battle(_) | Cause::Damage(..))), &[]));
        seen.extend(self.notice(On::DestroyedByEffect, &by(&|c| matches!(c, Cause::Effect(..))), &[]));
        seen.extend(self.destroyers(&fallen).into_iter().filter(|w| heard_as(w).is_none_or(|k| !heard.contains(&k))));
        for f in &fallen {
            let (Prey::Unit, Some(c)) = (f.prey, f.card) else { continue };
            match f.cause {
                Cause::Battle(o) => { let (by, who) = (self.cards[self.objs[o.0 as usize]].owner, self.doer(o)); self.deeds.push(Done::Beat(by, who, f.side)) }
                Cause::Effect(o, by) => { let (whose, who) = (self.cards[c].owner, self.doer(o)); self.deeds.push(Done::Lost(by, who, whose)) }
                _ => {}
            }
        }
        self.log.push(Ev::Destroy { cards: self.defs_of(&ids) });
        let (resources, rest): (Vec<Cid>, Vec<Cid>) = ids.iter().partition(|&&c| self.cards[c].zone == Zone::Resources);
        let all = self.with_pilots(&rest);
        self.shift(&all, Zone::Trash, false);
        for d in &cards { if let Some(s) = self.snaps.iter_mut().rev().find(|s| s.obj == d.obj) { s.cause = Some(d.cause) } }
        // Before 1.1.0 a destroyed Resource goes back face down; the text does not say where in the pile, so at the bottom.
        let old = self.cfg.rules.old(Switch::DestroyedResource);
        self.shift(&resources, if old { Zone::ResourceDeck } else { Zone::Trash }, true);
        self.enter(seen);
    }
    fn defeat(&mut self, id: u32, mut sides: Vec<Loser>) {
        while let Some(i) = self.next_loser(&sides) {
            let l = sides[i].clone();
            let team = self.sides[l.side].clone();
            let mut options = self.instead(Would::Lose, Cause::Rules, &[], &team, &l.used);
            match self.choose_instead(Task::Defeat { id, sides: sides.clone() }, &options, team[0]) {
                Err(()) => return,
                Ok(None) => sides[i].settled = true,
                Ok(Some(k)) => {
                    sides.remove(i);
                    self.stack.push(Task::Defeat { id, sides });
                    return self.substitute(options.swap_remove(k), id, l.used, Some((Fate::Side(l.side), Cause::Rules)));
                }
            }
        }
        if !sides.is_empty() { self.eliminate(sides.iter().map(|l| (l.side, l.by)).collect()) }
    }
    fn eliminate(&mut self, sides: Vec<(SideId, Option<Player>)>) {
        for s in &sides { self.log.push(Ev::Defeat { side: s.0 }) }
        let out: Vec<SideId> = sides.iter().map(|s| s.0).collect();
        let left: Vec<SideId> = self.order.iter().copied().filter(|s| !out.contains(s)).collect();
        let killer = sides.iter().find_map(|s| s.1);
        let winners = match (self.cfg.mode, killer) {
            // Whoever deals the battle damage wins alone (12-2-5-1).
            (Mode::RoyaleWinnerTakesAll, Some(p)) => Some(vec![self.side(p)]),
            // The last one left wins (OQ-13); nobody left is a draw (OQ-2).
            _ if left.len() < 2 => Some(left.clone()),
            _ => None,
        };
        if let Some(w) = winners {
            let winners: Vec<Player> = w.iter().flat_map(|&s| self.sides[s].clone()).collect();
            self.log.push(Ev::End { winners: winners.clone() });
            self.outcome = Some(Outcome { winners });
            return;
        }
        let next = self.from_side(self.active).into_iter().find(|s| *s != self.active && left.contains(s)).unwrap();
        for &s in &out { self.remove_side(s, &left) }
        self.order = left;
        if !self.started { if out.contains(&self.active) { self.active = next } }
        else if out.contains(&self.active) {
            // The turn of an eliminated player ends at once, without end phase. Only that player's effects are gone (12-2-5-2), so first comes what the others
            // have begun and what waits for them, in the order of the turns from now on (OQ-14).
            self.stack.retain(|t| !t.of_turn());
            self.stack.insert(0, Task::Begin(next));
            let i = self.order.iter().position(|&s| s == next).unwrap();
            self.order.rotate_left(i);
        }
    }
    /// All cards and effects of an eliminated player leave the game (12-2-5-2).
    fn remove_side(&mut self, s: SideId, left: &[SideId]) {
        let order = self.from_side(s);
        let after = *order.iter().find(|x| left.contains(x)).unwrap();
        for p in self.sides[s].clone() {
            for z in [Zone::Battle, Zone::Base, Zone::Resources, Zone::Hand, Zone::Deck, Zone::ResourceDeck, Zone::Shields, Zone::Trash, Zone::Removal, Zone::Outside, Zone::Limbo] {
                let cards: Vec<Cid> = (0..self.cards.len()).filter(|&c| self.cards[c].owner == p && self.cards[c].zone == z).collect();
                self.shift(&cards, Zone::Gone, false);
            }
            // Also what others carry out for an effect of this player: "each player discards 1".
            let theirs = |x: &Ctx| x.player == p || x.by == p;
            let ids: Vec<u32> = self.ctxs.iter().filter(|x| theirs(x)).map(|x| x.id).collect();
            let helpers: Vec<Player> = self.ctxs.iter().filter(|x| theirs(x) && x.player != p).map(|x| x.player).collect();
            // What they agreed to and have not finished they do not do any more; what is done is done, also if it cost them the game.
            let doing = |t: &Task| match t { Task::Part { ctx, .. } | Task::Op { ctx, .. } | Task::EachChoose { ctx, .. } | Task::EachDo { ctx, .. } | Task::AnyMay { ctx, .. } => Some(*ctx), Task::DrawOne(q) if *q == p => ids.last().copied(), _ => None };
            let undone: Vec<u32> = self.ctxs.iter().filter(|x| ids.contains(&x.id) && self.stack.iter().any(|t| doing(t) == Some(x.id))).filter_map(|x| x.agreed).collect();
            for x in undone { self.failed(x) }
            self.ctxs.retain(|x| !theirs(x));
            self.origin.retain(|id, _| !ids.contains(id));
            self.mods.retain(|m| m.by != p);
            self.passes.retain(|m| m.by != p);
            self.guards.retain(|m| m.by != p && m.side != s);
            self.standing.retain(|m| m.by != p);
            self.waiting.retain(|w| w.player != p);
            self.beaten.retain(|b| b.0 != s);
            // Whom an effect has chosen or hit is nobody any more.
            let forget = |w: &mut Waiting| if w.hit == Some(s) { w.hit = None };
            for x in &mut self.ctxs { if x.chosen == Some(p) { x.chosen = None } if x.hit == Some(s) { x.hit = None } }
            self.waiting.iter_mut().for_each(forget);
            let gone: Vec<Obj> = self.stack.iter().flat_map(|t| match t {
                Task::Blocked(o) | Task::Finish { card: o, .. } | Task::CardDone { card: o, .. } | Task::AfterCommand(o) => vec![*o],
                Task::Deal { hits, .. } => hits.iter().map(|h| h.card).collect(), Task::Event { cards, .. } | Task::EachDo { once: AtOnce { fall: cards, .. }, .. } => cards.iter().map(|d| d.obj).collect(), _ => vec![],
            }).filter(|&o| self.cards[self.objs[o.0 as usize]].zone == Zone::Gone).collect();
            // Every task has its place here; the judge asks `Core::ties` whether anything was forgotten.
            self.stack.retain_mut(|t| match t {
                Task::ChooseFirst(_) | Task::Direction | Task::StartingHands | Task::PlaceShields | Task::Bases | Task::Step(_) | Task::Battle(_) | Task::HitBack => true,
                Task::Redraw(l) => { l.retain(|x| *x != p); true }
                Task::RedrawTeam(l, _) | Task::AskBlock(l) => { l.retain(|x| *x != s); true }
                Task::Begin(side) => { if *side == s { *side = after } true }
                Task::Actions { side, passed } => { passed.retain(|x| *x != s); if *side == s { *side = after } true }
                Task::HandLimit(q) | Task::DrawOne(q) | Task::Agreed(q) => *q != p,
                Task::Pay { player, .. } | Task::Arrive { player, .. } | Task::DiscardFor { player, .. } | Task::DestroyFor { player, .. } | Task::Price { player, .. } => *player != p,
                Task::Played { player, seen, .. } => { seen.iter_mut().for_each(forget); *player != p }
                Task::Blocked(o) | Task::Finish { card: o, .. } | Task::CardDone { card: o, .. } | Task::AfterCommand(o) => !gone.contains(o),
                Task::Part { ctx, .. } | Task::Op { ctx, .. } | Task::End { ctx } | Task::Forget { ctx, .. } => !ids.contains(ctx),
                Task::EachChoose { ctx, players, .. } | Task::AnyMay { ctx, players, .. } => { players.retain(|x| *x != p); !ids.contains(ctx) }
                Task::EachDo { ctx, players, once, .. } => { players.retain(|x| *x != p); once.fall.retain(|d| !gone.contains(&d.obj)); !ids.contains(ctx) }
                Task::Resolve(w) | Task::Develop(w) => { forget(w); w.player != p }
                // Asked again, with what still waits.
                Task::Order(_) => false,
                Task::ToBottom { groups, sorted, .. } => { *sorted -= groups[..*sorted].iter().filter(|x| x.0 == p).count(); groups.retain(|x| x.0 != p); true }
                Task::Deal { hits, .. } => { hits.retain(|h| !gone.contains(&h.card)); true }
                Task::Event { cards, .. } => { cards.retain(|d| !gone.contains(&d.obj)); true }
                // Somebody who has lost cannot win by the damage they dealt (1-2-4, 12-2-5-1).
                Task::Defeat { sides, .. } => { sides.retain(|l| l.side != s); for l in sides { if l.by == Some(p) { l.by = None } } true }
            });
            // What somebody was looking at for one of these effects lies there as before, unless it is on its way under the deck already.
            let moving: Vec<Obj> = self.stack.iter().filter_map(|t| if let Task::ToBottom { groups, .. } = t { Some(groups) } else { None }).flatten().flat_map(|g| g.1.clone()).collect();
            for q in helpers { self.unlook(q, &moving) }
        }
    }
}
/// Something that is being destroyed, for effects that name the destroyer. `card`: with a Shield there is none to look at.
#[derive(Clone, Copy)]
struct Fallen { cause: Cause, prey: Prey, side: SideId, card: Option<Cid> }
/// A replacement effect that could be used now.
struct Substitute { key: Key, may: bool, once: bool, ctx: Ctx, text: Vec<Part> }
/// The effect that has triggered, as it is counted; <Breach> and <Repair> are none of a card's texts.
fn heard_as(w: &Waiting) -> Option<(Obj, Key)> { if let Fired::Ability(key, _) = &w.what { Some((w.this, *key)) } else { None } }
/// These cards in the order in which they are named first, each of them once.
fn each_once(cards: impl Iterator<Item = Obj>) -> Vec<Obj> { let mut out = vec![]; for o in cards { if !out.contains(&o) { out.push(o) } } out }
pub(crate) fn cards_of(a: &[Opt]) -> Vec<Obj> { a.iter().filter_map(|o| if let Opt::Card(c) = o { Some(*c) } else { None }).collect() }
