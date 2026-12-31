//! The second half of the judge of the random games: the log against the table. Every line of the log has to have happened, and nothing may have
//! happened that no line tells. `b`: before an action, `s`: after it, `new`: what the log tells between them. docs/JUDGE.md lists every question.
use crate::cards::*;
use crate::course::lying;
use crate::engine::*;
use crate::observe::Ev;
use crate::rules::*;
use crate::state::*;
use std::collections::BTreeMap;

type Res = Result<(), String>;

/// The first complaint of this half.
pub fn check(b: &State, s: &State, a: &Action, new: &[Ev]) -> Res {
    let mut first = Ok(());
    all(b, s, a, new, &mut |_, r| if first.is_ok() { first = r });
    first
}
/// Every question by its name.
pub(crate) fn all(b: &State, s: &State, a: &Action, new: &[Ev], ask: &mut dyn FnMut(&'static str, Res)) {
    // The first tokens are laid down when the game starts, without a line.
    if !b.started { if s.started { ask("laid_out", laid_out(s, new)) } return }
    ask("announced", announced(b, a, new));
    ask("faces", faces(b, s, new));
    ask("tops", tops(b, new));
    ask("came", came(b, s, new));
    ask("whither", whither(b, s, new));
    ask("marks", marks(b, s, a, new));
    ask("sums", sums(b, s, a, new));
    ask("paid", paid(b, s, new));
    ask("falls", falls(b, s, new));
    ask("bursts", bursts(s, new));
    ask("looked", looked(b, new));
    ask("leaves", leaves(b, s, new));
}
/// The table when the first turn begins (6-2, 12-2-2, 12-3): five cards in hand, six Shields (four of each player of a team), an EX Base for each side and an
/// EX Resource for each player who does not begin. What the first turn has changed already is taken back.
fn laid_out(s: &State, new: &[Ev]) -> Res {
    // A game that begins without a turn is a matter of `Course::steps`.
    let Some(i) = new.iter().position(|e| matches!(e, Ev::Step { .. })) else { return Ok(()) };
    let Ev::Step { side: first, .. } = new[i] else { unreachable!() };
    if s.turn != 1 || !new[i..].iter().all(|e| matches!(e, Ev::Step { .. } | Ev::Move { .. })) { return Ok(()) }
    for p in s.order.iter().flat_map(|&x| s.sides[x].clone()) {
        let at = |z: Zone| {
            let mut n = s.cards.iter().filter(|c| c.owner == p && c.zone == z).count() as i64;
            for e in &new[i..] { if let Ev::Move { player, cards, from, to } = e { if *player == p { if *to == z { n -= cards.len() as i64 } if *from == z { n += cards.len() as i64 } } } }
            n
        };
        let shields = if s.cfg.mode == Mode::Team { 4 } else { 6 };
        for (z, n) in [(Zone::Hand, 5), (Zone::Shields, shields), (Zone::Resources, i64::from(s.side(p) != first)), (Zone::Battle, 0), (Zone::Trash, 0), (Zone::Removal, 0)] {
            if at(z) != n { return Err(format!("P{} begins with {} cards in {z:?} instead of {n}", p + 1, at(z))) }
        }
    }
    for a in s.order.iter().map(|&x| &s.areas[x]) { if a.base.len() != 1 || !s.def(a.base[0]).token { return Err("a side begins without its EX Base".into()) } }
    Ok(())
}
/// The first line names what was done: the card that is played, used or attacks, the block, the pass, the one who gives up.
fn announced(b: &State, a: &Action, new: &[Ev]) -> Res {
    let def = |o: Obj| b.cards[b.objs[o.0 as usize]].def;
    let p = a.player;
    let ok = match a.act {
        Act::Play(o) | Act::Pair(o, _) | Act::PlayFor(o, _) => matches!(new.first(), Some(Ev::Reveal { player, card }) if *player == p && *card == def(o)),
        Act::Activate(o, _) => matches!(new.first(), Some(Ev::Use { player, card }) if *player == p && *card == def(o)),
        Act::Attack(o, t) => {
            let foe = match t { Target::Side(x) => Err(x), Target::Unit(u) => Ok(def(u)) };
            matches!(new, [Ev::Battle { attacker, target, by_effect: false }, Ev::Step { step: Step::Attack, .. }, ..] if *attacker == def(o) && *target == foe)
        }
        Act::EndMain => matches!(new.first(), Some(Ev::Step { step: Step::EndAction, .. })),
        // Nothing waits while somebody may pass, so the next thing is a step, if anything.
        Act::Pass => matches!(new.first(), Some(Ev::Pass { player }) if *player == p) && matches!(new.get(1), None | Some(Ev::Step { .. })),
        Act::Concede => matches!(new, [Ev::Concede { player }, Ev::Defeat { side }, ..] if *player == p && *side == b.side(p)),
        Act::Pick(_) | Act::Done => true,
    };
    if ok { Ok(()) } else { Err(format!("the log does not begin with {:?}: {:?}", a.act, &new[..new.len().min(2)])) }
}
/// A card that lies there as something else (GD05-089) is the same card: its definition as printed.
pub(crate) fn front(s: &State, d: usize) -> usize { if s.defs[d].changed { s.defs.iter().position(|x| !x.changed && x.number == s.defs[d].number).unwrap_or(d) } else { d } }
/// Card by card what the log says has moved, and not only how many (`check_numbers`). Tokens from outside the game need not have been prepared there.
fn faces(b: &State, s: &State, new: &[Ev]) -> Res {
    // What there is more than the log explains, by player, place and face.
    let mut more: BTreeMap<(Player, u8, usize), i64> = BTreeMap::new();
    let face = |d| front(s, d);
    let mut add = |p: Player, z: Zone, d: usize, n: i64| if z != Zone::Outside { *more.entry((p, z as u8, face(d))).or_default() += n };
    for (c, now) in s.cards.iter().enumerate() {
        let was = b.cards.get(c);
        if was.is_some_and(|w| w.zone == now.zone && w.def == now.def) { continue }
        if let Some(w) = was { add(w.owner, w.zone, w.def, -1) }
        add(now.owner, now.zone, now.def, 1);
    }
    for e in new { if let Ev::Move { player, cards, from, to } = e { for c in cards { add(*player, *from, c.0, 1); add(*player, *to, c.0, -1) } } }
    let Some((&(p, z, d), &n)) = more.iter().find(|x| *x.1 != 0) else { return Ok(()) };
    let z = s.cards.iter().chain(&b.cards).map(|c| c.zone).find(|x| *x as u8 == z);
    Err(format!("P{} has {n} times {} more in {z:?} than the log tells", p + 1, s.defs[d].number))
}
/// Cards leave a deck from its top (5-14-1), and whoever looks at cards takes from those and no others (10-3-5). The deck is followed line by line, until it is
/// shuffled or cards are put into it. Only its owner knows which cards these were.
fn tops(b: &State, new: &[Ev]) -> Res {
    if !new.iter().any(|e| matches!(e, Ev::Look { .. } | Ev::Move { from: Zone::Deck, .. })) { return Ok(()) }
    let busy = b.ask.as_ref().is_some_and(|k| !matches!(k.why, Why::Main | Why::Action));
    // What is known of each deck, and the cards somebody is looking at.
    let mut decks: Vec<Option<Vec<usize>>> = (0..b.seats.len()).map(|p| Some(b.defs_of(&b.seats[p].deck))).collect();
    let mut eyes: Vec<Vec<usize>> = (0..b.seats.len()).map(|p| if busy { b.seats[p].deck.iter().filter(|&&c| b.cards[c].known != 0).map(|&c| b.cards[c].def).collect() } else { vec![] }).collect();
    let same = |mut x: Vec<usize>, mut y: Vec<usize>| { x.sort(); y.sort(); x == y };
    let wrong = |p: Player, what: &str| Err(format!("P{} takes or sees other cards than {what}", p + 1));
    for (i, e) in new.iter().enumerate() {
        match e {
            Ev::Move { to: Zone::Gone, .. } => {}
            Ev::Move { player: p, cards, from: Zone::Deck, to } => {
                if !eyes[*p].is_empty() {
                    for c in cards {
                        let Some(k) = eyes[*p].iter().position(|&x| x == c.0) else { return wrong(*p, "those looked at") };
                        eyes[*p].remove(k);
                        if let Some(d) = &mut decks[*p] { if let Some(k) = d.iter().position(|&x| x == c.0) { d.remove(k); } }
                    }
                } else if let Some(d) = &mut decks[*p] {
                    let top: Vec<usize> = d.drain(..cards.len().min(d.len())).collect();
                    if !same(top, cards.iter().map(|c| c.0).collect()) { return wrong(*p, "the top ones of the deck") }
                }
                if *to == Zone::Deck { decks[*p] = None }
            }
            Ev::Move { player: p, to: Zone::Deck, .. } | Ev::Shuffle { player: p } => decks[*p] = None,
            // Its cards have a line of their own for the way into the deck.
            Ev::Place { player: p, .. } => eyes[*p].clear(),
            Ev::Look { player: p, cards } => {
                // The hand of an enemy as it is by now.
                let hand = |q: Player| {
                    let mut l = b.defs_of(&b.seats[q].hand);
                    for e in &new[..i] { if let Ev::Move { player, cards, from, to } = e { if *player == q { for c in cards {
                        if *from == Zone::Hand { if let Some(k) = l.iter().position(|&x| x == c.0) { l.remove(k); } }
                        if *to == Zone::Hand { l.push(c.0) }
                    } } } }
                    l
                };
                if (0..b.seats.len()).any(|q| b.side(q) != b.side(*p) && same(hand(q), cards.clone())) { continue }
                if let Some(d) = &decks[*p] { if !same(d[..cards.len().min(d.len())].to_vec(), cards.clone()) { return wrong(*p, "the top ones of the deck") } }
                eyes[*p] = cards.clone();
            }
            _ => {}
        }
    }
    Ok(())
}
/// When a card came to the field: in the turn in which the log tells it, and that does not change while it stays (3-2-4).
fn came(b: &State, s: &State, new: &[Ev]) -> Res {
    for c in s.field().into_iter().chain(s.field().into_iter().filter_map(|c| s.cards[c].pilot)) {
        let (k, was) = (&s.cards[c], b.cards.get(c));
        if let Some(w) = was.filter(|w| w.obj == k.obj) {
            if w.entered != k.entered { return Err(format!("{} is said to have come in turn {}, before it was turn {}", s.def(c).number, k.entered, w.entered)) }
            continue;
        }
        let (mut turn, mut turns) = (b.turn, vec![]);
        for e in new { match e {
            Ev::Step { step: Step::Active, .. } => turn += 1,
            Ev::Move { player, cards, to, .. } if *player == k.owner && *to == k.zone && cards.iter().any(|x| front(s, x.0) == front(s, k.def)) => turns.push(turn),
            _ => {}
        } }
        if !turns.is_empty() && !turns.contains(&k.entered) { return Err(format!("{} came in turn {turns:?} and is said to have come in turn {}", s.def(c).number, k.entered)) }
    }
    Ok(())
}
/// Where a card goes from the field: a token out of the game and no other card (5-17-2-5), what is destroyed to the trash (5-10-2), and a Pilot goes where its Unit goes (3-3-6).
fn whither(b: &State, s: &State, new: &[Ev]) -> Res {
    use Zone::*;
    if !new.iter().any(|e| matches!(e, Ev::Move { from: Battle | Base | Resources, .. })) { return Ok(()) }
    let old = s.cfg.rules.old(Switch::DestroyedResource);
    let mut fell: &[usize] = &[];
    for e in new {
        let Ev::Move { cards, from: from @ (Battle | Base | Resources), to, .. } = e else { if let Ev::Destroy { cards } = e { fell = cards } else if !matches!(e, Ev::Move { .. }) { fell = &[] } continue };
        if *to == Gone { continue }
        for c in cards {
            let d = &s.defs[c.0];
            let due = if d.token { Outside } else if *from == Resources && old { ResourceDeck } else { Trash };
            if (*to == Outside) != d.token || fell.iter().any(|&f| front(s, f) == front(s, c.0)) && *to != due { return Err(format!("{} goes to {to:?} from the field", d.number)) }
        }
    }
    // The way of a card, if the log tells it once.
    let way = |c: Cid| {
        let f = front(b, b.cards[c].def);
        let mut l = new.iter().enumerate().filter_map(|(i, e)| if let Ev::Move { player, cards, from: Battle, to } = e { (*player == b.cards[c].owner && *to != Gone && cards.iter().any(|x| front(s, x.0) == f)).then_some((i, *to)) } else { None });
        match (l.next(), l.next()) { (Some(x), None) => Some(x), _ => None }
    };
    for (u, k) in b.cards.iter().enumerate() {
        let Some(p) = k.pilot else { continue };
        if b.def(u).token || s.cards[u].obj == k.obj || s.cards[p].obj == b.cards[p].obj { continue }
        let (Some((i, x)), Some((j, y))) = (way(u), way(p)) else { continue };
        if x != y && new[i.min(j)..=i.max(j)].iter().all(|e| matches!(e, Ev::Move { .. })) { return Err(format!("{} goes to {x:?} and its Pilot to {y:?}", b.def(u).number)) }
    }
    Ok(())
}
/// Damage and position of the cards on the field. The log names cards by their face, so this asks about those whose face is there once, before, after and between.
fn marks(b: &State, s: &State, a: &Action, new: &[Ev]) -> Res {
    let field = b.field();
    for &c in &field {
        let (d, o) = (b.cards[c].def, b.obj(c));
        if s.on_field(o).is_none() || field.iter().any(|&x| x != c && b.cards[x].def == d) { continue }
        let on = |z: &Zone| matches!(z, Zone::Battle | Zone::Base);
        if new.iter().any(|e| matches!(e, Ev::Move { cards, from, to, .. } if (on(from) || on(to)) && cards.iter().any(|x| x.0 == d))) { continue }
        let (mut damage, mut rested) = (b.cards[c].damage, b.cards[c].rested);
        if matches!(a.act, Act::Attack(x, _) if x == o) { rested = true }
        let err = |m: &str| Err(format!("{} of P{} {m}", b.def(c).number, b.cards[c].owner + 1));
        for e in new {
            match e {
                Ev::Damage { cards, .. } => for x in cards.iter().filter(|x| x.0 == d) { if x.1 <= 0 { return err("receives no damage, and the log tells of it") } damage += x.1 },
                Ev::Recover { cards, n } if cards.contains(&d) => { if damage <= 0 || *n <= 0 { return err("recovers without damage") } damage = (damage - n).max(0) }
                Ev::Rest { cards } if cards.contains(&d) => { if rested { return err("is rested twice") } rested = true }
                Ev::Ready { cards } if cards.contains(&d) => { if !rested { return err("is set active twice") } rested = false }
                _ => {}
            }
        }
        if damage != s.cards[c].damage { return err(&format!("has {} damage, by the log it is {damage}", s.cards[c].damage)) }
        if rested != s.cards[c].rested { return err(&format!("is {}, by the log it is not", if rested { "active" } else { "rested" })) }
    }
    Ok(())
}
/// The same for cards whose face is there several times: the log does not say which of them it means, but together they have what it tells.
fn sums(b: &State, s: &State, a: &Action, new: &[Ev]) -> Res {
    let field = b.field();
    let mut done = vec![];
    for &c in &field {
        let d = b.cards[c].def;
        if done.contains(&d) { continue }
        done.push(d);
        let all: Vec<Cid> = field.iter().copied().filter(|&x| b.cards[x].def == d).collect();
        let on = |z: &Zone| matches!(z, Zone::Battle | Zone::Base);
        if all.len() < 2 || all.iter().any(|&x| s.on_field(b.obj(x)).is_none()) || new.iter().any(|e| matches!(e, Ev::Move { cards, from, to, .. } if (on(from) || on(to)) && cards.iter().any(|x| x.0 == d))) { continue }
        let times = |l: &[usize]| l.iter().filter(|&&x| x == d).count() as i32;
        let sum = |s: &State| all.iter().map(|&x| s.cards[x].damage).sum::<i32>();
        let lie = |s: &State| all.iter().filter(|&&x| s.cards[x].rested).count() as i32;
        let (mut least, mut most, mut rested) = (sum(b), sum(b), lie(b));
        if let Act::Attack(x, _) = a.act { rested += i32::from(all.iter().any(|&c| b.obj(c) == x)) }
        for e in new { match e {
            Ev::Damage { cards, .. } => { let n: i32 = cards.iter().filter(|x| x.0 == d).map(|x| x.1).sum(); least += n; most += n }
            // Each of them recovers at least one and at most so much.
            Ev::Recover { cards, n } => { least -= n * times(cards); most -= times(cards) }
            Ev::Rest { cards } => rested += times(cards),
            Ev::Ready { cards } => rested -= times(cards),
            _ => {}
        } }
        if !(least..=most).contains(&sum(s)) { return Err(format!("the copies of {} have {} damage together, by the log it is {least} to {most}", b.def(c).number, sum(s))) }
        if rested != lie(s) { return Err(format!("{} copies of {} are rested, by the log it is {rested}", lie(s), b.def(c).number)) }
    }
    Ok(())
}
/// Paying rests as many active Resources as the log says and takes the EX Resources out of the game (7-5-2-2-3, 5-17-3-2-3).
fn paid(b: &State, s: &State, new: &[Ev]) -> Res {
    let resource = |d: &usize| s.defs[*d].kind == Kind::Resource;
    for p in 0..b.seats.len() {
        let (mut n, mut ex, mut gone, mut other) = (0, 0, 0, false);
        for e in new {
            match e {
                Ev::Pay { player, normal, ex: x } if *player == p => { n += normal + x; ex += x }
                Ev::Move { player, cards, from: Zone::Resources, to } if *player == p => { gone += cards.len(); other |= *to == Zone::Gone }
                Ev::Move { player, to: Zone::Resources, .. } if *player == p => other = true,
                Ev::Rest { cards } | Ev::Ready { cards } | Ev::Destroy { cards } => other |= cards.iter().any(resource),
                _ => {}
            }
        }
        if other { continue }
        let went = b.active_resources(p) as i64 - s.active_resources(p) as i64;
        if gone != ex || went != n as i64 { return Err(format!("P{} pays {n} Resources, {ex} of them EX: {went} are used and {gone} gone", p + 1)) }
    }
    Ok(())
}
/// What is destroyed leaves the field, and right then (5-10-2, 10-1-6-4). A player is hit only if nothing lies in their shield area (8-5-2-2).
fn falls(b: &State, s: &State, new: &[Ev]) -> Res {
    for (i, e) in new.iter().enumerate() {
        if let Ev::Destroy { cards } = e {
            // The lines of the same moment: one for each owner and way.
            let mut left: Vec<usize> = new[i + 1..].iter().take_while(|e| matches!(e, Ev::Move { .. })).filter_map(|e| if let Ev::Move { cards, from: Zone::Battle | Zone::Base | Zone::Resources, .. } = e { Some(cards.iter().map(|c| front(s, c.0))) } else { None }).flatten().collect();
            for &d in cards { match left.iter().position(|&x| x == front(s, d)) { Some(k) => { left.swap_remove(k); } None => return Err("a card that is destroyed stays".into()) } }
        }
        if let Ev::PlayerHit { side, battle: true, n } = e {
            if *n <= 0 { return Err("a player is hit without damage".into()) }
            if b.sides[*side].iter().any(|&p| lying(b, &new[..i], p, Zone::Shields) + lying(b, &new[..i], p, Zone::Base) > 0) { return Err(format!("side {side} is hit in spite of its shield area")) }
        }
    }
    Ok(())
}
/// A Shield with a [Burst] is not put away before its owner has been asked (8-5-2-3-1, 13-1-7-4). Only where the first instruction can always be carried out:
/// nobody is asked about a text that can do nothing (10-2-2).
fn bursts(s: &State, new: &[Ev]) -> Res {
    let sure = |a: &Ability| a.on == When::Burst && a.cond.is_none() && matches!(a.text.first(), Some(Part::Do(l)) if matches!(l.first(), Some(Op::ToHand(What::Card) | Op::Deploy(What::Card) | Op::Draw(Num::N(1..)))));
    for w in new.windows(2) {
        let [Ev::Move { from: Zone::Shields, to: Zone::Limbo, .. }, Ev::Move { cards, from: Zone::Limbo, to: Zone::Trash, .. }] = w else { continue };
        if let Some(c) = cards.iter().find(|c| s.defs[c.0].abilities.iter().any(sure)) { return Err(format!("nobody is asked about the [Burst] of {}", s.defs[c.0].number)) }
    }
    Ok(())
}
/// Every card that somebody has looked at goes somewhere: to the top, to the bottom or out of the deck.
fn looked(b: &State, new: &[Ev]) -> Res {
    for (i, e) in new.iter().enumerate() {
        let Ev::Place { player: p, top, bottom } = e else { continue };
        let look = new[..i].iter().rposition(|e| matches!(e, Ev::Look { player, .. } if player == p));
        let n = match look { Some(j) => if let Ev::Look { cards, .. } = &new[j] { cards.len() } else { 0 }, None => b.seats[*p].deck.iter().filter(|&&c| b.cards[c].known != 0).count() };
        let gone: usize = new[look.unwrap_or(0)..i].iter().map(|e| if let Ev::Move { player, cards, from: Zone::Deck, to } = e { if player == p && *to != Zone::Deck { cards.len() } else { 0 } } else { 0 }).sum();
        if n != top + bottom + gone { return Err(format!("P{} has looked at {n} cards and puts {top} on top and {bottom} below, and {gone} are gone", p + 1)) }
    }
    Ok(())
}
/// Who is defeated is out with every card, and nobody else is (12-2-5-2). The end is told once, as the last thing, with the winners.
fn leaves(b: &State, s: &State, new: &[Ev]) -> Res {
    let ends: Vec<&Vec<Player>> = new.iter().filter_map(|e| if let Ev::End { winners } = e { Some(winners) } else { None }).collect();
    if let Some(o) = &s.outcome { return if matches!(new.last(), Some(Ev::End { winners }) if *winners == o.winners) && ends.len() == 1 { Ok(()) } else { Err("the end of the game is not told as it is".into()) } }
    if !ends.is_empty() { return Err("the log tells of an end, and the game goes on".into()) }
    let out: Vec<SideId> = new.iter().filter_map(|e| if let Ev::Defeat { side } = e { Some(*side) } else { None }).collect();
    if (0..b.sides.len()).any(|x| s.order.contains(&x) != (b.order.contains(&x) && !out.contains(&x))) { return Err("those who play on are not those who have not been defeated".into()) }
    if s.cards.iter().any(|k| out.contains(&s.side(k.owner)) && k.zone != Zone::Gone) { return Err("a card of somebody who is out is still there".into()) }
    Ok(())
}
