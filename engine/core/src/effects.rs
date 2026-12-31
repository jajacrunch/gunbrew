//! Carries out the effect language of cards.rs.
//! Every instruction says so (`failed`) when it was not done in full, because "If you do" asks for that (5-20-1).
use crate::cards::*;
use crate::engine::cards_of;
use crate::observe::Ev;
use crate::rules::*;
use crate::state::*;

impl State {
    pub(crate) fn ctx(&mut self, id: u32) -> &mut Ctx { self.ctxs.iter_mut().find(|x| x.id == id).unwrap() }
    fn read(&self, id: u32) -> &Ctx { self.ctxs.iter().find(|x| x.id == id).unwrap() }
    /// The same effect as another player carries it out.
    pub(crate) fn as_player(&self, id: u32, p: Player) -> Ctx { let x = self.read(id); Ctx { by: x.by, hit: x.hit, chosen: x.chosen, ..Ctx::new(p, x.this, x.card, x.source) } }
    /// Remembers for the count which card gives this effect: the one on which the effect at work stands.
    fn lend(&mut self, ctx: u32, id: u32, a: &Ability) {
        if let Some(place) = self.origin.get(&ctx).and_then(|from| self.lent(from.0, a)) { self.origin.insert(id, place); }
    }
    pub(crate) fn slot(&mut self, id: u32, name: &str) -> &mut Vec<Obj> {
        let x = self.ctx(id);
        let i = x.slots.iter().position(|s| s.0 == name).unwrap_or_else(|| { x.slots.push((name.into(), vec![])); x.slots.len() - 1 });
        &mut x.slots[i].1
    }
    pub(crate) fn push_ops(&mut self, ctx: u32, ops: &[Op]) { for op in ops.iter().rev() { self.stack.push(Task::Op { ctx, op: op.clone() }) } }
    pub(crate) fn failed(&mut self, ctx: u32) { if let Some(x) = self.ctxs.iter_mut().find(|x| x.id == ctx) { x.done = false } }

