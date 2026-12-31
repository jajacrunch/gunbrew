//! What the judge of the random games asks about the course of a game: the rules of a turn, of a battle and of the end, worked out once more from the
//! position before an action, the one after it and what the log tells between them. It does not ask the functions that carried the action out, and
//! says nothing where an effect could have a word in it.
use crate::books::{def_of, price, sure, Books};
use crate::cards::*;
use crate::ledger::front;
use crate::engine::*;
use crate::observe::Ev;
use crate::rules::*;
use crate::state::*;
use std::collections::{BTreeMap, HashMap};

type Res = Result<(), String>;

/// What has to be remembered from one action to the next.
#[derive(Default)]
pub struct Course {
    /// The turn in which each timed effect was first seen.
    born: BTreeMap<u32, u32>,
    /// How often each once-per-turn effect was activated, by turn.
    uses: HashMap<(u32, Obj, Key), u32>,
    /// All sides in the order of the turns, also those who are out by now.
    table: Vec<SideId>,
    /// Where the log stands: the step, and the steps that a battle by an effect has interrupted.
    now: Option<(Step, Vec<Step>)>,
    /// In an action step: whose turn it is to act, and which sides have passed since somebody last did something.
    right: Option<(SideId, Vec<SideId>)>,
    /// The attack in which a Unit has blocked.
    blocked: Option<u32>,
    /// The Unit whose <Support> has just been used, and how much it gives.
    support: Option<(Obj, i32)>,
    /// What has happened since somebody could last act freely, as bits (`kind`); all of them if nobody knows.
    heard: Option<u32>,
    /// Of this turn: how often each once-per-turn effect that triggers by itself has done something, by player, card and place; how many lives of each
    /// card there were on the field; and the effect about which a question is open.
    turn: u32, spent: HashMap<(Player, usize, Place), usize>, lives: HashMap<(Player, usize), usize>, open: Option<(Player, usize, Place)>,
    /// How often the text of a card has been at work in this turn, for what it gives.
    gave: HashMap<usize, usize>,
    /// What is at work and what has still to come.
    books: Books,
    /// How many battles by an effect have begun and not ended.
    inner: usize,
    /// The Units that <Repair> has still to serve in this end step.
    repairs: Vec<usize>,
    /// Before the first turn: who has still to be asked about their hand, and who of the team that is asked now wants a new one.
    hands: Option<Vec<Player>>, wants: Vec<Player>,
}
impl Course {
    /// `b`: before the action `a`, `s`: after it, `new`: what the log tells of it. The log of `b` is not read.
    pub fn check(&mut self, b: &State, s: &State, a: &Action, new: &[Ev]) -> Res { self.all(b, s, a, new).into_iter().next().map_or(Ok(()), |x| Err(x.1)) }
    /// Every complaint, with the name of the question.
    pub fn all(&mut self, b: &State, s: &State, a: &Action, new: &[Ev]) -> Vec<(&'static str, String)> {
        let mut said = vec![];
        let mut ask = |name: &'static str, r: Res| if let Err(e) = r { said.push((name, e)) };
        if self.table.is_empty() { self.table = b.order.clone() }
        // Before the game the order is only being chosen.
        if !b.started { self.table = s.order.clone() }
        ask("lasts", self.lasts(b, s, a));
        ask("begins", self.begins(b, s, a, new));
        ask("played", played(b, a));
        ask("attack", attack(b, s, a, new));
        ask("defeats", defeats(b, s, new));
        ask("blocks", self.blocks(b, s, new));
        ask("steps", self.steps(b, s, a, new));
        ask("begin", begin(b, s, new));
        ask("end", end(b, a, new));
        ask("repairs", self.repairs(b, s, new));
        ask("aimed", aimed(b, s, a, new));
        ask("damage", damage(b, s, a, new));
        let books = self.books.walk(b, s, a, new);
        // What lasts for this battle alone is seen neither before nor after.
        if !self.books.gave() { ask("aside", aside(b, s, new)) }
        ask("amounts", amounts(b, s, new));
        ask("ends", ends(b, s, new));
        ask("rounds", self.rounds(b, s, a, new));
        ask("supports", self.supports(b, s, a, new));
        ask("once", self.once(b, s, a, new));
        ask("causes", self.causes(b, s, a, new));
        crate::ledger::all(b, s, a, new, &mut ask);
        said.extend(books);
        said
    }
    /// What is for a turn does not work in the next one, and what is once per turn is not used twice.
    fn lasts(&mut self, b: &State, s: &State, a: &Action) -> Res {
        if s.outcome.is_none() {
            for m in &s.mods { let t = *self.born.entry(m.id).or_insert(s.turn); if m.until == Until::Turn && t != s.turn { return Err(format!("{:?} for the turn {t} still works in turn {}", m.what, s.turn)) } }
        }
        if let Act::Activate(o, i) = a.act {
            let (key, x) = b.usable(b.get(o).unwrap()).swap_remove(i);
            let n = self.uses.entry((b.turn, o, key)).or_default();
            *n += 1;
            if x.once && *n > 1 { return Err(format!("{:?} once per turn, used {n} times", x.on)) }
        }
        Ok(())
    }
    /// The next side in the order of the turns that is still there (12-2-1, 12-2-4).
    fn after(&self, x: SideId, there: impl Fn(SideId) -> bool) -> Option<SideId> {
        let (i, n) = (self.table.iter().position(|&y| y == x)?, self.table.len());
        (1..=n).map(|k| self.table[(i + k) % n]).find(|&y| there(y))
    }
    /// Every step of a turn and of a battle comes, in its order (7-1, 7-6-1, 8-1), and is a step of the player whose turn it is.
    fn steps(&mut self, b: &State, s: &State, a: &Action, new: &[Ev]) -> Res {
        use Step::*;
        let begun = new.iter().filter(|e| matches!(e, Ev::Step { step: Active, .. })).count();
        if s.outcome.is_none() && s.turn as usize != b.turn as usize + begun { return Err(format!("turn {} after turn {} with {begun} active steps", s.turn, b.turn)) }
        // Without a memory the position tells it: while effects have Units battle, perhaps one battle inside another, the step of the turn stands still (OQ-23).
        let (mut last, mut under) = self.now.take().unwrap_or_else(|| { let mut l = vec![b.step]; l.extend(b.battles.iter().filter(|x| x.by_effect).map(|_| Damage)); (l.pop().unwrap(), l) });
        // Whoever has left in the middle of their turn may still have been waited for.
        let (mut side, mut fled, mut out) = (b.active, !b.order.contains(&b.active), vec![]);
        for (i, e) in new.iter().enumerate() {
            if let Ev::Defeat { side: x } = e { out.push(*x); fled |= *x == side }
            let Ev::Step { step, side: whose } = e else { continue };
            let over = fled || !b.started;
            if *step == Active {
                // The next player in the order of the game who is still there; the first turn is that of whoever was chosen.
                let next = self.after(side, |x| b.order.contains(&x) && !out.contains(&x));
                if b.started && next.is_some_and(|x| x != *whose) { return Err(format!("the turn of side {whose} comes after that of side {side}")) }
                (side, fled) = (*whose, out.contains(whose));
            } else if *whose != side { return Err(format!("{step:?} of side {whose} in the turn of side {side}")) }
            // A battle by an effect has a damage step and an end of its own (OQ-23), and what it has interrupted goes on.
            if *step == Damage && i > 0 && matches!(new[i - 1], Ev::Battle { by_effect: true, .. }) { under.push(last); last = Damage; continue }
            if *step == BattleEnd { if let (Damage, Some(x)) = (last, under.pop()) { last = x; continue } }
            let after: &[Step] = match last {
                Setup | Cleanup | TurnOver => &[Active], Active => &[Start], Start => &[Draw], Draw => &[Resource], Resource => &[Main],
                // Back in the main phase after a battle by an effect.
                Main => &[Attack, EndAction, Main],
                Attack => &[Block, BattleEnd], Block => &[BattleAction, BattleEnd], BattleAction => &[Damage, BattleEnd], Damage => &[BattleEnd], BattleEnd => &[Main],
                EndAction => &[End], End => &[Hand], Hand => &[Cleanup],
            };
            // With the player whose turn it is the turn ends in the middle.
            if !after.contains(step) && !(*step == Active && over) { return Err(format!("{step:?} follows {last:?}")) }
            // A battle stops before its damage step only if one of the two is gone (8-2-4, 8-3-5, 8-4-2).
            if *step == BattleEnd && last != Damage && !self.halted(b, s, a, &new[..i]) { return Err(format!("the battle ends after {last:?}, and both sides of it are still there")) }
            if *step == Active { under.clear() }
            last = *step;
        }
        // The step of the turn is the first that was interrupted.
        let now = under.first().unwrap_or(&last);
        if s.outcome.is_none() && s.started && *now != s.step && s.step != BattleEnd { return Err(format!("the log stands at {now:?}, the game at {:?}", s.step)) }
        self.now = Some((last, under));
        Ok(())
    }
    /// Whether the attacker or the target of the attack was gone when the lines `new` had been told.
    fn halted(&self, b: &State, s: &State, a: &Action, new: &[Ev]) -> bool {
        let (o, t) = match (a.act, b.battles.iter().rev().find(|x| !x.by_effect)) { (Act::Attack(o, t), _) => (o, t), (_, Some(x)) => (x.attacker, x.target), _ => return false };
        // Another target since then: the log tells its face, not which card it is, so ask whether a card with this face has left.
        let turns = |e: &Ev| match e { Ev::Block { card, .. } => Some(*card), Ev::Battle { target: Ok(d), by_effect: true, .. } => Some(*d), _ => None };
        if let Some((i, d)) = new.iter().enumerate().rev().find_map(|(i, e)| turns(e).filter(|_| !matches!(new.get(i + 1), Some(Ev::Step { step: Step::Damage, .. }))).map(|d| (i, d))) {
            return s.on_field(o).is_none() || new[i..].iter().any(|e| matches!(e, Ev::Move { cards, from: Zone::Battle, .. } if cards.iter().any(|c| front(s, c.0) == front(s, d))));
        }
        // If nothing has moved, the position before tells it.
        let x = if new.iter().any(|e| matches!(e, Ev::Move { .. })) { s } else { b };
        x.on_field(o).is_none() || match t { Target::Unit(u) => x.on_field(u).is_none(), Target::Side(q) => !x.order.contains(&q) || new.iter().any(|e| matches!(e, Ev::Defeat { side } if *side == q)) }
    }
    /// The action step (9-1 to 9-5, 12-2-8): the player after the active one begins, then one after the other, and it is over when all have passed in a row.
    fn rounds(&mut self, b: &State, s: &State, a: &Action, new: &[Ev]) -> Res {
        let after = |c: &Course, x: SideId| c.after(x, |y| s.order.contains(&y)).unwrap_or(x);
        if b.ask.as_ref().is_some_and(|k| k.why == Why::Action) && a.act != Act::Concede {
            let x = b.side(a.player);
            let next = after(self, x);
            if let Some((due, passed)) = &mut self.right {
                if a.act == Act::Pass { passed.push(x) } else { passed.clear() }
                *due = next;
            }
        }
        if s.outcome.is_some() { return Ok(()) }
        for (i, e) in new.iter().enumerate() {
            let Ev::Step { step, side } = e else { continue };
            if matches!(step, Step::EndAction | Step::BattleAction) { self.right = Some((after(self, *side), vec![])); continue }
            // With the active player the turn is over, also if somebody still had to finish an effect after they had left (OQ-14).
            let left = !b.order.contains(&b.active) || new[..i].iter().any(|e| matches!(e, Ev::Defeat { side } if *side == b.active));
            if *step == Step::Active || left { self.right = None }
            // A battle by an effect ends without a word about the step it stands in. One that has lost a side goes on until all have passed as well (8-4-2, 9-5).
            if *step == Step::Active { self.inner = 0 }
            if *step == Step::Damage && i > 0 && matches!(new[i - 1], Ev::Battle { by_effect: true, .. }) { self.inner += 1; continue }
            if *step == Step::BattleEnd && self.inner > 0 { self.inner -= 1; continue }
            if let Some((_, passed)) = self.right.take() { if !b.order.iter().all(|x| passed.contains(x) || !s.order.contains(x)) { return Err(format!("the action step is over when only the sides {passed:?} have passed")) } }
        }
        let Some(k) = s.ask.as_ref().filter(|k| k.why == Why::Action) else { return Ok(()) };
        let next = self.right.as_ref().map(|r| after(self, r.0));
        let Some((due, passed)) = &mut self.right else { return Ok(()) };
        if !s.order.contains(due) { *due = next.unwrap() }
        if s.order.iter().all(|x| passed.contains(x)) { return Err("the action step goes on after all have passed".into()) }
        if s.side(k.player) != *due { return Err(format!("side {} acts when it is the turn of side {due}", s.side(k.player))) }
        Ok(())
    }
    /// <Blocker> (8-3, 13-1-4): who may block, once in each attack, and the attack then goes to the Unit that has blocked.
    fn blocks(&mut self, b: &State, s: &State, new: &[Ev]) -> Res {
        if let (Some(k), Some(x)) = (s.ask.as_ref().filter(|k| k.why == Why::Block), s.battles.last()) {
            let mut due = blockers(s, x, s.side(k.player));
            let mut got: Vec<Obj> = k.options.iter().filter_map(|o| if let Opt::Card(o) = o { Some(*o) } else { None }).collect();
            due.sort(); got.sort();
            if due != got || due.is_empty() { return Err(format!("{} Units are asked to block instead of {}", got.len(), due.len())) }
            // Only the player who is attacked, or whose Unit is; before 1.10.0 every enemy (12-2-9).
            let hit = match x.target { Target::Side(t) => t, Target::Unit(u) => s.side(s.cards[s.objs[u.0 as usize]].owner) };
            if s.side(k.player) != hit && (s.cfg.rules.new(Switch::RoyaleBlockerScope) || s.side(k.player) == s.active) { return Err(format!("P{} is asked to block and is not attacked", k.player + 1)) }
        }
        // The step is over without a question, and nothing has happened since.
        if let Some(i) = at(new, Step::Block) {
            if let (true, Some(x)) = (at(new, Step::BattleAction).is_some_and(|j| j + 1 == new.len() && j == i + 1), s.battles.last()) {
                let hit = match x.target { Target::Side(t) => t, Target::Unit(u) => s.side(s.cards[s.objs[u.0 as usize]].owner) };
                if !blockers(s, x, hit).is_empty() { return Err("a Unit with <Blocker> is not asked".into()) }
            }
        }
        for (i, e) in new.iter().enumerate() {
            let (Ev::Block { player, card }, Some(x)) = (e, b.battles.last()) else { continue };
            if self.blocked.replace(x.id) == Some(x.id) { return Err("<Blocker> twice in one attack".into()) }
            if b.side(*player) == b.active || b.step != Step::Block { return Err("a block outside the block step or by the attacker".into()) }
            // It is rested for it (13-1-4-1), or something else happens in place of that.
            let replaced = b.ask.as_ref().is_some_and(|k| k.why == Why::Replace) || new[..i].iter().any(|e| matches!(e, Ev::Trigger { .. }));
            if !replaced && !new[..i].iter().any(|e| matches!(e, Ev::Rest { cards } if cards.contains(card))) { return Err("a Unit blocks and is not rested for it".into()) }
            let moved = new[i + 1..].iter().any(|e| matches!(e, Ev::Move { .. } | Ev::Battle { .. }));
            let goes = s.battles.last().is_some_and(|y| y.id == x.id && matches!(y.target, Target::Unit(u) if s.on_field(u).is_some_and(|c| s.cards[c].def == *card && s.cards[c].owner == *player)));
            if !moved && s.outcome.is_none() && !goes { return Err("the attack does not go to the Unit that has blocked".into()) }
        }
        Ok(())
    }
    /// Before the first turn (6-2-1-4 to 6-2-1-7, 12-2-1, 12-2-3, 12-3-5): who begins, in which direction it goes on, and that everybody is asked once and in this order whether
    /// they want a new hand, which then is the top of their deck; whoever keeps theirs has the same.
    fn begins(&mut self, b: &State, s: &State, a: &Action, new: &[Ev]) -> Res {
        if b.started { return Ok(()) }
        let there = |x: &SideId| s.order.contains(x);
        let players = |l: &[SideId]| l.iter().flat_map(|&x| b.sides[x].clone()).collect::<Vec<Player>>();
        let asked = |s: &State| s.ask.as_ref().filter(|k| k.why == Why::Redraw).map(|k| k.player);
        if let (Some(k), Act::Pick(o)) = (&b.ask, a.act) {
            let n = b.sides.len();
            let from = |x: SideId| (0..n).map(|i| (x + i) % n).filter(|y| b.order.contains(y)).collect::<Vec<_>>();
            let due = match (k.why, o) {
                (Why::GoFirst, Opt::Player(p)) => Some(from(b.side(p))),
                (Why::GoFirst, Opt::Yes) => Some(from(b.side(a.player))),
                (Why::GoFirst, _) => Some(from((b.side(a.player) + 1) % n)),
                (Why::Direction, Opt::Mode(1)) => Some(std::iter::once(b.order[0]).chain(b.order[1..].iter().rev().copied()).collect()),
                (Why::Direction, _) => Some(b.order.clone()),
                _ => None,
            };
            if due.as_ref().is_some_and(|l| *l != s.order) { return Err(format!("the turns go {:?}, chosen was {:?}", s.order, due.unwrap())) }
        }
        if self.hands.is_none() { if let Some(p) = asked(b) { let l = players(&b.order); let i = l.iter().position(|&x| x == p).unwrap(); self.hands = Some(l[i..].to_vec()) } }
        if let (Some(p), Act::Pick(o), Some(l)) = (asked(b), a.act, &mut self.hands) {
            l.retain(|&x| x != p);
            if o == Opt::Yes { self.wants.push(p) }
            // In a team they decide together.
            let wait = s.cfg.mode == Mode::Team && s.cfg.rules.new(Switch::TeamRedraw) && l.iter().any(|&q| b.side(q) == b.side(p));
            let fresh = if wait { vec![] } else { std::mem::take(&mut self.wants) };
            for q in players(&b.order) {
                let due = if fresh.contains(&q) { &b.seats[q].deck[..5] } else { &b.seats[q].hand[..] };
                // The first turn may have begun with a card more.
                if due.iter().any(|c| !s.seats[q].hand.contains(c)) || !s.started && s.seats[q].hand.len() != 5 { return Err(format!("P{} has {} hand", q + 1, if fresh.contains(&q) { "asked for a new hand and has another" } else { "kept a hand and has another" })) }
            }
        }
        if asked(s).is_some() && self.hands.is_none() { self.hands = Some(players(&s.order)) }
        if let Some(l) = &mut self.hands {
            l.retain(|&p| there(&b.side(p)));
            self.wants.retain(|&p| there(&b.side(p)));
            if asked(s) != l.first().copied() && s.outcome.is_none() { return Err(format!("{:?} is asked about the hand instead of {:?}", asked(s), l.first())) }
        }
        match new.iter().find_map(|e| if let Ev::Step { side, .. } = e { Some(*side) } else { None }) {
            Some(x) if x != s.order[0] && s.outcome.is_none() && !new.iter().any(|e| matches!(e, Ev::Defeat { .. })) => Err(format!("side {x} begins, and side {} is the first", s.order[0])),
            _ => Ok(()),
        }
    }
    /// <Repair> serves every damaged Unit that has it before the hand step, also if a player puts the effects in order in between (7-6-4-1, 13-1-1-1).
    fn repairs(&mut self, b: &State, s: &State, new: &[Ev]) -> Res {
        let serves = |s: &State, c: Cid| s.cards[c].damage > 0 && s.keyword(c, Keyword::Repair) > 0 && !s.statics(c).contains(&Static::CantRecover);
        let units = |s: &State, side: SideId| s.sides[side].iter().flat_map(|&p| s.seats[p].battle.clone()).filter(|&c| serves(s, c)).map(|c| s.cards[c].def).collect::<Vec<_>>();
        for (i, e) in new.iter().enumerate() {
            match e {
                // Nothing happens between the last pass and this step.
                Ev::Step { step: Step::End, side } if b.step == Step::EndAction && matches!(new[..i], [Ev::Pass { .. }]) => self.repairs = units(b, *side),
                Ev::Recover { cards, .. } => for c in cards { if let Some(k) = self.repairs.iter().position(|x| x == c) { self.repairs.remove(k); } },
                Ev::Step { step: Step::Hand, side } => {
                    let left = units(s, *side);
                    if let Some(d) = std::mem::take(&mut self.repairs).into_iter().find(|d| left.contains(d)) { if s.outcome.is_none() { return Err(format!("<Repair> of {} has not come before the hand step", s.defs[d].number)) } }
                }
                Ev::Step { step: Step::Active, .. } => self.repairs.clear(),
                _ => {}
            }
        }
        Ok(())
    }
    /// <Support n> gives another friendly Unit AP+n for the turn (13-1-3).
    fn supports(&mut self, b: &State, s: &State, a: &Action, new: &[Ev]) -> Res {
        if let Act::Activate(o, i) = a.act {
            let c = b.get(o).unwrap();
            self.support = (b.usable(c).swap_remove(i).0 == Key::Support).then(|| (o, b.keyword(c, Keyword::Support)));
            return Ok(());
        }
        // The question goes with the player who was asked it.
        if self.support.is_some_and(|x| !s.order.contains(&s.side(s.cards[s.objs[x.0.0 as usize]].owner))) { self.support = None }
        let (Some((o, n)), Act::Pick(Opt::Card(t)), Some(Why::Target)) = (self.support, a.act, b.ask.as_ref().map(|k| k.why)) else { return Ok(()) };
        self.support = None;
        let c = b.cards[b.objs[t.0 as usize]].owner;
        if t == o || b.side(c) != b.side(a.player) { return Err("<Support> goes to the Unit itself or to an enemy".into()) }
        let gives = |m: &&Mod| m.on == t && m.what == Static::Ap(n) && m.until == Until::Turn && !b.mods.iter().any(|x| x.id == m.id);
        // Something that waits for it may give the same once more.
        let n_given = s.mods.iter().filter(gives).count();
        if s.on_field(t).is_some() && s.turn == b.turn && (n_given == 0 || n_given > 1 && !new.iter().any(|e| matches!(e, Ev::Trigger { .. }))) { return Err(format!("<Support {n}> does not give AP+{n}")) }
        Ok(())
    }
    /// Nothing triggers without its event (10-1-6-2). The log tells the event before the effect, and nobody is free to act while the effect waits.
    fn causes(&mut self, b: &State, s: &State, a: &Action, new: &[Ev]) -> Res {
        let free = b.started && b.ask.as_ref().is_some_and(|k| matches!(k.why, Why::Main | Why::Action));
        let mut heard = if free { 0 } else { self.heard.unwrap_or(!0) };
        // The log names the card and not the effect that is used. If a player has just used one, it is known which.
        let other = matches!(a.act, Act::Activate(..)) && self.support.is_none();
        for (i, e) in new.iter().enumerate() {
            let Ev::Trigger { place, .. } = e else { heard |= kind(s, new, i, &self.books) & if other { !SUPPORTS } else { !0 }; continue };
            let due = match place.what { Stands::Keyword(Keyword::Repair) => ENDS, Stands::Keyword(Keyword::Breach) => FALLS, _ => printed(s, place).map_or(!0, |a| awaits(&a.on)) };
            if due != !0 && heard & due == 0 { return Err(format!("an effect of {} triggers without its event: {:?} after {:?}", s.defs[place.card].number, place.what, &new[..i])) }
            heard |= COMES;
        }
        self.heard = Some(heard);
        Ok(())
    }
    /// Once per turn also holds for what triggers by itself (13-2-13). The log names the card and the place, so all copies are counted together against their lives
    /// in this turn. What is declined or can do nothing is not used up (SO-111), so only those count after which something has happened.
    fn once(&mut self, b: &State, s: &State, a: &Action, new: &[Ev]) -> Res {
        let happens = |e: Option<&Ev>| match e { Some(Ev::Move { from, .. }) => *from != Zone::Limbo, Some(Ev::Damage { battle, .. }) => !battle, Some(Ev::Recover { .. } | Ev::Rest { .. } | Ev::Ready { .. }) => true, _ => false };
        let field = |s: &State| (0..s.cards.len()).filter(|&c| matches!(s.cards[c].zone, Zone::Battle | Zone::Base)).map(|c| (s.cards[c].owner, s.cards[c].def)).collect::<Vec<_>>();
        if self.turn != b.turn { (self.turn, self.spent, self.lives, self.gave) = (b.turn, HashMap::new(), HashMap::new(), HashMap::new()); for x in field(b) { *self.lives.entry(x).or_default() += 1 } }
        let open = self.open.take().filter(|_| matches!(a.act, Act::Pick(_) | Act::Done));
        let mut again = Ok(());
        let mut used: Vec<(Player, usize, Place)> = open.filter(|_| happens(new.first())).into_iter().collect();
        for (i, e) in new.iter().enumerate() {
            match e {
                Ev::Reveal { card, .. } | Ev::Use { card, .. } => *self.gave.entry(*card).or_default() += 1,
                // One that is itself given gives nothing.
                Ev::Trigger { place: Place { card, what: Stands::Text(i) }, .. } if *i < s.defs[*card].abilities.len() => *self.gave.entry(*card).or_default() += 1,
                _ => {}
            }
            match e {
                Ev::Step { step: Step::Active, .. } => {
                    self.over(s, &mut used)?;
                    (self.turn, self.spent, self.lives, self.gave) = (s.turn, HashMap::new(), HashMap::new(), HashMap::new());
                    for x in field(b) { *self.lives.entry(x).or_default() += 1 }
                    for e in &new[..i] { self.come(e) }
                }
                Ev::Trigger { player, card, place } => {
                    let Some(x) = printed(s, place).filter(|x| x.once) else { continue };
                    let key = (*player, *card, *place);
                    // One that is used up does not activate, and then it has no line. This finds a second use also where nothing here can tell what the effect does.
                    let marks = if self.turn == b.turn { b.used.iter().filter(|u| (b.cards[b.objs[u.0.0 as usize]].owner, b.face(u.0), b.place(u.1, u.0)) == key).count() } else { 0 };
                    if marks >= self.most(s, &key) { again = Err(format!("an effect of {} that works once per turn comes after it has been used {marks} times", s.defs[place.card].number)) }
                    let gives = matches!(x.text.first(), Some(Part::Do(l)) if matches!(l.first(), Some(Op::Give(What::This, ..)))) && s.mods.iter().any(|m| !b.mods.iter().any(|y| y.id == m.id) && s.cards[s.objs[m.on.0 as usize]].def == *card);
                    if happens(new.get(i + 1)) || gives { used.push(key) } else if i + 1 == new.len() { self.open = Some(key) }
                }
                e => self.come(e),
            }
        }
        self.over(s, &mut used)?;
        again
    }
    /// A card that comes to the field begins a life.
    fn come(&mut self, e: &Ev) { if let Ev::Move { player, cards, to: Zone::Battle | Zone::Base, .. } = e { for c in cards { *self.lives.entry((*player, c.0)).or_default() += 1 } } }
    fn over(&mut self, s: &State, used: &mut Vec<(Player, usize, Place)>) -> Res {
        for k in used.drain(..) {
            let most = self.most(s, &k);
            let n = self.spent.entry(k).or_default();
            *n += 1;
            if *n > most { return Err(format!("an effect of {} that works once per turn has worked {n} times", s.defs[k.2.card].number)) }
        }
        Ok(())
    }
    /// How often such an effect may work in this turn.
    fn most(&self, s: &State, k: &(Player, usize, Place)) -> usize {
        let lives = |d: usize| (0..s.seats.len()).map(|p| self.lives.get(&(p, d)).copied().unwrap_or(0)).sum::<usize>().max(1);
        // One that is given works once for each card that has it and each time it is given (OQ-43 leaves open whether two that one Unit has count as one).
        let given = matches!(k.2.what, Stands::Text(i) if i >= s.defs[k.2.card].abilities.len());
        if given { lives(k.1) * lives(k.2.card).max(self.gave.get(&k.2.card).copied().unwrap_or(0)) } else { lives(k.2.card) }
    }
}
const FIELD: u32 = 1; const ATTACKS: u32 = 2; const BLOCKS: u32 = 4; const FALLS: u32 = 8; const HURTS: u32 = 16; const HEALS: u32 = 32; const RESTS: u32 = 64; const WAKES: u32 = 128;
const CLEANS: u32 = 256; const HOME: u32 = 512; const BEGINS: u32 = 1024; const ENDS: u32 = 2048; const PAYS: u32 = 4096; const PLACES: u32 = 8192; const SHUFFLES: u32 = 16384;
const DRAWS: u32 = 32768; const BREAKS: u32 = 65536; const USES: u32 = 131072; const COMES: u32 = 262144;
// Closer: a Pilot under a Unit, one that links; an attack on a player, on a Unit; how something falls; in battle, by an effect; not by the rule of the active step; with an EX Resource.
const PAIRS: u32 = 1 << 19; const LINKS: u32 = 1 << 20; const AT_PLAYER: u32 = 1 << 21; const AT_UNIT: u32 = 1 << 22; const SLAIN: u32 = 1 << 23; const RAZED: u32 = 1 << 24;
const BATTLES: u32 = 1 << 25; const BURNS: u32 = 1 << 26; const STIRS: u32 = 1 << 27; const EXTRA: u32 = 1 << 28; const SUPPORTS: u32 = 1 << 29;
/// What kinds of event a line of the log is.
fn kind(s: &State, new: &[Ev], i: usize, books: &Books) -> u32 {
    let bit = |x: bool, k: u32| if x { k } else { 0 };
    // The line of the rule comes right after its step, once for each player of the side.
    let rule = |x: Step| new[..i].iter().rev().find(|e| !matches!(e, Ev::Move { from: Zone::Deck, to: Zone::Hand, .. })).is_some_and(|e| matches!(e, Ev::Step { step, .. } if *step == x));
    match &new[i] {
        Ev::Move { cards, from, to, .. } => {
            let on = matches!(to, Zone::Battle | Zone::Base);
            let (pilots, units) = (cards.iter().any(|c| s.defs[c.0].as_pilot().is_some()), cards.iter().any(|c| s.defs[c.0].as_pilot().is_none()));
            bit(on && units, FIELD) | bit(on && pilots, PAIRS) | bit(on && pilots && books.bond(i) != Some(false), LINKS)
                // A token goes out of the game instead.
                | bit(matches!(to, Zone::Hand | Zone::Outside) && from.field(), HOME)
                | bit(*from == Zone::Deck && *to == Zone::Hand && !rule(Step::Draw), DRAWS) | bit(*to == Zone::Resources, PLACES) | bit(*from == Zone::Shields, BREAKS)
        }
        Ev::Step { step, .. } => match step {
            Step::Attack => ATTACKS | match i.checked_sub(1).map(|i| &new[i]) { Some(Ev::Battle { target: Ok(_), .. }) => AT_UNIT, Some(Ev::Battle { target: Err(_), .. }) => AT_PLAYER, _ => AT_UNIT | AT_PLAYER },
            Step::Start => BEGINS, Step::End => ENDS, Step::Cleanup | Step::Active => CLEANS, _ => 0,
        },
        Ev::Destroy { .. } => { let (slain, razed) = books.way(i).unwrap_or((true, true)); FALLS | bit(slain, SLAIN) | bit(razed, RAZED) }
        Ev::Damage { battle, .. } => HURTS | if *battle { BATTLES } else { BURNS },
        Ev::Ready { .. } => WAKES | bit(!rule(Step::Active), STIRS),
        Ev::Pay { ex, .. } => PAYS | bit(*ex > 0, EXTRA),
        Ev::Block { .. } => BLOCKS, Ev::Recover { .. } => HEALS, Ev::Rest { .. } => RESTS, Ev::Shuffle { .. } => SHUFFLES, Ev::Use { .. } => USES | SUPPORTS, Ev::Reveal { .. } => USES, Ev::Trigger { .. } => COMES,
        _ => 0,
    }
}
/// The kinds of event one of which must have been there before this can trigger.
fn awaits(on: &When) -> u32 {
    match on {
        // A Shield has no line of its own that tells how it was destroyed.
        When::Burst => BREAKS, When::Destroys { how: How::Any, .. } => FALLS | BREAKS, When::Destroys { how: How::Effect, .. } => RAZED | BREAKS, When::Destroys { .. } => SLAIN | BREAKS,
        When::Deals { .. } => BATTLES, When::Supports(_) => SUPPORTS,
        // A Command is played, or an effect that has come before activates it.
        When::Plays(..) => USES | COMES,
        When::On(o, _) => match o {
            On::Deployed => FIELD, On::Paired => PAIRS, On::Linked => LINKS,
            On::Attacks | On::Attacked => ATTACKS, On::AttacksPlayer => AT_PLAYER, On::AttacksUnit => AT_UNIT,
            On::Blocks => BLOCKS,
            On::Destroyed => FALLS | BREAKS, On::DestroyedByDamage => SLAIN | BREAKS, On::DestroyedByEffect => RAZED | BREAKS,
            On::Damaged | On::DamagedByEnemy => HURTS, On::DamagedByEnemyEffect | On::DamagedByEffect => BURNS, On::DamagedInBattle => BATTLES,
            On::Recovered => HEALS, On::RestedByEffect | On::RestedByEnemyEffect => RESTS, On::SetActive => WAKES, On::SetActiveByEffect => STIRS,
            On::TurnEffectEnded => CLEANS, On::ReturnedToHand => HOME, On::TurnStart => BEGINS, On::TurnEnd => ENDS, On::ExUsed => EXTRA, On::Paid => PAYS,
            On::ResourcePlaced | On::ExPlaced => PLACES, On::Shuffled => SHUFFLES, On::DrewByEffect => DRAWS,
            // Less AP: no line tells of it.
            On::ApReducedByEnemy => !0,
        },
        // Something in place of an event that then never comes, what follows a Command, and what nobody waits for.
        _ => !0,
    }
}
/// Whose waiting effects are asked for, when a player chooses among several: Bursts first (10-1-6-8), then what triggered last (10-1-6-7), and of that
/// the effects of the active player before those of the others (10-1-6-6, 12-2-4).
pub fn waits(s: &State) -> Res {
    let place = |p: Player| { let n = s.order.len(); let i = |x: SideId| s.order.iter().position(|&y| y == x).unwrap_or(0); (i(s.side(p)) + n - i(s.active)) % n };
    // Whether one that waits comes before this one.
    let early = |w: &Waiting| s.waiting.iter().any(|x| {
        let newer = x.generation > w.generation && (x.burst == w.burst || w.burst && s.cfg.rules.new(Switch::TriggerDuringBursts));
        let burst = x.burst && !w.burst && !(w.generation > x.generation && s.cfg.rules.new(Switch::TriggerDuringBursts));
        newer || burst || x.generation == w.generation && x.burst == w.burst && place(x.player) < place(w.player)
    });
    // The one whose player is asked whether they want it has been chosen by the same rule.
    if let Some(Task::Resolve(w) | Task::Develop(w)) = s.stack.last() { if early(w) { return Err("an effect is asked for before its time".into()) } }
    if let Some(Task::Order(l)) = s.stack.last() {
        let w = &s.waiting[l[0]];
        if early(w) { return Err("an effect is asked for before its time".into()) }
        if l.iter().any(|&i| s.side(s.waiting[i].player) != s.side(w.player)) { return Err("the effects of several sides are put in order together".into()) }
    }
    // A card between two places has somebody who puts it away: it is being played, its effect is at work, or it is a Burst that waits.
    for &c in &s.limbo {
        let o = s.obj(c);
        let kept = s.stack.iter().any(|t| match t { Task::Finish { card, .. } | Task::Played { card, .. } | Task::CardDone { card, .. } => *card == o, Task::Arrive { cards, .. } => cards.contains(&o), Task::Resolve(w) | Task::Develop(w) => w.card == o, _ => false })
            || s.waiting.iter().any(|w| w.card == o) || s.ctxs.iter().any(|x| x.card == o);
        if !kept { return Err(format!("{} lies between two places, and nobody puts it away", s.def(c).number)) }
    }
    Ok(())
}
/// The text at a place of a card.
pub(crate) fn printed<'a>(s: &'a State, at: &Place) -> Option<&'a Ability> {
    let (Stands::Text(i), d) = (at.what, &s.defs[at.card]) else { return None };
    d.abilities.get(i).or_else(|| d.given().get(i - d.abilities.len()).copied())
}
/// The Units of a side that could block now: active, with <Blocker>, not the target that was named, and not against <High-Maneuver> (8-3-1, 8-3-3, 13-1-4, 13-1-6).
fn blockers(s: &State, x: &Battle, side: SideId) -> Vec<Obj> {
    if s.on_field(x.attacker).is_none_or(|c| s.keyword(c, Keyword::HighManeuver) > 0) { return vec![] }
    let able = |&c: &Cid| !s.cards[c].rested && Target::Unit(s.obj(c)) != x.named && s.keyword(c, Keyword::Blocker) > 0 && !s.statics(c).contains(&Static::CantBlock);
    s.sides[side].iter().flat_map(|&p| s.seats[p].battle.iter().copied()).filter(able).map(|c| s.obj(c)).collect()
}
/// Whom a Unit may attack, by the rules and by what is written on the cards: a player or a rested Unit of an enemy (8-2-1, 12-2-7), not in the turn it came
/// unless it is linked (3-2-6), "can't" before "may" (10-1-5-6).
pub fn aims(s: &State, c: Cid) -> Vec<Target> {
    let (me, words) = (s.cards[c].owner, s.statics(c));
    let says = |w: Static| words.contains(&w);
    let new = s.cards[c].entered == s.turn;
    let free = !new || s.linked(c) || says(Static::MayAttackWhenDeployed);
    if s.cards[c].rested || says(Static::CantAttack) || new && says(Static::CantAttackWhenDeployed) || !free && !says(Static::MayAttackUnitsWhenDeployed) { return vec![] }
    // It is rested first and the target chosen then (8-2-1), so what is written on the cards is read with the Unit rested. That takes a copy, and only where a word is about resting.
    let rested;
    let s = if s.board().iter().any(|x| matches!(x.2.on, When::Always(..)) && of_rest::ability(x.2)) || s.mods.iter().any(|m| of_rest::word(&m.what)) {
        let mut t = State::with((**s).clone());
        t.cards[c].rested = true;
        rested = t;
        &rested
    } else { s };
    let words = s.statics(c);
    let says = |w: Static| words.contains(&w);
    let fits = |l: &[Filter], x: Cid, by: Player, this: Cid| l.iter().all(|f| s.passes(x, f, by, Some(s.obj(this))));
    let mut out = vec![];
    for side in s.order.iter().copied().filter(|&x| x != s.side(me)) {
        if free && !says(Static::CantAttackPlayer) && !says(Static::CantAttackSide(side)) { out.push(Target::Side(side)) }
        for u in s.sides[side].iter().flat_map(|&p| s.seats[p].battle.iter().copied()) {
            // Q355: the permission for the first turn is for rested Units and nothing else.
            let open = s.cards[u].rested || free && words.iter().any(|w| matches!(w, Static::MayAttackActive(l) if fits(l, u, me, c)));
            let hidden = s.statics(u).iter().any(|w| matches!(w, Static::CantBeAttackedBy(l) if fits(l, c, s.cards[u].owner, u)));
            if open && !hidden { out.push(Target::Unit(s.obj(u))) }
        }
    }
    // Who has to be chosen: first by an effect for a time, which binds the Units that were there (Q289, SO-32), then by a constant one.
    let bound = |t: &Target| matches!(t, Target::Unit(u) if s.mods.iter().any(|m| m.on == *u && m.bound.contains(&s.obj(c))));
    let calls = |t: &Target| matches!(t, Target::Unit(u) if { let u = s.get(*u).unwrap(); s.statics(u).iter().any(|w| matches!(w, Static::MustBeAttackedBy(l) if fits(l, c, s.cards[u].owner, u))) });
    if out.iter().any(bound) { out.retain(bound) } else if out.iter().any(calls) { out.retain(calls) }
    out
}
/// Whether a text asks anywhere which cards are rested or active.
mod of_rest {
    use crate::cards::*;
    pub fn ability(x: &Ability) -> bool { x.cond.as_ref().is_some_and(cond) || matches!(&x.on, When::Always(w, l) if what(w) || l.iter().any(word)) }
    fn all(l: &[Filter]) -> bool {
        l.iter().any(|f| match f {
            Filter::Rested | Filter::Active => true,
            Filter::OneOf(l) | Filter::AllOf(l) | Filter::LowestLv(l) | Filter::HighestLv(l) | Filter::LowestLvOfAll(l) | Filter::LowestHp(l) | Filter::BattlingA(_, l) | Filter::PilotOn(l) | Filter::PilotIs(l) => all(l),
            Filter::Not(f) => all(std::slice::from_ref(f)), Filter::LvUpTo(n) | Filter::ApUpTo(n) => num(n),
            _ => false,
        })
    }
    fn what(w: &What) -> bool { match w { What::All(s) => all(&s.2), What::Both(a, b) => what(a) || what(b), _ => false } }
    fn num(n: &Num) -> bool {
        match n { Num::Count(w, l) | Num::Names(w, l) => what(w) || all(l), Num::Sub(a, b) | Num::Plus(a, b) => num(a) || num(b), Num::Div(a, _) => num(a), Num::Lv(w) | Num::Ap(w) | Num::Damage(w) => what(w), _ => false }
    }
    fn cond(c: &Cond) -> bool {
        match c { Cond::AtLeast(n, _) | Cond::AtMost(n, _) => num(n), Cond::Fights(l) => all(l), Cond::All(l) => l.iter().any(cond), Cond::Someone(_, c) | Cond::Not(c) => cond(c), _ => false }
    }
    pub fn word(w: &Static) -> bool {
        match w {
            Static::MayAttackActive(l) | Static::CantBeAttackedBy(l) | Static::MustBeAttackedBy(l) => all(l), Static::ApBy(_, n) | Static::KwBy(_, n) => num(n), Static::Has(x) => ability(x),
            _ => false,
        }
    }
}
/// What is offered in the main phase and in an action step, against the cards: every attack that may be made and no other; a Unit, a Base or a Pilot whose text says
/// nothing about playing it exactly if Lv. and cost are there (7-5-2); a Command only at its time (7-5-2-1, 9-3-1).
pub fn offered(s: &State, acts: &[Action]) -> Res {
    let Some(ask) = &s.ask else { return Ok(()) };
    let (main, side) = (ask.why == Why::Main, s.side(ask.player));
    if !main && ask.why != Why::Action { return Ok(()) }
    if main && side != s.active { return Err("the main phase of a player whose turn it is not".into()) }
    if !acts.iter().any(|a| a.act == if main { Act::EndMain } else { Act::Pass }) { return Err("nobody can pass".into()) }
    for &p in s.order.iter().flat_map(|&x| &s.sides[x]) { if acts.iter().filter(|a| a.player == p && a.act == Act::Concede).count() != 1 { return Err(format!("P{} cannot give up", p + 1)) } }
    for a in acts.iter().filter(|a| a.act != Act::Concede) { if s.side(a.player) != side { return Err("something is offered to a player who has to wait".into()) } }
    for &p in &s.sides[side] {
        let mine = |f: &dyn Fn(Act) -> bool| acts.iter().any(|a| a.player == p && f(a.act));
        for &c in &s.seats[p].battle {
            let o = s.obj(c);
            let mut got: Vec<Target> = acts.iter().filter_map(|a| if let Act::Attack(x, t) = a.act { (x == o).then_some(t) } else { None }).collect();
            let mut due = if main { aims(s, c) } else { vec![] };
            let rank = |t: &Target| match t { Target::Side(x) => (0, *x as u32), Target::Unit(o) => (1, o.0) };
            got.sort_by_key(rank); due.sort_by_key(rank);
            if got != due { return Err(format!("{} may attack {got:?}, by hand {due:?}", s.def(c).number)) }
        }
        let (here, there) = (s.active_resources(p) as i32, s.seats[p].resources.len() as i32);
        // By hand: its Lv. and cost, and whether nothing in it can keep it from being used.
        let can = |act: Act| price(s, &Action { player: p, act }).is_some_and(|(lv, n)| lv <= there && n <= here);
        let when = |a: &&Ability| if main { matches!(a.on, When::Main | When::MainAction) } else { matches!(a.on, When::Action | When::MainAction) };
        for &c in &s.seats[p].hand {
            let (d, o) = (s.def(c), s.obj(c));
            let play = mine(&|a| a == Act::Play(o));
            if d.kind == Kind::Command {
                let text = d.abilities.iter().find(when);
                if play && text.is_none() { return Err(format!("{} is offered at the wrong time", d.number)) }
                // Something can always be done with it.
                // Before 1.4.0 every part of a Command needs its targets (OQ-24).
                let whole = |x: &Ability| x.text.len() == 1 || s.cfg.rules.new(Switch::CommandTargetsByPortion);
                if !play && text.is_some_and(|x| x.cond.is_none() && sure(&x.text) && whole(x)) && can(Act::Play(o)) { return Err(format!("{} is not offered", d.number)) }
                continue;
            }
            if d.abilities.iter().any(|a| a.from == Some(At::Hand)) { continue }
            let can = main && d.lv.unwrap_or(0) <= there && d.cost.unwrap_or(0) <= here;
            if play != (can && matches!(d.kind, Kind::Unit | Kind::Base)) { return Err(format!("{} is {}offered", d.number, if play { "" } else { "not " })) }
            if d.kind == Kind::Pilot {
                for &u in &s.seats[p].battle {
                    let free = s.cards[u].pilot.is_none() && !s.statics(u).contains(&Static::CantBePaired);
                    if mine(&|a| a == Act::Pair(o, s.obj(u))) != (can && free) { return Err(format!("pairing {} with {} is offered wrongly", d.number, s.def(u).number)) }
                }
            }
        }
        // Whatever is offered: cards of one's own, from the hand or from a trash whose card allows it, for Units of one's own, with Lv. and cost (7-5-2, 12-3-15).
        for a in acts.iter().filter(|a| a.player == p) {
            let wrong = |why: &str| { let o = match a.act { Act::Play(o) | Act::Pair(o, _) | Act::PlayFor(o, _) | Act::Activate(o, _) | Act::Attack(o, _) => o, _ => return Err("something else is offered".into()) }; Err(format!("{:?} of {} is offered: {why}", a.act, s.defs[def_of(s, o)].number)) };
            let own = |o: Obj| s.get(o).filter(|&c| s.cards[c].owner == p);
            match a.act {
                Act::Play(o) | Act::Pair(o, _) | Act::PlayFor(o, _) => {
                    let Some(c) = own(o) else { return wrong("it is not a card of this player") };
                    let (d, z) = (s.def(c), s.cards[c].zone);
                    let allowed = z == Zone::Hand || z == Zone::Trash && !matches!(a.act, Act::PlayFor(..)) && d.abilities.iter().any(|x| matches!(&x.on, When::Always(_, l) if l.contains(&Static::PlayFromTrash)));
                    if !allowed { return wrong("it lies in the wrong place") }
                    // A Command with a Pilot in it that goes under a Unit follows the rules for Pilots; any other has a text for this time, from wherever and however it is played.
                    if d.kind != Kind::Command || matches!(a.act, Act::Pair(..)) { if !main { return wrong("only a Command is played now") } }
                    else if !d.abilities.iter().any(|x| when(&x)) { return wrong("it is not the time for it") }
                    if !can(a.act) { return wrong("the Lv. or the cost is not there") }
                    match a.act {
                        Act::Pair(_, u) => if d.as_pilot().is_none() || own(u).is_none_or(|u| s.cards[u].zone != Zone::Battle || s.cards[u].pilot.is_some() || s.cards[u].unit.is_some() || s.statics(u).contains(&Static::CantBePaired)) { return wrong("it does not go under this Unit") },
                        Act::PlayFor(_, x) => {
                            let fits = |l: &[Filter], x: Cid| l.iter().all(|f| s.passes(x, f, p, Some(o)));
                            let ok = |y: &Ability| own(x).is_some_and(|k| match &y.on { When::PlayBy(l) => s.cards[k].zone == Zone::Battle && s.cards[k].unit.is_none() && fits(l, k), When::PlayAsFor(l, _) => s.cards[k].zone == Zone::Hand && k != c && fits(l, k), _ => false });
                            if !d.abilities.iter().any(ok) { return wrong("nothing in it allows this") }
                        }
                        _ => {}
                    }
                }
                Act::Activate(o, i) => {
                    let Some(c) = own(o) else { return wrong("it is not a card of this player") };
                    let Some((key, x)) = s.usable(c).get(i).cloned() else { return wrong("it has no such effect") };
                    if x.on != if main { When::ActivateMain } else { When::ActivateAction } { return wrong("it is not the time for it") }
                    if x.once && s.used.contains(&(o, key)) { return wrong("it has been used in this turn") }
                    if s.cards[c].zone.field() && !needs(s, c, &x) { return wrong("its Pilot or its link is not there") }
                    if !payable(s, p, c, &x) { return wrong("its price cannot be paid") }
                }
                // Which Units, and whom they attack, has been compared above.
                Act::Attack(o, _) if !main || own(o).is_none_or(|c| !s.seats[p].battle.contains(&c)) => return wrong("it is not a Unit of this player, or not the time for it"),
                _ => {}
            }
        }
        // And whatever can certainly be used is offered.
        for &c in s.seats[p].battle.iter().chain(s.areas[side].base.iter().filter(|&&c| s.cards[c].owner == p)).chain(&s.seats[p].hand).chain(&s.seats[p].trash) {
            for (i, (key, x)) in s.usable(c).into_iter().enumerate() {
                let time = x.on == if main { When::ActivateMain } else { When::ActivateAction };
                // Whether it is used up already is remembered elsewhere.
                let does = if key == Key::Support { s.sides[side].iter().map(|&q| s.seats[q].battle.len()).sum::<usize>() > 1 } else { sure(&x.text) };
                let bare = !x.once && x.needs.is_empty() && x.cond.is_none() && x.cost.iter().all(|c| matches!(c, Cost::Resources(_) | Cost::RestThis | Cost::DiscardThis));
                if time && does && bare && payable(s, p, c, &x) && !mine(&|a| a == Act::Activate(s.obj(c), i)) { return Err(format!("the effect of {} is not offered", s.def(c).number)) }
            }
        }
    }
    Ok(())
}
/// Whether what an effect needs of its Unit is there: a Pilot that fits, a link, an attack that goes on.
fn needs(s: &State, c: Cid, x: &Ability) -> bool {
    let pilot = s.cards[c].pilot.map(|p| s.def(p));
    x.needs.iter().all(|n| match n {
        Need::Paired(l) => pilot.is_some_and(|d| d.as_pilot().is_some_and(|k| l.iter().all(|f| match f {
            Filter::Trait(t) => t.iter().any(|t| k.1.contains(t)), Filter::Name(n) => k.0.contains(n), Filter::NameHas(n) => k.0.iter().any(|x| x.contains(n.as_str())),
            Filter::Colour(x) => d.colour == Some(*x), Filter::LvMax(n) => d.lv.unwrap_or(0) <= *n, Filter::LvMin(n) => d.lv.unwrap_or(0) >= *n,
            _ => true,
        }))),
        Need::Linked => pilot.is_some_and(|d| s.def(c).links_with(d, s.cfg.rules.new(Switch::LinkPartialName))),
        Need::Attacking => s.battles.iter().any(|b| b.attacker == s.obj(c)),
    })
}
/// Whether the price of an effect is there (10-1-7-2), counted by hand; for cards that have to fit, whether there are enough. The card itself pays only once:
/// what has rested or left for one part is not there for the next.
fn payable(s: &State, p: Player, c: Cid, x: &Ability) -> bool {
    let fits = |l: &[Filter], y: Cid| l.iter().all(|f| s.passes(y, f, p, Some(s.obj(c))));
    let leaves = |k: &Cost| matches!(k, Cost::DestroyThis | Cost::BottomThis);
    let falls = x.cost.iter().any(leaves);
    let units = |side: Side, l: &[Filter], without: bool| s.field().into_iter().filter(|&u| {
        let q = s.cards[u].owner;
        let of = match side { Side::Your => q == p, Side::Friendly => s.side(q) == s.side(p), Side::Enemy => s.side(q) != s.side(p), _ => true };
        of && s.cards[u].zone == Zone::Battle && !(without && u == c) && fits(l, u)
    }).collect::<Vec<_>>();
    x.cost.iter().enumerate().all(|(i, k)| match k {
        Cost::Resources(n) => s.active_resources(p) >= *n as usize,
        Cost::RestThis => s.cards[c].zone.field() && !s.cards[c].rested,
        Cost::DiscardThis => s.cards[c].zone == Zone::Hand,
        Cost::DestroyThis => s.cards[c].zone.field(),
        Cost::BottomThis => s.cards[c].zone == Zone::Battle,
        Cost::Discard(l) => s.seats[p].hand.iter().any(|&y| y != c && fits(l, y)),
        Cost::Destroy(n, side, l) => units(*side, l, falls).len() >= *n as usize,
        Cost::DestroyUnlike(n, side, l) => unlike(s, &units(*side, l, falls), *n as usize, &mut vec![]),
        Cost::Exile(n, l) => s.seats[p].trash.iter().filter(|&&y| fits(l, y)).count() >= *n as usize,
        Cost::Rest(n, side, l) => units(*side, l, x.cost.contains(&Cost::RestThis) || x.cost[..i].iter().any(leaves)).into_iter().filter(|&u| !s.cards[u].rested).count() >= *n as usize,
    })
}
/// Whether so many of these cards can be taken that no two share a name (Q511).
fn unlike(s: &State, l: &[Cid], n: usize, taken: &mut Vec<Cid>) -> bool {
    if n == 0 { return true }
    (0..l.len()).any(|i| {
        let names = &s.def(l[i]).names;
        if taken.iter().any(|&c| s.def(c).names.iter().any(|x| names.contains(x))) { return false }
        taken.push(l[i]);
        let ok = unlike(s, &l[i + 1..], n - 1, taken);
        taken.pop();
        ok
    })
}
/// A battle between two Units by an effect: each deals its AP to the other, and nobody else is concerned (8-5-3).
fn aside(b: &State, s: &State, new: &[Ev]) -> Res {
    for i in 0..new.len() {
        let (Ev::Battle { attacker, target: Ok(target), by_effect: true }, Some(Ev::Step { step: Step::Damage, .. })) = (&new[i], new.get(i + 1)) else { continue };
        // What holds only while they battle is seen neither before nor after.
        if b.board().iter().any(|x| { let t = format!("{:?}", x.2); t.contains("Fights") || t.contains("Battling") }) { continue }
        let hits: Vec<(usize, i32)> = new[i + 2..].iter().take_while(|e| matches!(e, Ev::Damage { battle: true, .. } | Ev::Trigger { .. })).filter_map(|e| if let Ev::Damage { cards, .. } = e { Some(cards.clone()) } else { None }).flatten().collect();
        // The log knows faces, so ask only if each is there once, and only if no word speaks of damage and their AP is the same before and after.
        let one = |d: usize| { let l: Vec<Cid> = b.field().into_iter().filter(|&c| b.cards[c].def == d).collect(); (l.len() == 1).then(|| l[0]) };
        let (Some(x), Some(y)) = (one(*attacker), one(*target)) else { continue };
        if !plain(b, x, Some(y)) || b.keyword(x, Keyword::FirstStrike) > 0 { continue }
        for (from, to) in [(x, y), (y, x)] {
            if s.on_field(b.obj(from)).is_none() || s.ap(from) != b.ap(from) { continue }
            let got: Vec<i32> = hits.iter().filter(|h| h.0 == b.cards[to].def).map(|h| h.1).collect();
            if got != Vec::from_iter((b.ap(from) > 0).then(|| b.ap(from))) { return Err(format!("{} deals {got:?} in a battle by an effect", b.def(from).number)) }
        }
    }
    Ok(())
}
/// Whether nothing on these two cards or anywhere else speaks of damage.
fn plain(b: &State, att: Cid, foe: Option<Cid>) -> bool {
    let speaks = |t: String, of: &[&str]| of.iter().any(|k| t.contains(k));
    let elsewhere = |x: &Ability| { let t = || format!("{:?}", x.on); speaks(t(), &["MoreDamage", "GuardShields", "Instead"]) || x.once && speaks(t(), &["Damage", "Reduce"]) };
    b.passes.is_empty() && b.guards.is_empty() && !of_damage(b, att) && !foe.is_some_and(|c| of_damage(b, c)) && !b.board().iter().any(|x| elsewhere(x.2))
}
fn of_damage(b: &State, c: Cid) -> bool { b.statics(c).iter().any(|w| { let t = format!("{w:?}"); t.contains("Damage") || t.contains("Reduce") }) }
/// <Repair n> recovers n and <Breach n> deals n (13-1-1, 13-1-2), and n is the number when it triggered (OQ-44). Asked where the number is the same before and after, so that it was the
/// same between. What waits over a question carries its number: that is asked about when it begins to wait, and what it does is measured by it.
fn amounts(b: &State, s: &State, new: &[Ev]) -> Res {
    let waits = |s: &State| s.waiting.iter().filter_map(|w| { let k = match w.what { Fired::Breach(_) => Keyword::Breach, Fired::Repair => Keyword::Repair, Fired::Ability(..) => return None }; Some((w.this, k, w.number)) }).collect::<Vec<_>>();
    let (old, wait) = (waits(b), waits(s));
    for w in wait.iter().filter(|w| !old.contains(w)) {
        let had = |s: &State| s.on_field(w.0).map(|c| s.keyword(c, w.1)).or_else(|| s.last(w.0).map(|x| x.keyword(w.1)));
        if had(b) == had(s) && had(s) != Some(w.2) { return Err(format!("<{:?} {}> waits, and the Unit has {:?}", w.1, w.2, had(s))) }
    }
    for (i, e) in new.iter().enumerate() {
        let Ev::Trigger { card, place: Place { what: Stands::Keyword(k), .. }, .. } = e else { continue };
        let on = |s: &State| { let mut l: Vec<i32> = s.field().into_iter().filter(|&c| s.cards[c].def == *card).map(|c| s.keyword(c, *k)).collect(); l.sort(); l };
        // The damage of its battle lies on the Unit by then, and a quality can hang on the HP that is left (OQ-45). Two hits: two Units with one name, and nobody can tell whose is which.
        let hits: Vec<i32> = new[..i].iter().filter_map(|e| if let Ev::Damage { cards, battle: true } = e { Some(cards) } else { None }).flatten().filter(|x| x.0 == *card).map(|x| x.1).collect();
        let there = |c: &Cid| b.cards[*c].def == *card;
        let n = if hits.is_empty() { on(b) } else { hits.iter().flat_map(|&h| on(&b.field().into_iter().filter(there).fold(b.clone(), |t, c| hurt(&t, c, h)))).collect() };
        let now = on(s);
        // The Unit can be gone after its battle, and then what it had is all there is to go by.
        let sure = n == now || now.is_empty() && new[..i].iter().all(|e| matches!(e, Ev::Pass { .. } | Ev::Step { .. } | Ev::Damage { .. } | Ev::Destroy { .. } | Ev::Move { .. }));
        // What has waited goes by its own number. If more of the kind have come than were waiting, nobody can tell which is which.
        let due: Vec<i32> = old.iter().filter(|w| !wait.contains(w) && w.1 == *k && b.face(w.0) == *card).map(|w| w.2).collect();
        let came = new.iter().filter(|x| matches!(x, Ev::Trigger { card: c, place: Place { what: Stands::Keyword(j), .. }, .. } if (c, j) == (card, k))).count();
        let (sure, n) = if due.is_empty() { (sure, n) } else { (came <= due.len(), due) };
        if !sure || n.is_empty() { continue }
        match (k, new.get(i + 1)) {
            (Keyword::Repair, Some(Ev::Recover { cards, n: got })) if cards != &[*card] || !n.contains(got) => return Err(format!("<Repair {n:?}> recovers {got}")),
            (Keyword::Breach, Some(Ev::Damage { cards, battle: false })) => {
                let soft = |c: Cid| of_damage(b, c) || of_damage(s, c);
                let bases: Vec<Cid> = b.areas.iter().flat_map(|a| a.base.iter().copied()).collect();
                if !b.guards.is_empty() || !s.guards.is_empty() || bases.into_iter().any(soft) || s.board().iter().chain(&b.board()).any(|x| format!("{:?}", x.2.on).contains("MoreDamage")) { continue }
                if cards.len() != 1 || !n.contains(&cards[0].1) { return Err(format!("<Breach {n:?}> deals {cards:?}")) }
            }
            _ => {}
        }
    }
    Ok(())
}
/// The position with so much more damage on a card.
fn hurt(b: &State, c: Cid, n: i32) -> State { let mut s = b.clone(); s.cards[c].damage += n; s }
/// What lasts for a turn, or until the next start phase of its Unit's player, is gone when that is over (7-6-6-1, 10-1-7), and so are the marks of used effects.
fn ends(b: &State, s: &State, new: &[Ev]) -> Res {
    if s.outcome.is_some() || !b.started { return Ok(()) }
    let fresh = |i: usize| !new[i..].iter().any(|e| matches!(e, Ev::Trigger { .. } | Ev::Use { .. }));
    if let Some(i) = new.iter().rposition(|e| matches!(e, Ev::Step { step: Step::Active, .. })) {
        let was = (b.passes.iter().any(|x| s.passes.contains(x)), fresh(i) && b.guards.iter().any(|x| x.until == Until::Turn && s.guards.contains(x)), b.standing.iter().any(|x| s.standing.contains(x)));
        if was != (false, false, false) || b.mods.iter().any(|m| m.until == Until::Turn && s.mods.contains(m)) { return Err("something for a turn works in the next one".into()) }
        // If nothing has happened in the new turn, there is nothing for a turn at all.
        if fresh(i) && (s.mods.iter().any(|m| m.until == Until::Turn) || !s.passes.is_empty() || !s.guards.is_empty() || !s.standing.is_empty()) { return Err("something for a turn begins with it".into()) }
        if fresh(i) && !s.used.is_empty() { return Err("an effect is used up when the turn begins".into()) }
    }
    if let Some((i, side)) = new.iter().enumerate().rev().find_map(|(i, e)| if let Ev::Step { step: Step::Draw, side } = e { Some((i, *side)) } else { None }) {
        let left = |m: &&Mod| m.until == Until::NextStart && s.on_field(m.on).is_some_and(|c| s.side(s.cards[c].owner) == side);
        if fresh(i) && s.mods.iter().any(|m| left(&m)) { return Err("something until the start phase works after it".into()) }
    }
    // What was only for a battle that goes on, or for this turn, is not lost before its time.
    if new.iter().all(|e| !matches!(e, Ev::Step { .. } | Ev::Move { .. } | Ev::Defeat { .. } | Ev::Damage { .. })) {
        // Less of the next damage, whenever that is: if nothing is left of the damage, no line tells of it (5-21-2; GD04-093, GD04-108).
        let next = |m: &Mod| matches!(m.what, Static::Reduce(_, Damage::Next));
        if let Some(m) = b.mods.iter().find(|m| !s.mods.contains(m) && !next(m)) { return Err(format!("{:?} is gone before its time", m.what)) }
    }
    Ok(())
}
/// Where a step begins in what the log tells.
fn at(new: &[Ev], x: Step) -> Option<usize> { new.iter().position(|e| matches!(e, Ev::Step { step, .. } if *step == x)) }