    /// The cards an instruction means that are still where they were. A card that moved on is a new one (4-1-5, OQ-11).
    pub(crate) fn mean(&self, x: &Ctx, w: &What) -> Vec<Cid> {
        match w {
            What::This => self.on_field(x.this).into_iter().collect(),
            What::Card => self.get(x.card).into_iter().collect(),
            What::It(s) => x.slots.iter().find(|y| y.0 == *s).map_or(vec![], |y| y.1.iter().filter_map(|&o| self.get(o)).collect()),
            What::ThisPilot => match self.on_field(x.this) { Some(c) => self.cards[c].pilot, None => self.last(x.this).and_then(|s| s.pilot).and_then(|o| self.get(o)) }.into_iter().collect(),
            What::All(sel) => self.find(&self.settled(x, sel), x.player, Some(x.this)),
            What::Both(a, b) => [self.mean(x, a), self.mean(x, b)].concat(),
        }
    }
    /// The same, for an instruction that fails if there is none, or if a chosen one is no longer there.
    fn all_of(&mut self, ctx: u32, w: &What) -> Vec<Cid> {
        if let What::Both(a, b) = w { return [self.all_of(ctx, a), self.all_of(ctx, b)].concat() }
        let x = self.read(ctx);
        let cards = self.mean(x, w);
        let chosen = match w { What::It(s) => x.slots.iter().find(|y| y.0 == *s).map_or(0, |y| y.1.len()), _ => 1 };
        if cards.is_empty() || cards.len() < chosen { self.failed(ctx) }
        cards
    }
    /// Whether an instruction that has come up finds no card at all to do anything to.
    fn void(&self, x: &Ctx, op: &Op) -> bool {
        match op {
            Op::Choose(_, sel, ..) => self.candidates(x, sel).is_empty(),
            Op::Discard(_) => self.seats[x.player].hand.is_empty(),
            Op::DiscardOf(_, f) => !self.seats[x.player].hand.iter().any(|&c| f.iter().all(|f| self.passes(c, f, x.player, Some(x.this)))),
            Op::Ready(w) | Op::Rest(w) | Op::Recover(w, _) | Op::Destroy(w) | Op::Damage(w, _) | Op::Exile(w) | Op::ToHand(w) | Op::ToDeckBottom(w) | Op::ToDeckTop(w)
            | Op::ShuffleIn(w) | Op::Give(w, ..) | Op::Deploy(w) | Op::DeployRested(w) | Op::DeployPaying(w) | Op::Reveal(w) => self.mean(x, w).is_empty(),
            // These name no cards that could be missing, or they say so in another way: a choice that is possible at all was asked for before (`ops_ok`).
            Op::Draw(_) | Op::DiscardRandom(..) | Op::Shuffle | Op::Mill(..) | Op::Peek(_) | Op::EachChoose(..) | Op::ChooseEach(..) | Op::ChooseFrom(..) | Op::ChooseUpTo(..) | Op::ChooseJust(..) | Op::ChooseNumber(_)
            | Op::ChoosePlayer(..) | Op::DamagePlayer(..) | Op::ShieldsToHand(_) | Op::DestroyShields(..) | Op::DamageArea(..) | Op::DestroyArea(..) | Op::DeployTokens(..) | Op::DeployTokenList(..) | Op::DeployCopy(..)
            | Op::DeployAsUnit(..) | Op::DeployExBase | Op::PlaceExResources(_) | Op::PlaceExRested(_) | Op::PlaceResources(_) | Op::PlaceRested(_) | Op::Look(..) | Op::LookTake(..) | Op::Pair(..) | Op::Battle(..)
            | Op::ActivateMain(_) | Op::ActivateAction(_) | Op::PassDamage(..) | Op::GuardArea(..) | Op::ReduceArea(..) | Op::Modes(_) | Op::May(_) | Op::Times(..) | Op::If(..) | Op::IfElse(..) | Op::AnyMay(..)
            | Op::Each(..) | Op::Owners(..) | Op::Pay(_) | Op::Retarget(_) | Op::CopyKeywords(..) | Op::ForTurn(_) => false,
        }
    }
    /// Whether an instruction looks for cards of a kind in a hand that holds any. Only those who see the hand know whether there is one, so its player is asked in any case, and says so by the
    /// answer (4-1-3, 4-8-2, OQ-53).
    fn unseen(&self, x: &Ctx, op: &Op) -> bool {
        match op {
            Op::Choose(_, Sel(side, At::Hand, f), ..) => !f.is_empty() && !self.candidates(x, &Sel(*side, At::Hand, vec![])).is_empty(),
            Op::DiscardOf(n, _) => self.number(x, n) > 0 && !self.seats[x.player].hand.is_empty(),
            _ => false,
        }
    }
    pub(crate) fn number(&self, x: &Ctx, n: &Num) -> i32 {
        match n {
            Num::N(n) => *n,
            Num::Chosen => x.number,
            Num::Drawn => x.drawn,
            // A border may speak of a card chosen before, which only the effect itself knows.
            Num::Count(w, f) if bordered(f) => self.number(x, &Num::Count(w.clone(), self.settle(x, f))),
            Num::Names(w, f) if bordered(f) => self.number(x, &Num::Names(w.clone(), self.settle(x, f))),
            // A quality of this Unit is read like its numbers, from its last state if it has left (OQ-11).
            Num::Count(What::This, f) => f.iter().all(|f| self.passed(x.this, f, x.player, Some(x.this))) as i32,
            Num::Count(w, f) => self.mean(x, w).into_iter().filter(|&c| f.iter().all(|f| self.passes(c, f, x.player, Some(x.this)))).count() as i32,
            Num::Sub(a, b) => self.number(x, a) - self.number(x, b),
            Num::Div(a, n) => self.number(x, a) / n,
            Num::Names(w, f) => {
                let mut names: Vec<&[String]> = self.mean(x, w).into_iter().filter(|&c| f.iter().all(|f| self.passes(c, f, x.player, Some(x.this)))).map(|c| &self.def(c).names[..]).collect();
                names.sort(); names.dedup();
                names.len() as i32
            }
            // Read from the last state on the field if the Unit has left (OQ-11).
            Num::ThisAp => match self.on_field(x.this) { Some(c) => self.ap(c), None => self.last(x.this).map_or(0, |s| s.ap) },
            Num::Lv(w) => self.one(x, w).and_then(|o| self.lv(o)).unwrap_or(0),
            Num::Ap(w) => self.one(x, w).map_or(0, |o| match self.on_field(o) { Some(c) => self.ap(c), None => self.last(o).map_or(0, |s| s.ap) }),
            Num::Damage(w) => self.one(x, w).map_or(0, |o| match self.on_field(o) { Some(c) => self.cards[c].damage, None => self.last(o).map_or(0, |s| s.damage) }),
            Num::Plus(a, b) => self.number(x, a) + self.number(x, b),
            Num::Players(who) => self.whom(x, *who).len() as i32,
            Num::Shields(who) => self.whom_sides(x, *who).into_iter().map(|s| self.areas[s].shields.len() as i32).sum(),
        }
    }
    /// The one card meant, whether it is still there or not.
    fn one(&self, x: &Ctx, w: &What) -> Option<Obj> { match w { What::This => Some(x.this), What::It(s) => x.slots.iter().find(|y| y.0 == *s).and_then(|y| y.1.first().copied()), _ => None } }
    pub(crate) fn holds(&self, x: &Ctx, c: &Cond) -> bool {
        match c {
            Cond::Not(c) => !self.holds(x, c),
            Cond::ThisTurn(d) => self.has_happened(x, d),
            Cond::RestedBy(side, l) => self.one(x, &What::It("cause".into())).is_some_and(|o| self.fits_side(*side, self.objs[o.0 as usize], x.player) && l.iter().all(|f| self.passed(o, f, x.player, Some(x.this)))),
            Cond::KilledBy(how, side, l) => self.last(x.this).and_then(|s| s.cause).is_some_and(|k| {
                let (o, kind) = match k { Cause::Battle(o) => (o, How::Battle), Cause::Damage(o, _) => (o, How::EffectDamage), Cause::Effect(o, _) => (o, How::Effect), Cause::Rules => return false };
                let c = self.objs[o.0 as usize];
                (*how == kind || *how == How::Any || *how == How::Damage && kind != How::Effect) && self.fits_side(*side, c, x.player) && l.iter().all(|f| self.passed(o, f, x.player, Some(x.this)))
            }),
            Cond::Someone(who, c) => self.whom(x, *who).into_iter().any(|p| self.holds(&Ctx { player: p, ..x.clone() }, c)),
            Cond::AtLeast(n, k) => self.number(x, n) >= *k,
            Cond::AtMost(n, k) => self.number(x, n) <= *k,
            Cond::YourLvMin(n) => self.level(x.player) >= *n,
            Cond::YourTurn => self.active == self.side(x.player),
            Cond::EnemyTurn => self.active != self.side(x.player),
            Cond::HandAtLeast(who, n) => self.whom(x, *who).iter().any(|&p| self.seats[p].hand.len() as i32 >= *n),
            Cond::All(l) => l.iter().all(|c| self.holds(x, c)),
            Cond::PaidEx => self.ex_paid.contains(&x.card),
            Cond::FromTrash => self.on_field(x.this).map(|c| self.cards[c].came).or(self.last(x.this).map(|s| s.came)) == Some(Zone::Trash),
            Cond::PairedThisTurn => self.on_field(x.this).and_then(|c| self.cards[c].pilot).is_some_and(|p| self.cards[p].entered == self.turn),
            Cond::Destroyed(s) => x.slots.iter().any(|y| y.0 == *s && y.1.iter().any(|o| self.felled.contains(o))),
            Cond::ThisHadPilot => match self.on_field(x.this) { Some(c) => self.cards[c].pilot.is_some(), None => self.last(x.this).is_some_and(|s| s.pilot.is_some()) },
            Cond::Fights(f) => self.foe_units(x.this).any(|c| self.side(self.cards[c].owner) != self.side(x.player) && f.iter().all(|f| self.passes(c, f, x.player, Some(x.this)))),
        }
    }
    /// Whether an optional part could be done at all. A hand without a card that fits says nothing here: that nobody was asked would tell the others.
    pub(crate) fn feasible(&self, x: &Ctx, ops: &[Op]) -> bool {
        self.ops_ok(x, ops, false) && !self.idle_ops(x, ops) && ops.iter().all(|o| match o { Op::Discard(n) | Op::DiscardOf(n, _) => self.seats[x.player].hand.len() as i32 >= self.number(x, n), Op::Pay(n) => self.active_resources(x.player) >= *n as usize, _ => true })
    }
    /// Returns how many cards recovered something.
    pub(crate) fn recover(&mut self, cards: &[Cid], n: i32) -> usize {
        let hit: Vec<Cid> = cards.iter().copied().filter(|&c| n > 0 && self.cards[c].damage > 0 && !self.has(c, &Static::CantRecover)).collect();
        if hit.is_empty() { return 0 }
        for &c in &hit { self.cards[c].damage = (self.cards[c].damage - n).max(0) }
        self.log.push(Ev::Recover { cards: self.defs_of(&hit), n });
        let objs = self.objs_of(&hit);
        self.fire(On::Recovered, &objs, &[]);
        hit.len()
    }
    pub(crate) fn objs_of(&self, cards: &[Cid]) -> Vec<Obj> { cards.iter().map(|&c| self.obj(c)).collect() }
    /// A token from outside the game: a prepared one, or a new one, since the engine never runs out of them.
    /// Both ways use up one object number, so that the numbers do not tell which it was. A new one counts as lying outside at once, and that
    /// number is public, so it is made only when it is placed without a question in between.
    pub(crate) fn token(&mut self, p: Player, def: usize, taken: &[Obj]) -> Cid {
        match self.seats[p].outside.iter().copied().find(|&c| self.cards[c].def == def && !taken.contains(&self.obj(c))) { Some(c) => { self.new_obj(c); c } None => self.create(def, p, Zone::Outside) }
    }