/// How many cards of a player lie in a place after what the log tells, `new`.
pub(crate) fn lying(b: &State, new: &[Ev], p: Player, z: Zone) -> usize {
    let mut n = b.cards.iter().filter(|c| c.owner == p && c.zone == z).count();
    for e in new { if let Ev::Move { player, cards, from, to } = e { if *player == p { if *to == z { n += cards.len() } if *from == z { n -= cards.len().min(n) } } } }
    n
}
/// The Lv. of a card that says nothing about its own Lv. or cost.
fn played(b: &State, a: &Action) -> Res {
    let (Act::Play(o) | Act::Pair(o, _)) = a.act else { return Ok(()) };
    let d = b.def(b.get(o).unwrap());
    if d.abilities.iter().all(|x| x.from.is_none()) && d.lv.unwrap_or(0) as usize > b.seats[a.player].resources.len() { return Err(format!("{} is played without the Lv.", d.number)) }
    if b.cards[b.get(o).unwrap()].owner != a.player { return Err("somebody plays a card of another player".into()) }
    Ok(())
}
/// Who attacks was active and has not just come, is rested by it, and may attack this target.
fn attack(b: &State, s: &State, a: &Action, new: &[Ev]) -> Res {
    let Act::Attack(o, target) = a.act else { return Ok(()) };
    let c = b.get(o).unwrap();
    let early = b.statics(c).iter().any(|x| matches!(x, Static::MayAttackWhenDeployed | Static::MayAttackUnitsWhenDeployed));
    if b.cards[c].rested || b.cards[c].entered == b.turn && !b.linked(c) && !early { return Err("an attack by a Unit that is rested or has just come".into()) }
    if !s.cards[c].rested && !new.iter().any(|e| matches!(e, Ev::Ready { .. })) && s.on_field(o).is_some() { return Err("the attacker is not rested".into()) }
    if b.cards[c].owner != a.player || b.side(a.player) != b.active || !aims(b, c).contains(&target) { return Err(format!("{} may not attack {target:?}", b.def(c).number)) }
    Ok(())
}
/// The two sides of a battle are those of the attack, and only a block or an effect gives it another target (8-2-1, 8-3-4).
fn aimed(b: &State, s: &State, a: &Action, new: &[Ev]) -> Res {
    let Some(y) = s.battles.first().filter(|y| !y.by_effect) else { return Ok(()) };
    let (o, named, target) = match (a.act, b.battles.first()) {
        (Act::Attack(o, t), None) => (o, t, t),
        (_, Some(x)) if x.id == y.id => (x.attacker, x.named, x.target),
        _ => return Ok(()),
    };
    let turned = new.iter().any(|e| matches!(e, Ev::Block { .. } | Ev::Battle { by_effect: true, .. }));
    if y.attacker != o || y.named != named || !turned && y.target != target { return Err("the attack has another target than the one named".into()) }
    Ok(())
}
/// Every defeat has a reason: a member gave up, was hit without protection, or has no card left in the deck. And who was hit is defeated.
fn defeats(b: &State, s: &State, new: &[Ev]) -> Res {
    for e in new {
        let Ev::Defeat { side } = e else { continue };
        let gave_up = new.iter().any(|e| matches!(e, Ev::Concede { player } if s.side(*player) == *side));
        // Whoever has been asked what happens in place of losing was hit before, in the same step.
        let asked = b.ask.as_ref().is_some_and(|k| k.why == Why::Replace);
        let before = s.log[..s.log.len() - new.len()].iter().rev().take_while(|e| asked && !matches!(e, Ev::Step { .. }));
        let hit = new.iter().chain(before).any(|e| matches!(e, Ev::PlayerHit { side: x, .. } if x == side));
        let empty = s.sides[*side].iter().any(|&p| {
            let mut n = b.seats[p].deck.len() as i64;
            n <= 0 || new.iter().any(|e| {
                if let Ev::Move { player, cards, from, to } = e { if *player == p && *to != Zone::Gone { if *from == Zone::Deck { n -= cards.len() as i64 } if *to == Zone::Deck { n += cards.len() as i64 } } }
                n <= 0
            })
        });
        if !gave_up && !hit && !empty { return Err(format!("side {side} is defeated for no reason")) }
    }
    for e in new {
        let Ev::PlayerHit { side, battle: true, .. } = e else { continue };
        // They choose what happens in place of losing.
        if s.ask.as_ref().is_some_and(|k| k.why == Why::Replace && s.side(k.player) == *side) { continue }
        if !new.iter().any(|e| matches!(e, Ev::Defeat { side: x } if x == side) || matches!(e, Ev::Use { .. } | Ev::Trigger { .. } | Ev::Move { .. })) { return Err(format!("side {side} was hit and plays on")) }
    }
    Ok(())
}
/// Who has won, by the log of the whole game: the last side left (OQ-13), nobody if none is left (OQ-2), or in winner takes all the one who dealt the
/// battle damage that defeated somebody (12-2-5-1).
pub fn who_won(s: &State) -> Res {
    let Some(o) = &s.outcome else { return Ok(()) };
    let out = |x: SideId, from: usize| s.log[from..].iter().position(|e| matches!(e, Ev::Defeat { side } if *side == x)).map(|i| from + i);
    let gave_up = |l: &[Ev], x: SideId| l.iter().any(|e| matches!(e, Ev::Concede { player } if s.side(*player) == x));
    // The defeat comes of this hit if it follows before the next step, and neither has something else taken its place nor has the player given up first.
    let slain = |i: usize, x: SideId| out(x, i).filter(|&j| !gave_up(&s.log[i..j], x) && !s.log[i..j].iter().any(|e| matches!(e, Ev::Step { .. } | Ev::Trigger { .. })));
    // It is the turn of the one who attacks a player. Who is out already wins nothing (1-2-4); who falls in the same moment still does.
    let killer = |i: usize, j: usize| {
        let by = s.log[..i].iter().rev().find_map(|e| if let Ev::Step { side, .. } = e { Some(*side) } else { None })?;
        let fallen = out(by, 0).is_some_and(|k| k < j && (gave_up(&s.log[..j], by) || !s.log[k..j].iter().all(|e| matches!(e, Ev::Defeat { .. }))));
        (!fallen).then_some(by)
    };
    let hits = s.log.iter().enumerate().filter(|_| s.cfg.mode == Mode::RoyaleWinnerTakesAll);
    let killed = hits.filter_map(|(i, e)| if let Ev::PlayerHit { side, battle: true, .. } = e { slain(i, *side).and_then(|j| killer(i, j)) } else { None }).next();
    let left: Vec<SideId> = if let Some(x) = killed { vec![x] } else { (0..s.sides.len()).filter(|&x| out(x, 0).is_none()).collect() };
    if left.len() > 1 { return Err(format!("the game is over with {} sides left", left.len())) }
    let mut due: Vec<Player> = left.iter().flat_map(|&x| s.sides[x].clone()).collect();
    let mut won = o.winners.clone();
    due.sort(); won.sort();
    if due != won { return Err(format!("{won:?} are said to have won, by the log it is {due:?}")) }
    Ok(())
}

/// The begin of a turn: every rested card of that side becomes active, each of its players draws one card and places one Resource.
fn begin(b: &State, s: &State, new: &[Ev]) -> Res {
    // Each step up to the next one. After a defeat in the draw step the next turn begins, and one action can hold the beginnings of several turns.
    let mut starts: Vec<usize> = (0..new.len()).filter(|&i| matches!(new[i], Ev::Step { .. })).collect();
    starts.push(new.len());
    for w in starts.windows(2) {
        let (Ev::Step { step, side }, Some(Ev::Step { step: next, .. })) = (&new[w[0]], new.get(w[1])) else { continue };
        let here = &new[w[0]..w[1]];
        for &p in &b.sides[*side] {
            let moved = |here: &[Ev], x: Zone, y: Zone| here.iter().filter_map(|e| if let Ev::Move { player, from, to, cards } = e { (*player == p && *from == x && *to == y).then_some(cards.len()) } else { None }).collect::<Vec<_>>();
            if (*step, *next) == (Step::Draw, Step::Resource) {
                let first = moved(here, Zone::Deck, Zone::Hand).into_iter().filter(|&n| n == 1).count();
                if first != 1 && !here.iter().any(|e| matches!(e, Ev::Use { .. } | Ev::Trigger { .. })) { return Err(format!("P{} has drawn {first} cards in the draw step", p + 1)) }
            }
            if (*step, *next) == (Step::Resource, Step::Main) {
                // An effect may place more afterwards.
                let rule = here.iter().position(|e| matches!(e, Ev::Use { .. } | Ev::Trigger { .. })).unwrap_or(here.len());
                let n: usize = moved(&here[..rule], Zone::ResourceDeck, Zone::Resources).into_iter().sum();
                let before = |z| lying(b, &new[..w[0]], p, z);
                // One, if there is one and the area holds fewer than fifteen (4-4-2).
                let due = usize::from(before(Zone::ResourceDeck) > 0 && before(Zone::Resources) < 15);
                if n != due { return Err(format!("P{} has placed {n} Resources instead of {due}", p + 1)) }
            }
        }
    }
    // If nothing has happened to any card since the action before.
    let Some(i) = at(new, Step::Active) else { return Ok(()) };
    let touched = |e: &Ev| matches!(e, Ev::Move { .. } | Ev::Rest { .. } | Ev::Ready { .. } | Ev::Defeat { .. } | Ev::Destroy { .. });
    if !b.started || !s.started || new[..i].iter().any(touched) { return Ok(()) }
    let Ev::Step { side, .. } = new[i] else { unreachable!() };
    let cards = b.sides[side].iter().flat_map(|&p| [&b.seats[p].battle, &b.seats[p].resources]).flatten().chain(&b.areas[side].base);
    let mut due: Vec<usize> = cards.filter(|&&c| b.cards[c].rested && !b.statics(c).iter().any(|x| matches!(x, Static::StaysRested | Static::CantReady))).map(|&c| b.cards[c].def).collect();
    let mut done: Vec<usize> = if let Some(Ev::Ready { cards }) = new.get(i + 1) { cards.clone() } else { vec![] };
    due.sort(); done.sort();
    if due != done { return Err(format!("active step: {done:?} set active instead of {due:?}")) }
    Ok(())
}
/// The end of a turn: ten cards in hand at most after the hand step and none discarded beyond that, and <Repair> for every damaged Unit that has it when the last player passes.
fn end(b: &State, a: &Action, new: &[Ev]) -> Res {
    // Counted when the hand step is over: what triggers in the cleanup step may still draw (7-6-6-1).
    if let (Some(j), true) = (at(new, Step::Cleanup), b.started) {
        let i = at(new, Step::Hand).unwrap_or(0);
        for &p in &b.sides[b.active] {
            let gone = new[i..j].iter().any(|e| matches!(e, Ev::Move { player, from: Zone::Hand, .. } if *player == p));
            let n = lying(b, &new[..j], p, Zone::Hand);
            if n > 10 { return Err(format!("P{} ends the hand step with {n} cards in hand", p + 1)) }
            if gone && n != 10 { return Err(format!("P{} keeps {n} cards in the hand step", p + 1)) }
        }
    }
    let (Act::Pass, Step::EndAction, Some(i), Some(j)) = (a.act, b.step, at(new, Step::End), at(new, Step::Hand)) else { return Ok(()) };
    if j < i { return Ok(()) }
    let due = b.sides[b.active].iter().flat_map(|&p| &b.seats[p].battle).filter(|&&c| b.cards[c].damage > 0 && b.keyword(c, Keyword::Repair) > 0 && !b.statics(c).contains(&Static::CantRecover)).count();
    let done = new[i..j].iter().filter(|e| matches!(e, Ev::Recover { .. })).count();
    if done < due { return Err(format!("{done} times <Repair> for {due} Units")) }
    Ok(())
}
/// The damage step of a plain battle: the last player has passed, and nothing that lies on the two cards or anywhere else speaks of damage.
fn damage(b: &State, s: &State, a: &Action, new: &[Ev]) -> Res {
    let (Act::Pass, Step::BattleAction, Some(x)) = (a.act, b.step, b.battles.last()) else { return Ok(()) };
    if !matches!(new, [Ev::Pass { .. }, Ev::Step { step: Step::Damage, .. }, ..]) { return Ok(()) }
    let att = b.get(x.attacker).unwrap();
    let foe = match x.target { Target::Unit(u) => b.on_field(u), Target::Side(t) => b.areas[t].base.first().copied() };
    if !plain(b, att, foe) { return Ok(()) }
    let word = |c: Cid| of_damage(b, c);
    let n = b.ap(att);
    let falls = |f: Cid| b.hp(f) - b.cards[f].damage <= n;
    let hits: Vec<Vec<(usize, i32)>> = new[2..].iter().take_while(|e| !matches!(e, Ev::Step { .. })).filter_map(|e| if let Ev::Damage { cards, battle: true } = e { Some(cards.clone()) } else { None }).collect();
    let want: Vec<Vec<(usize, i32)>> = foe.map_or(vec![], |f| {
        // With <First Strike> the other one hits back with the AP it has when it is damaged.
        let first = b.keyword(att, Keyword::FirstStrike) > 0;
        let ap = if first { hurt(b, f, n.max(0)).ap(f) } else { b.ap(f) };
        let (hit, back) = ((b.cards[f].def, n), (b.cards[att].def, ap));
        // <First Strike>: one after the other, if the other one is still there.
        let blows = if first { vec![vec![hit], if falls(f) { vec![] } else { vec![back] }] } else { vec![vec![hit, back]] };
        blows.into_iter().map(|l| l.into_iter().filter(|h| h.1 > 0).collect::<Vec<_>>()).filter(|l| !l.is_empty()).collect()
    });
    if hits != want { return Err(format!("battle damage {hits:?}, by hand {want:?}")) }
    // Who falls of it, up to the first effect: both of them, or one, or none.
    let taken = |c: Cid| want.iter().flatten().filter(|h| h.0 == b.cards[c].def).map(|h| h.1).sum::<i32>();
    let mut due: Vec<usize> = [Some(att), foe].into_iter().flatten().filter(|&c| b.cards[att].def != foe.map_or(usize::MAX, |f| b.cards[f].def) && taken(c) > 0 && b.cards[c].damage + taken(c) >= b.hp(c)).map(|c| b.cards[c].def).collect();
    let mut fell: Vec<usize> = new[2..].iter().take_while(|e| !matches!(e, Ev::Step { .. } | Ev::Trigger { .. } | Ev::Use { .. })).filter_map(|e| if let Ev::Destroy { cards } = e { Some(cards.clone()) } else { None }).flatten().collect();
    due.sort(); fell.sort();
    if foe.is_none_or(|f| b.cards[f].def != b.cards[att].def) && !due.iter().all(|d| fell.contains(d)) { return Err(format!("{fell:?} fall in the battle instead of {due:?}")) }
    match (x.target, foe) {
        (Target::Unit(_), Some(f)) => {
            let area = &b.areas[b.side(b.cards[f].owner)];
            let done = new.iter().any(|e| matches!(e, Ev::Damage { battle: false, .. } | Ev::Move { from: Zone::Shields, .. }));
            let due = falls(f) && hurt(b, att, taken(att)).keyword(att, Keyword::Breach) > 0 && b.side(b.cards[att].owner) == b.active && !(area.base.is_empty() && area.shields.is_empty()) && !area.base.first().is_some_and(|&k| word(k));
            // Once nothing waits any more.
            if due && !done && s.outcome.is_none() && s.turn == b.turn && s.ask.as_ref().is_some_and(|k| k.why == Why::Main) { return Err("no <Breach>".into()) }
        }
        (Target::Side(t), None) => {
            let shields = &b.areas[t].shields;
            let k: usize = if n <= 0 { 0 } else if b.keyword(att, Keyword::Suppression) > 0 { 2 } else { 1 };
            let k = k.min(shields.len());
            let gone = shields.iter().filter(|&&c| s.cards[c].obj != b.cards[c].obj).count();
            if gone < k { return Err(format!("{gone} Shields destroyed instead of {k}")) }
            // Exactly so many, and the top ones (8-5-2-3, 13-1-7). What the first effect brings about afterwards may take more.
            let first = new.iter().position(|e| matches!(e, Ev::Trigger { .. } | Ev::Use { .. })).unwrap_or(new.len());
            let told: usize = new[..first].iter().map(|e| if let Ev::Move { cards, from: Zone::Shields, to, .. } = e { if *to == Zone::Gone { 0 } else { cards.len() } } else { 0 }).sum();
            if told != k || first == new.len() && s.outcome.is_none() && s.order.contains(&t) && gone != k { return Err(format!("{} Shields destroyed instead of {k}", told.max(gone))) }
            if shields[..k].iter().any(|&c| s.cards[c].obj == b.cards[c].obj) { return Err("a Shield that is not the top one is destroyed".into()) }
            if n > 0 && shields.is_empty() && s.order.contains(&t) && s.outcome.is_none() { return Err("a hit without protection and no defeat".into()) }
        }
        _ => {}
    }
    Ok(())
}