    pub(crate) fn op(&mut self, ctx: u32, op: Op) {
        // Who may do something and does not has not activated the effect (10-1-3, 13-2-13-1), so its use is still there, unless something came before that.
        // An enemy who may (`AnyMay`) is another matter: the owner of the effect had no choice left and has used it.
        // Nor is an instruction carried out of which nothing can be done, such as one for a card the hand does not hold (Q197, SO-111).
        let x = self.read(ctx).clone();
        // Where only the player knows whether there is such a card, the answer decides: a use that is spent is seen by everybody.
        let unseen = self.unseen(&x, &op);
        let void = if unseen { self.answer.as_ref().is_none_or(|a| a.is_empty()) } else { self.void(&x, &op) };
        if !matches!(op, Op::If(..) | Op::IfElse(..) | Op::May(_)) && !void { let once = self.ctx(ctx).once.take(); self.used.extend(once) }
        // `p` carries it out: "you" in the text, and the one who is asked. `by` is the one whose effect it is, also where every player does a part (OQ-41): for what protects from the effects
        // of enemies, for what caused something, and for what goes with a player who leaves.
        let (p, by) = (x.player, x.by);
        let count = |s: &State, n: &Num| s.number(&x, n).max(0) as usize;
        match &op {
            // One card at a time: an empty deck loses before the next draw is tried (Q17).
            Op::Draw(n) => {
                let n = count(self, n);
                if n == 0 { return self.failed(ctx) }
                if !self.seats[p].deck.is_empty() { self.deeds.push(Done::Drew(p)) }
                self.ctx(ctx).drawn += n.min(self.seats[p].deck.len()) as i32;
                for _ in 0..n { self.stack.push(Task::DrawOne(p)) }
                self.fire(On::DrewByEffect, &[], &[p])
            }
            Op::Discard(n) | Op::DiscardOf(n, _) => {
                let fits = if let Op::DiscardOf(_, f) = &op { f.clone() } else { vec![] };
                let hand: Vec<Cid> = self.seats[p].hand.iter().copied().filter(|&c| fits.iter().all(|f| self.passes(c, f, p, Some(x.this)))).collect();
                let n = count(self, n);
                if let Some(a) = self.answer.take() { let c = self.picked(&a); if c.is_empty() { return } let mut o = self.shift(&c, Zone::Trash, false); self.discarded(&x, p); self.slot(ctx, "discarded").append(&mut o); return }
                if hand.len() < n || n == 0 { self.failed(ctx) }
                let k = n.min(hand.len());
                if k > 0 || unseen { let o = self.opts(&hand); self.ask(Task::Op { ctx, op }, p, Why::Discard, o, k, k) }
            }
            Op::DiscardRandom(who, n) => {
                let n = count(self, n);
                let players = self.whom(&x, *who);
                if n == 0 || players.is_empty() || players.iter().any(|&q| self.seats[q].hand.len() < n) { self.failed(ctx) }
                for q in players {
                    let mut hand = self.seats[q].hand.clone();
                    // The order of a hand is no information, so it must not steer the pick either.
                    hand.sort_by_key(|&c| (self.cards[c].def, c));
                    self.rng.shuffle(&mut hand);
                    hand.truncate(n);
                    if !hand.is_empty() { self.discarded(&x, q) }
                    self.shift(&hand, Zone::Trash, false);
                }
            }
            Op::Shuffle => { self.shuffle(p); self.fire(On::Shuffled, &[], &[p]) }
            Op::Mill(who, n) => {
                let n = count(self, n);
                let players = self.whom(&x, *who);
                if n == 0 || players.is_empty() || players.iter().any(|&q| self.seats[q].deck.len() < n) { self.failed(ctx) }
                let cards: Vec<Cid> = players.iter().flat_map(|&q| self.seats[q].deck.iter().copied().take(n)).collect();
                let mut objs = self.shift(&cards, Zone::Trash, false);
                self.slot(ctx, "milled").append(&mut objs);
            }
            Op::Peek(who) => {
                for q in self.whom(&x, *who) {
                    let hand = self.defs_of(&self.seats[q].hand);
                    self.log.push(Ev::Look { player: p, cards: hand.clone() });
                    if self.side(q) != self.side(p) { self.seats[q].told[p].clear(); for d in hand { self.tell_hand(q, p, d) } }
                }
                self.ctx(ctx).peeked = true;
            }
            // Targets are chosen when the instruction comes up in the resolution, under every version (OQ-1).
            Op::Choose(slot, sel, min, max) => {
                // "Choose one of these and one of those" is one instruction, written as two that follow one another: it is done in full or not at all (Q265, Q327, OQ-50). A hand may turn out not to have enough.
                let whole = |sel: &Sel, least: u8| least > 0 && sel.1 != At::Hand;
                let next = match self.stack.last() { Some(Task::Op { ctx: k, op: Op::Choose(next, l, least, _) }) if *k == ctx && *least > 0 => Some((next.clone(), l.clone(), *least, whole(sel, *min) && whole(l, *least))), _ => None };
                if let Some(a) = self.answer.take() {
                    // To take none is the same whether there was one or not, or what follows would tell.
                    if unseen && a.is_empty() { self.failed(ctx) }
                    self.slot(ctx, slot).append(&mut cards_of(&a));
                    if next.is_some_and(|n| n.3) { self.ctx(ctx).half.push(slot.clone()) } else { self.ctx(ctx).half.clear() }
                    return;
                }
                let mut cands = self.candidates(&x, sel);
                // Two choices under one name are different cards, and the first one may not take the last card the second one needs.
                cands.retain(|&c| !x.slots.iter().any(|s| s.0 == *slot && s.1.contains(&self.obj(c))));
                if let Some((name, sel, least, pair)) = &next {
                    if name == slot || *pair { let later = self.candidates(&x, sel); cands.retain(|c| later.iter().filter(|l| *l != c || name != slot).count() >= *least as usize) }
                }
                let partly = sel.1 == At::Hand || self.cfg.rules.old(Switch::ChooseAsMany);
                let min = if partly { cands.len().min(*min as usize) } else { *min as usize };
                if cands.is_empty() && unseen { return self.ask(Task::Op { ctx, op }, p, Why::Target, vec![], 0, 0) }
                if cands.is_empty() || cands.len() < min {
                    for s in std::mem::take(&mut self.ctx(ctx).half) { self.slot(ctx, &s).clear() }
                    if next.is_some_and(|n| n.3) { self.stack.pop(); }
                    return self.failed(ctx);
                }
                let max = cands.len().min(*max as usize);
                // A hand the player has not looked at in this effect is a row of card backs, in no order that means anything (4-8-3).
                if sel.1 == At::Hand && sel.0 == Side::Enemy && !x.peeked {
                    cands.sort_by_key(|&c| (self.cards[c].def, c));
                    self.rng.shuffle(&mut cands);
                    self.ask(Task::Op { ctx, op }, p, Why::Target, (0..cands.len()).map(Opt::Hidden).collect(), min, max);
                    let cards = self.objs_of(&cands);
                    self.core.ask.as_mut().unwrap().hidden = cards;
                    return;
                }
                let o = self.opts(&cands);
                self.ask(Task::Op { ctx, op }, p, Why::Target, o, min, max);
            }
            Op::EachChoose(slot, who, sel, n) => { let players = self.whom(&x, *who); self.ctx(ctx).shared.push(slot.clone()); self.stack.push(Task::EachChoose { ctx, slot: slot.clone(), players, sel: sel.clone(), n: *n, by: None }) }
            Op::ChooseEach(slot, who, sel, n) => { if !self.each_has(&x, *who, sel, *n) { return self.failed(ctx) } let players = self.whom(&x, *who); self.stack.push(Task::EachChoose { ctx, slot: slot.clone(), players, sel: sel.clone(), n: *n, by: Some(p) }) }
            Op::Owners(w, ops) => {
                let What::It(slot) = w else { unreachable!("the loader takes a name alone") };
                let gone: Vec<Cid> = x.slots.iter().filter(|s| s.0 == *slot).flat_map(|s| &s.1).filter(|&&o| self.on_field(o).is_none() && self.last(o).is_some_and(|s| s.cause.is_some())).map(|&o| self.objs[o.0 as usize]).collect();
                let players: Vec<Player> = self.players().into_iter().filter(|&p| gone.iter().any(|&c| self.cards[c].owner == p)).collect();
                self.stack.push(Task::EachDo { ctx, players, ops: ops.clone(), once: AtOnce::default() })
            }
            Op::Each(who, ops) => { let players = self.whom(&x, *who); self.stack.push(Task::EachDo { ctx, players, ops: ops.clone(), once: AtOnce::default() }) }
            Op::ChoosePlayer(who, conds) => match self.answer.take() {
                Some(a) => if let Opt::Player(q) = a[0] { self.ctx(ctx).chosen = Some(q) },
                None => {
                    self.ctx(ctx).chosen = None;
                    let o: Vec<Opt> = self.choosable(&x, *who, conds).into_iter().map(Opt::Player).collect();
                    if o.is_empty() { return self.failed(ctx) }
                    self.ask(Task::Op { ctx, op }, p, Why::Target, o, 1, 1)
                }
            },
            Op::AnyMay(who, ops) => { let players = self.whom(&x, *who); self.stack.push(Task::AnyMay { ctx, players, ops: ops.clone() }) }
            Op::ChooseNumber(max) => match self.answer.take() {
                Some(a) => if let Opt::Num(n) = a[0] { self.ctx(ctx).number = n },
                None => { let o = (1..=*max).map(Opt::Num).collect(); self.ask(Task::Op { ctx, op }, p, Why::Number, o, 1, 1) }
            },
            Op::Damage(w, n) => {
                let (n, cause) = (self.number(&x, n), Cause::Damage(x.this, by));
                let (shields, cards): (Vec<Cid>, Vec<Cid>) = self.all_of(ctx, w).into_iter().partition(|&c| self.cards[c].zone == Zone::Shields);
                // Only the top one can be meant, the one its Unit battles (OQ-28).
                let sides: Vec<SideId> = shields.iter().map(|&c| self.side(self.cards[c].owner)).collect();
                if self.shield_hit(&sides, n, cause).0 < sides.len() { self.failed(ctx) }
                let hits: Vec<Hit> = cards.into_iter().map(|c| self.hit(c, n, cause)).collect();
                self.deal(hits, Some(ctx))
            }
            Op::DamagePlayer(who, n) => {
                let n = self.number(&x, n);
                if n <= 0 { return self.failed(ctx) }
                // Only battle damage defeats a player (1-2-2-1).
                for side in self.whom_sides(&x, *who) { self.log.push(Ev::PlayerHit { side, n, battle: false }) }
            }
            Op::Recover(w, n) => { let (c, n) = (self.all_of(ctx, w), self.number(&x, n)); if self.recover(&c, n) < c.len() { self.failed(ctx) } }
            Op::Rest(w) => {
                let all = self.all_of(ctx, w);
                let hit: Vec<Cid> = all.iter().copied().filter(|&c| !self.cards[c].rested).collect();
                if hit.len() < all.len() { self.failed(ctx) }
                let mut o = self.objs_of(&hit);
                self.slot(ctx, "rested").append(&mut o);
                self.happen(Would::BeRestedByUnit, &hit, Cause::Effect(x.this, by), x.stead.as_ref())
            }
            Op::Ready(w) => {
                let all = self.all_of(ctx, w);
                let hit: Vec<Cid> = all.iter().copied().filter(|&c| self.may_ready(c, by)).collect();
                if hit.len() < all.len() { self.failed(ctx) }
                let each = matches!(w, What::It(s) if x.shared.contains(s));
                let own: Vec<Player> = self.players().into_iter().filter(|&q| (q == p || each) && hit.iter().any(|&c| self.cards[c].zone == Zone::Resources && self.cards[c].owner == q)).collect();
                self.deeds.extend(own.into_iter().map(Done::Readied));
                self.ready(&hit);
                let o = self.objs_of(&hit);
                self.fire(On::SetActiveByEffect, &o, &[]);
            }
            Op::Destroy(w) => {
                let all = self.all_of(ctx, w);
                let hit: Vec<Cid> = all.iter().copied().filter(|&c| self.breakable(c, by)).collect();
                if hit.len() < all.len() { self.failed(ctx) }
                self.happen(Would::BeDestroyed, &hit, Cause::Effect(x.this, by), x.stead.as_ref())
            }
            Op::Exile(w) => { let cards = self.all_of(ctx, w); let cards = self.with_pilots(&cards); self.shift(&cards, Zone::Removal, false); }
            Op::ToHand(w) => {
                let cards = self.all_of(ctx, w);
                let units: Vec<Cid> = cards.iter().copied().filter(|&c| self.cards[c].zone.field()).collect();
                let seen = self.notice(On::ReturnedToHand, &self.objs_of(&units), &[]);
                let all = self.with_pilots(&cards);
                self.shift(&all, Zone::Hand, false);
                self.enter(seen);
            }
            Op::ToDeckBottom(w) => {
                let cards = self.all_of(ctx, w);
                let cards = self.with_pilots(&cards);
                let mut groups: Vec<(Player, Vec<Obj>)> = vec![];
                for q in self.players() {
                    let mine: Vec<Obj> = cards.iter().filter(|&&c| self.cards[c].owner == q).map(|&c| self.obj(c)).collect();
                    if !mine.is_empty() { groups.push((q, mine)) }
                }
                self.stack.push(Task::ToBottom { groups, sorted: 0, random: false });
            }
            Op::ShuffleIn(w) => {
                let cards = self.all_of(ctx, w);
                let cards = self.with_pilots(&cards);
                self.shift(&cards, Zone::Deck, true);
                for q in self.players().into_iter().filter(|&q| cards.iter().any(|&c| self.cards[c].owner == q)).collect::<Vec<_>>() { self.shuffle(q); self.fire(On::Shuffled, &[], &[q]) }
            }
            Op::Give(w, what, until) => {
                let Some(battle) = self.running(*until) else { return self.failed(ctx) };
                let what: Vec<Static> = what.iter().filter_map(|s| self.fixed(&x, s)).collect();
                let cards = self.all_of(ctx, w);
                let less = what.iter().any(|s| matches!(s, Static::Ap(n) if *n < 0));
                let before: Vec<(Cid, i32)> = cards.iter().copied().filter(|&c| less && self.cards[c].zone == Zone::Battle && self.side(self.cards[c].owner) != self.side(by)).map(|c| (c, self.ap(c))).collect();
                // What cannot happen has not happened: an AP that enemies cannot reduce keeps nothing of it for later (1-3-3, OQ-47).
                let safe: Vec<Cid> = before.iter().map(|b| b.0).filter(|&c| self.has(c, &Static::ApNotReducedByEnemies)).collect();
                for &c in &cards {
                    for s in &what {
                        if safe.contains(&c) && matches!(s, Static::Ap(n) if *n < 0) { continue }
                        self.ids += 1;
                        let (id, on, owner) = (self.ids, self.obj(c), self.cards[c].owner);
                        if let Static::Has(a) = s { self.lend(ctx, id, a) }
                        let foes = |l: &Vec<Filter>| self.field().into_iter().filter(|&u| self.cards[u].zone == Zone::Battle && self.side(self.cards[u].owner) != self.side(owner) && l.iter().all(|f| self.passes(u, f, owner, Some(on)))).map(|u| self.obj(u)).collect();
                        let bound = if let Static::MustBeAttackedBy(l) = s { foes(l) } else { vec![] };
                        self.mods.push(Mod { id, on, by, what: s.clone(), until: *until, battle, bound })
                    }
                }
                if x.source == Source::Support { self.supported(x.this, &cards) }
                // Reduced is an AP that is lower now: not one that is protected, and not one that was 0.
                let lower: Vec<Cid> = before.iter().filter(|&&(c, ap)| self.ap(c) < ap).map(|b| b.0).collect();
                let lower = self.objs_of(&lower);
                // Nor was it reduced for "If you do".
                if !safe.is_empty() { self.failed(ctx) }
                self.fire(On::ApReducedByEnemy, &lower, &[]);
            }
            Op::PassDamage(a, b, until) => {
                let Some(battle) = self.running(*until) else { return self.failed(ctx) };
                let (Some(&a), Some(&b)) = (self.all_of(ctx, a).first(), self.all_of(ctx, b).first()) else { return };
                self.ids += 1;
                let (id, from, to) = (self.ids, self.obj(a), self.obj(b));
                self.passes.push(Passing { id, from, to, by, until: *until, battle });
            }
            Op::GuardArea(from, until) => {
                let Some(battle) = self.running(*until) else { return self.failed(ctx) };
                let side = self.side(p);
                self.guards.push(Guard { side, from: from.clone(), by, until: *until, battle, less: 0 });
            }
            Op::ReduceArea(n, until) => {
                let Some(battle) = self.running(*until) else { return self.failed(ctx) };
                let side = self.side(p);
                self.guards.push(Guard { side, from: vec![], by, until: *until, battle, less: *n });
            }
            Op::DamageArea(who, n) => {
                let (n, cause, sides) = (self.number(&x, n), Cause::Damage(x.this, by), self.whom_sides(&x, *who));
                if sides.is_empty() { return self.failed(ctx) }
                self.area_hit(&sides, n, cause, Some(ctx));
            }
            Op::DestroyArea(who, n) => {
                let (n, cause) = (count(self, n), Cause::Effect(x.this, by));
                let sides = self.whom_sides(&x, *who);
                if n == 0 || sides.is_empty() { self.failed(ctx) }
                let bases: Vec<Cid> = if n == 0 { vec![] } else { sides.iter().flat_map(|&s| self.areas[s].base.first().copied()).collect() };
                let rest: Vec<(SideId, usize)> = sides.iter().map(|&s| (s, n.saturating_sub(self.areas[s].base.len()))).collect();
                // The Shields of all these areas are shown together (Q406), and the Bases are destroyed in one event (10-1-6-3). They fall right after the Shields and count as the same
                // event for whoever watches (`Blow`).
                let (n, heard) = self.break_shields(&rest, cause);
                if n < rest.iter().map(|r| r.1).sum() { self.failed(ctx) }
                if !bases.is_empty() && !heard.is_empty() { self.blow = Blow { event: 0, heard } }
                let hit: Vec<Cid> = bases.iter().copied().filter(|&b| self.breakable(b, by)).collect();
                if hit.len() < bases.len() { self.failed(ctx) }
                self.happen(Would::BeDestroyed, &hit, cause, None)
            }
            Op::ChooseFrom(slot, from, l, n) => {
                if let Some(a) = self.answer.take() { self.slot(ctx, slot).append(&mut cards_of(&a)); return }
                let all = self.mean(&x, &What::It(from.clone()));
                let fit: Vec<Cid> = all.into_iter().filter(|&c| l.iter().all(|f| self.passes(c, f, p, Some(x.this)))).collect();
                if fit.len() < *n as usize { return self.failed(ctx) }
                let (o, k) = (self.opts(&fit), *n as usize);
                self.ask(Task::Op { ctx, op }, p, Why::Target, o, k, k)
            }
            Op::ChooseUpTo(slot, sel, n) | Op::ChooseJust(slot, sel, n) => {
                if let Some(a) = self.answer.take() { self.slot(ctx, slot).append(&mut cards_of(&a)); return }
                let (cands, most, just) = (self.candidates(&x, sel), count(self, n), matches!(op, Op::ChooseJust(..)));
                if cands.len() < if just { most } else { 1 } || most == 0 { return self.failed(ctx) }
                let (o, most) = (self.opts(&cands), most.min(cands.len()));
                self.ask(Task::Op { ctx, op }, p, Why::Target, o, if just { most } else { 1 }, most)
            }
            Op::DeployCopy(w, rested) => {
                let Some(o) = self.one(&x, w) else { return self.failed(ctx) };
                let def = self.face(o);
                if !self.defs[def].token { return self.failed(ctx) }
                self.stack.push(Task::Arrive { player: p, cards: vec![], tokens: vec![def], rested: *rested })
            }
            Op::ShieldsToHand(n) => {
                let (s, n) = (self.side(p), count(self, n));
                let sh = &self.areas[s].shields;
                let cards = sh[..n.min(sh.len())].to_vec();
                if n == 0 || cards.len() < n { self.failed(ctx) }
                self.shift(&cards, Zone::Hand, false);
            }
            Op::DestroyShields(who, n) => {
                let n = count(self, n);
                let sides = self.whom_sides(&x, *who);
                if n == 0 || sides.is_empty() { self.failed(ctx) }
                let due: Vec<(SideId, usize)> = sides.iter().map(|&s| (s, n)).collect();
                if self.break_shields(&due, Cause::Effect(x.this, by)).0 < n * sides.len() { self.failed(ctx) }
            }
            Op::Deploy(w) | Op::DeployRested(w) => {
                let cards = self.all_of(ctx, w);
                let cards = self.objs_of(&cards);
                self.stack.push(Task::Arrive { player: p, cards, tokens: vec![], rested: matches!(op, Op::DeployRested(_)) });
            }
            Op::DeployAsUnit(..) => {
                let Some(c) = self.get(x.card) else { return self.failed(ctx) };
                let n = &self.def(c).number;
                let Some(d) = self.defs.iter().position(|d| d.changed && d.number == *n) else { return self.failed(ctx) };
                self.cards[c].def = d;
                let cards = self.objs_of(&[c]);
                self.stack.push(Task::Arrive { player: p, cards, tokens: vec![], rested: false });
            }
            Op::DeployPaying(w) => {
                let cards = self.all_of(ctx, w);
                let Some(&c) = cards.first() else { return };
                let cost = self.cost(c) as usize;
                if self.active_resources(p) < cost { return self.failed(ctx) }
                self.paid(p, x.this, cost as u8);
                let cards = self.objs_of(&[c]);
                self.stack.push(Task::Arrive { player: p, cards, tokens: vec![], rested: false });
                self.stack.push(Task::Pay { player: p, cost });
            }
            Op::DeployTokens(number, n, rested) => {
                let def = self.defs.iter().position(|d| d.number == *number).expect("token text loaded with the deck");
                let tokens = vec![def; count(self, n)];
                if tokens.is_empty() { return self.failed(ctx) }
                self.stack.push(Task::Arrive { player: p, cards: vec![], tokens, rested: *rested });
            }
            Op::PlaceExResources(n) | Op::PlaceExRested(n) => {
                let n = count(self, n);
                let k = n.min(self.ex_room(p));
                if n == 0 || k < n { self.failed(ctx) }
                for _ in 0..k { let c = self.token(p, self.ex.1, &[]); self.shift(&[c], Zone::Resources, false); self.cards[c].rested = matches!(op, Op::PlaceExRested(_)); }
                if k > 0 { self.fire(On::ResourcePlaced, &[], &[p]); self.fire(On::ExPlaced, &[], &[p]) }
            }
            Op::PlaceResources(n) | Op::PlaceRested(n) => { let n = count(self, n); if n == 0 || self.place_resources(p, n, matches!(op, Op::PlaceRested(_))) < n { self.failed(ctx) } }
            Op::LookTake(n, f, most) => self.look(ctx, &op, *n, &Take::Hand(f.clone(), *most), Back::AnyOrder),
            Op::Look(n, take, back) => self.look(ctx, &op, *n, take, *back),
            Op::Pair(pilot, unit) => {
                let (Some(&c), Some(&u)) = (self.mean(&x, pilot).first(), self.mean(&x, unit).first()) else { return self.failed(ctx) };
                if !self.takes_pilot(u) || self.cards[u].owner != p || self.def(c).as_pilot().is_none() { return self.failed(ctx) }
                self.pair(c, u);
            }
            Op::Battle(a, b) => {
                let (Some(&a), Some(&b)) = (self.mean(&x, a).first(), self.mean(&x, b).first()) else { return self.failed(ctx) };
                // What triggers from here on belongs to the damage step, and what has triggered before does not, by this effect or an older one.
                self.generation += 1;
                let from = self.generation;
                self.inner.push(from);
                self.begin_battle(self.obj(a), Target::Unit(self.obj(b)), true);
                self.log.push(Ev::Step { step: Step::Damage, side: self.active });
                // Its battle end step comes when this effect is over and what has triggered in the battle is resolved (8-5-4, OQ-23, OQ-46).
                let at = self.stack.iter().rposition(|t| t.quiet()).map_or(0, |i| i + 1);
                self.stack.insert(at, Task::Battle(Step::BattleEnd));
                self.battle_damage();
            }
            Op::Pay(n) => {
                if self.active_resources(p) < *n as usize { return self.failed(ctx) }
                self.paid(p, x.this, *n);
                self.stack.push(Task::Pay { player: p, cost: *n as usize });
            }
            Op::ToDeckTop(w) => {
                let cards = self.all_of(ctx, w);
                self.shift(&cards, Zone::Deck, false);
            }
            Op::ActivateMain(w) | Op::ActivateAction(w) => {
                let Some((card, own, text)) = self.command_of(&x, w, matches!(op, Op::ActivateMain(_))) else { return self.failed(ctx) };
                // The Command part of a paired card: a Command effect in words only since 1.8.0 (OQ-5). Either way the card that acts
                // is the Command, not the Unit above it: replacements, protections and credit must not see a Unit.
                let source = if own || self.cfg.rules.new(Switch::PairedCommandEffect) { Source::Command } else { Source::Ability };
                let main = Ctx::new(p, self.obj(card), self.obj(card), source);
                if !self.text_ok(&main, &text) { return self.failed(ctx) }
                // As long as its effect runs a Command lies in no place, one from the trash like one from the hand (3-4-1, 3-4-3). Then it goes there, and what it says about afterwards
                // comes before the effects that heard it.
                let main = if self.cards[card].zone == Zone::Trash {
                    let o = self.shift(&[card], Zone::Limbo, false)[0];
                    self.stack.push(Task::CardDone { card: o, main: false });
                    Ctx::new(p, o, o, source)
                } else { main };
                self.command_used(p, main.card);
                self.begin(self.printed(card, false, &text), main, &text);
            }
            Op::Modes(modes) => {
                if let Some(a) = self.answer.take() { if let Opt::Mode(i) = a[0] { let ops = modes[i].clone(); self.push_ops(ctx, &ops) } return }
                let o: Vec<Opt> = modes.iter().enumerate().filter(|(_, m)| self.ops_ok(&x, m, false)).map(|(i, _)| Opt::Mode(i)).collect();
                if o.is_empty() { return self.failed(ctx) }
                self.ask(Task::Op { ctx, op }, p, Why::Mode, o, 1, 1);
            }
            Op::May(ops) => {
                if let Some(a) = self.answer.take() { return if a[0] == Opt::Yes { self.push_ops(ctx, ops) } else { self.failed(ctx) } }
                if !self.feasible(&x, ops) { return self.failed(ctx) }
                self.ask(Task::Op { ctx, op }, p, Why::May, vec![Opt::Yes, Opt::No], 1, 1);
            }
            Op::Times(n, ops) => {
                let n = count(self, n);
                if n == 0 { self.failed(ctx) }
                // Each time is a choice of its own (10-3-3), so what was chosen the time before is forgotten.
                fn named(ops: &[Op], out: &mut Vec<String>) { for o in ops { if let Op::Choose(s, ..) | Op::EachChoose(s, ..) | Op::ChooseEach(s, ..) | Op::ChooseFrom(s, ..) | Op::ChooseUpTo(s, ..) | Op::ChooseJust(s, ..) = o { out.push(s.clone()) } o.inner().into_iter().for_each(|l| named(l, out)) } }
                let mut slots = vec![];
                named(ops, &mut slots);
                for _ in 0..n { self.push_ops(ctx, ops); self.stack.push(Task::Forget { ctx, slots: slots.clone() }) }
            }
            // The only place where conditions are read while the effect is carried out: OQ-27 asks for a second look.
            Op::If(c, ops) => if self.holds(&x, c) { self.push_ops(ctx, ops) } else { self.failed(ctx) },
            Op::IfElse(c, a, b) => { let ops = if self.holds(&x, c) { a } else { b }; self.push_ops(ctx, ops) }
            Op::Retarget(w) => {
                let Some(&c) = self.all_of(ctx, w).first() else { return };
                // Only an enemy Unit that attacks has an attack target; otherwise nothing changes (SO-16).
                let Some(b) = self.battles.last().cloned().filter(|b| self.on_field(b.attacker).is_some_and(|a| self.side(self.cards[a].owner) != self.side(p))) else { return self.failed(ctx) };
                let target = Target::Unit(self.obj(c));
                if b.target == target { return self.failed(ctx) }
                self.battles.last_mut().unwrap().target = target;
                let (a, t) = (self.cards[self.get(b.attacker).unwrap()].def, self.cards[c].def);
                self.log.push(Ev::Battle { attacker: a, target: Ok(t), by_effect: true });
            }
            Op::DeployTokenList(l, rested) => {
                let all = l.iter().map(|n| self.defs.iter().position(|d| d.number == *n).expect("token text loaded with the deck"));
                // Each kind goes to its own area, the Units first.
                let (units, bases): (Vec<usize>, Vec<usize>) = all.partition(|&d| self.defs[d].kind == Kind::Unit);
                for tokens in [bases, units] { if !tokens.is_empty() { self.stack.push(Task::Arrive { player: p, cards: vec![], tokens, rested: *rested }) } }
            }
            Op::DeployExBase => { let tokens = vec![self.ex.0]; self.stack.push(Task::Arrive { player: p, cards: vec![], tokens, rested: false }) }
            Op::Reveal(w) => for c in self.all_of(ctx, w) {
                self.cards[c].known = ALL;
                self.log.push(Ev::Reveal { player: self.cards[c].owner, card: self.cards[c].def });
            },
            Op::CopyKeywords(from, to) => {
                let words: Vec<Static> = self.all_of(ctx, from).into_iter().flat_map(|c| self.def(c).keywords.clone()).map(|(k, n)| Static::Kw(k, n)).collect();
                if words.is_empty() { return self.failed(ctx) }
                self.push_ops(ctx, &[Op::Give(to.clone(), words, Until::Turn)]);
            }
            // `by` is "you" in its text too; the loader keeps it out of what others carry out.
            Op::ForTurn(a) => { self.ids += 1; let id = self.ids; self.lend(ctx, id, a); self.standing.push(Standing { id, by, this: x.this, what: (**a).clone() }) }
        }
    }
    /// Whether an effect of this player that says "destroy" can destroy a card.
    fn breakable(&self, c: Cid, p: Player) -> bool { self.side(self.cards[c].owner) == self.side(p) || !self.has(c, &Static::CantBeDestroyedByEnemyEffects) }
    /// The Command whose [Main] (or [Action]) is meant: the card itself, one lying in the trash, or the one paired with a Unit; whether it is
    /// the card itself; its text. A card at work names the effect it has, so that one is not asked for its time.
    pub(crate) fn command_of(&self, x: &Ctx, w: &What, main: bool) -> Option<(Cid, bool, Vec<Part>)> {
        let c = *self.mean(x, w).first()?;
        let own = *w == What::Card || self.cards[c].zone == Zone::Trash;
        let card = if own { c } else { self.cards[c].pilot? };
        let a = self.def(card).command()?;
        let time = *w == What::Card || a.on == When::MainAction || a.on == if main { When::Main } else { When::Action };
        time.then(|| (card, own, a.text.clone()))
    }
    /// A player has discarded for this effect, which belongs to the owner of its card, whoever carries it out.
    fn discarded(&mut self, x: &Ctx, p: Player) { let (by, side) = (self.cards[self.objs[x.card.0 as usize]].owner, self.side(p)); self.deeds.push(Done::Discarded(by, side)) }
    /// A player pays for an effect; that of a Unit is an event.
    pub(crate) fn paid(&mut self, p: Player, this: Obj, n: u8) {
        if n == 0 || self.def(self.objs[this.0 as usize]).kind != Kind::Unit { return }
        let who = self.doer(this);
        self.deeds.push(Done::Paid(p, who, n as i32));
        let mut seen = self.notice(On::Paid, &[], &[p]);
        for w in &mut seen { w.number = n as i32 }
        self.enter(seen);
    }
    /// The players who can be picked.
    pub(crate) fn choosable(&self, x: &Ctx, who: Who, conds: &[Cond]) -> Vec<Player> { self.whom(x, who).into_iter().filter(|&p| conds.iter().all(|c| self.holds(&Ctx { player: p, ..x.clone() }, c))).collect() }
    /// Looking at the top cards of one's own deck (10-3-5). They stay in it until they are moved (OQ-8), and one question at most is asked.
    fn look(&mut self, ctx: u32, op: &Op, n: u8, take: &Take, back: Back) {
        let x = self.read(ctx).clone();
        let p = x.player;
        let top: Vec<Cid> = self.seats[p].deck.iter().copied().take(n as usize).collect();
        let Some(a) = self.answer.take() else {
            // Asked again after somebody's concession, the player is looking already.
            if top.iter().any(|&c| self.cards[c].known == 0) {
                for &c in &top { self.cards[c].known |= 1 << p }
                self.log.push(Ev::Look { player: p, cards: self.defs_of(&top) });
            }
            let back_again = Task::Op { ctx, op: op.clone() };
            return match take {
                // With fewer cards than two there is nothing to divide: the card stays the only one (1-3-2).
                Take::Nothing if top.is_empty() || n > 1 && top.len() < 2 && back != Back::HandOrTrash => { self.failed(ctx); for c in top { self.cards[c].known = 0 } }
                Take::Nothing => { let o = self.opts(&top); self.ask(back_again, p, Why::OnTop, o, (n > 1) as usize, 1) }
                Take::Just(f, m) => {
                    // The first one or nothing; whoever has taken one takes the others as well. Asked again after a concession, the choice begins anew: the number
                    // of cards may hang on the players who are left (ST14-006).
                    self.slot(ctx, "taken").clear();
                    let m = self.number(&x, m).max(0) as usize;
                    let fit: Vec<Cid> = top.into_iter().filter(|&c| f.iter().all(|f| self.passes(c, f, p, Some(x.this)))).collect();
                    let o = if m == 0 || fit.len() < m { vec![] } else { self.opts(&fit) };
                    let most = o.len().min(1);
                    self.ask(back_again, p, Why::Look, o, 0, most)
                }
                Take::Hand(..) | Take::Deploy(..) | Take::Top(..) | Take::Pair(_) => {
                    let (f, most) = match take { Take::Hand(f, n) | Take::Deploy(f, n) | Take::Top(f, n) => (f, n), Take::Pair(f) => (f, &1), Take::Nothing | Take::Just(..) => unreachable!() };
                    // Only this Unit takes the Pilot, if it is still there and can.
                    let free = !matches!(take, Take::Pair(_)) || self.on_field(x.this).is_some_and(|u| self.takes_pilot(u));
                    let fit: Vec<Cid> = if !free { vec![] } else { top }.into_iter().filter(|&c| f.iter().all(|f| self.passes(c, f, p, Some(x.this)))).collect();
                    let (o, max) = (self.opts(&fit), fit.len().min(*most as usize));
                    // Asked even if nothing fits, so that the others learn nothing from the pause.
                    self.ask(back_again, p, Why::Look, o, 0, max)
                }
            };
        };
        let mut picked = self.picked(&a);
        if let Take::Just(f, m) = take {
            let m = self.number(&x, m).max(0) as usize;
            let before: Vec<Cid> = x.slots.iter().filter(|s| s.0 == "taken").flat_map(|s| &s.1).filter_map(|&o| self.get(o)).collect();
            if before.is_empty() && picked.len() == 1 && m > 1 {
                let fit: Vec<Cid> = top.iter().copied().filter(|c| !picked.contains(c) && f.iter().all(|f| self.passes(*c, f, p, Some(x.this)))).collect();
                let mut o = self.objs_of(&picked);
                self.slot(ctx, "taken").append(&mut o);
                let o = self.opts(&fit);
                return self.ask(Task::Op { ctx, op: op.clone() }, p, Why::Look, o, m - 1, m - 1);
            }
            picked.splice(0..0, before);
            self.slot(ctx, "taken").clear();
        }
        let rest: Vec<Cid> = top.into_iter().filter(|c| !picked.contains(c)).collect();
        if *take == Take::Nothing {
            if back == Back::HandOrTrash {
                self.shift(&rest, Zone::Trash, false);
                self.shift(&picked, Zone::Hand, false);
                return;
            }
            if back == Back::TopOrTrash {
                self.shift(&rest, Zone::Trash, false);
                self.shift(&picked, Zone::Deck, false);
                return self.log.push(Ev::Place { player: p, top: picked.len(), bottom: 0 });
            }
            // Of three or more, those for the bottom go there as the player likes, or at random if the card says so (SO-15).
            if rest.len() > 1 {
                let rest = self.objs_of(&rest);
                self.shift(&picked, Zone::Deck, false);
                self.log.push(Ev::Place { player: p, top: picked.len(), bottom: rest.len() });
                return self.stack.push(Task::ToBottom { groups: vec![(p, rest)], sorted: 0, random: back != Back::OneOnTopAnyOrder });
            }
            // Both kinds are moved, the bottom ones first, so that not even the object numbers tell the others which card it was.
            self.shift(&rest, Zone::Deck, true);
            self.shift(&picked, Zone::Deck, false);
            return self.log.push(Ev::Place { player: p, top: picked.len(), bottom: rest.len() });
        }
        if picked.is_empty() { self.failed(ctx) }
        // One card, and it was not taken: the player still decides where it goes.
        if back == Back::Trash { self.shift(&rest, Zone::Trash, false); }
        else if back == Back::TopOrBottom { if !rest.is_empty() { self.stack.push(Task::Op { ctx, op: Op::Look(n, Take::Nothing, back) }) } } else {
            let rest = self.objs_of(&rest);
            self.stack.push(Task::ToBottom { groups: vec![(p, rest)], sorted: 0, random: back == Back::Random });
        }
        if let Take::Pair(_) = take {
            if let (Some(&c), Some(u)) = (picked.first(), self.on_field(x.this)) { self.log.push(Ev::Reveal { player: p, card: self.cards[c].def }); self.pair(c, u) }
            return;
        }
        if matches!(take, Take::Deploy(..)) {
            // Without payment (Q131). The others go back when the Unit is there; its [Deploy] effect waits for the end of this one.
            let cards = self.objs_of(&picked);
            self.stack.push(Task::Arrive { player: p, cards, tokens: vec![], rested: false });
            return;
        }
        for &c in &picked { self.log.push(Ev::Reveal { player: p, card: self.cards[c].def }); self.cards[c].known = ALL }
        self.shift(&picked, if matches!(take, Take::Top(..)) { Zone::Deck } else { Zone::Hand }, false);
    }
    /// The number of the battle a timed effect belongs to; `None` for "during this battle" when there is none.
    fn running(&self, until: Until) -> Option<u32> { match until { Until::Turn | Until::NextStart => Some(0), Until::Battle => self.battles.last().map(|b| b.id) } }
}
/// Whether a border that is a number stands in these filters.
pub(crate) fn bordered(l: &[Filter]) -> bool {
    l.iter().any(|f| match f { Filter::LvUpTo(_) | Filter::ApUpTo(_) => true, Filter::OneOf(l) | Filter::AllOf(l) => bordered(l), Filter::Not(f) => bordered(std::slice::from_ref(f)), _ => false })
}
