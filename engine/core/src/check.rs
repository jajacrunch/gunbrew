//! What the loader refuses. A field or combination the engine does not carry out is an error that names the card,
//! never something it silently passes over: a card typed wrongly must not get into a game.
use crate::cards::*;
use std::collections::{BTreeMap, BTreeSet};

type Res = Result<(), String>;
fn no(m: impl Into<String>) -> Res { Err(m.into()) }
fn need(ok: bool, m: &str) -> Res { if ok { Ok(()) } else { no(m) } }

/// What an effect may refer to at some point of its text.
#[derive(Clone)]
struct Scope {
    /// The card that has the effect is on the field, so "this" means something; the place it lies in.
    this: Option<At>,
    /// The card itself is somewhere else: a Command or Burst card at work, a card in hand or trash.
    card: bool,
    burst: bool, hit: bool, peeked: bool, number: bool, drawn: bool,
    /// A player has been picked; this card has been destroyed; a card would be rested.
    chosen: bool, killed: bool, rested: bool,
    /// The third value: `bodies`.
    slots: BTreeMap<String, (At, Option<Kind>, bool)>,
    /// Names that can stand for more than one card.
    many: BTreeSet<String>,
}

impl Scope {
    /// For an instruction carried out by somebody who knows nothing of what was chosen here, and for what is judged card by card.
    fn bare(&self) -> Scope { Scope { slots: BTreeMap::new(), many: BTreeSet::new(), number: false, drawn: false, peeked: false, ..self.clone() } }
    /// A name of the engine's own for the cards an instruction has dealt with; a second time under the same name there are more of them.
    fn name(&mut self, name: &str, at: At, one: bool) { if self.slots.insert(name.into(), (at, None, false)).is_some() || !one { self.many.insert(name.into()); } }
    /// Whether these words speak of one card.
    fn one(&self, w: &What) -> bool { match w { What::It(s) => !self.many.contains(s), What::All(_) | What::Both(..) => false, What::This | What::Card | What::ThisPilot => true } }
    /// For what a card on the field has.
    fn on(at: At) -> Scope { Scope { this: Some(at), card: false, burst: false, hit: false, peeked: false, number: false, drawn: false, chosen: false, killed: false, rested: false, slots: BTreeMap::new(), many: BTreeSet::new() } }
}

impl CardDef {
    /// What a loader must refuse whatever the format.
    pub fn check(&self) -> Res { self.body().map_err(|m| format!("{}: {m}", self.number)) }
    fn body(&self) -> Res {
        use Kind::*;
        let plain = self.token || self.kind == Resource;
        need(!plain || self.colour.is_none() && self.lv.unwrap_or(0) == 0 && self.cost.unwrap_or(0) == 0, "a token or Resource has no colour, Lv. or cost")?;
        need(plain || self.colour.is_some(), "the card has no colour")?;
        need(self.lv.unwrap_or(0) >= 0 && self.cost.unwrap_or(0) >= 0 && self.ap >= 0 && self.hp >= 0, "a printed value is negative")?;
        // The invented cards of the tests may leave these out: their printed values are those of rules/fixtures.csv, or do not matter.
        if !self.number.starts_with("FIX-") {
            need(plain || self.lv.is_some(), "the card has no Lv.")?;
            need(plain || self.cost.is_some(), "the card has no cost")?;
            need(!self.names.is_empty(), "the card has no name")?;
            need(self.hp > 0 || !matches!(self.kind, Unit | Base), "a Unit or Base without HP")?;
            // No known card can show whether a Base hits back; refuse a real one until a ruling exists (OQ-4).
            need(self.kind != Base || self.ap == 0, "a Base with AP: OQ-4 is open")?;
        }
        need(self.names.iter().chain(&self.traits).chain(&self.terrain).all(|s| !s.is_empty()), "an empty name, trait or terrain")?;
        need(self.kind == Unit || self.link.is_empty(), "only a Unit card has a link condition")?;
        need(self.link.iter().all(|l| match l { Link::Name(s) | Link::Trait(s) => !s.is_empty() }), "an empty link condition")?;
        need(self.kind == Unit || self.keywords.is_empty(), "only a Unit card prints keywords; a Pilot gives them with a constant effect below its name")?;
        self.keywords.iter().try_for_each(|&(k, n)| keyword(k, n))?;
        need(matches!(self.kind, Unit | Base) || self.terrain.is_empty(), "only Units and Bases have a terrain")?;
        need(!self.token || matches!(self.kind, Unit | Base | Resource), "a token is a Unit, Base or Resource")?;
        need(self.kind != Resource || self.abilities.is_empty() && self.ap == 0 && self.hp == 0, "a Resource has no effects, AP or HP")?;
        need(self.kind == Command || self.pilot.is_none(), "only a Command card has a Pilot part")?;
        need(self.kind != Command || self.ap == 0 && self.hp == 0, "AP and HP of a Command belong to its Pilot part")?;
        if let Some(p) = &self.pilot { need(!p.name.is_empty() && p.ap >= 0 && p.hp >= 0, "a Pilot part without a name or with a negative value")? }
        if let (Some(a), Some(b)) = &self.valid { need(a <= b, "the last day comes before the first")? }
        need([&self.valid.0, &self.valid.1].into_iter().flatten().all(|d| crate::rules::is_date(d)), "a date is not written as 2026-12-24")?;
        need(self.regions.iter().all(|r| crate::rules::Config::REGIONS.contains(&r.as_str())), "a region that is not known")?;
        let named = self.question.strip_prefix("SO-").is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()));
        need(if self.regions.is_empty() { self.question.is_empty() } else { named }, "regions and a question such as SO-4 belong together: it says in what the prints differ")?;
        need(self.kind != Command || self.command().is_some() || self.status == Status::Unimplemented, "a Command without a Main or Action effect")?;
        need(self.abilities.iter().filter(|a| matches!(a.on, When::Main | When::Action | When::MainAction)).count() < 2, "two command effects on one card")?;
        need(self.abilities.iter().filter(|a| a.on == When::Burst).count() < 2, "two [Burst] effects on one card")?;
        // Nobody has said which of two such prices is paid.
        let prices = self.abilities.iter().flat_map(|a| if let When::Always(_, s) = &a.on { &s[..] } else { &[] }).filter(|s| matches!(s, Static::PlayAs(_) | Static::CostOnIs(..))).count();
        need(prices < 2, "two prices on one card that both take the place of the printed one")?;
        self.abilities.iter().try_for_each(|a| self.ability(a, None))
    }

    /// `given`: the effect is given to a card in that place by another effect.
    fn ability(&self, a: &Ability, given: Option<At>) -> Res {
        use Kind::*;
        let place = given.or(match self.kind { Unit | Pilot => Some(At::Battle), Base => Some(At::Base), _ => None });
        need(!a.below || self.kind == Pilot && given.is_none(), "only a Pilot has text below its name")?;
        let command = matches!(a.on, When::Main | When::Action | When::MainAction);
        let activated = matches!(a.on, When::ActivateMain | When::ActivateAction);
        let constant = matches!(a.on, When::Always(..));
        let triggered = matches!(a.on, When::On(..) | When::Destroys { .. } | When::Supports(_) | When::Deals { .. } | When::Plays(..));
        let after = a.on == When::AfterCommand;
        need(given.is_none() || !command && a.on != When::Burst && a.from.is_none(), "an effect that cannot be given")?;
        need(!after || self.kind == Command && given.is_none(), "what follows a Command on a card that is none")?;
        need(!command || self.kind == Command, "a Main or Action effect on a card that is not a Command")?;
        need(a.on != When::Burst || !self.token, "a token is never a Shield")?;
        // Where the effect works.
        let off_field = command || after || a.on == When::Burst || a.from.is_some();
        need(off_field || self.kind != Command || given.is_some(), "a Command is not on the field, so this effect would never work")?;
        need(off_field || self.kind != Pilot || a.below || given.is_some(), "text above a Pilot's name works only as [Burst] or from hand or trash")?;
        need(a.from.is_none() || activated && matches!(a.from, Some(At::Hand | At::Trash)) || constant && (a.from == Some(At::Trash) || a.from == Some(At::Hand) && matches!(&a.on, When::Always(_, s) if s.iter().any(Static::prices))) || matches!(a.on, When::PlayBy(_) | When::PlayAsFor(..)), "a place where this effect does not work")?;
        // Which fields the kind of effect uses.
        need(!a.once || activated || triggered || matches!(a.on, When::Instead(..)) || matches!(&a.on, When::Always(_, s) if s.iter().all(Static::wards)), "once per turn on an effect that does not count its uses")?;
        need(a.needs.is_empty() || !off_field, "During Pair or During Link on an effect that is not on the field")?;
        need(!a.needs.contains(&Need::Attacking) || place == Some(At::Battle), "a Base never does that")?;
        need(a.cost.is_empty() || activated, "a cost on an effect that is not activated")?;
        need(a.development == 0 || triggered, "Development on an effect that does not trigger")?;
        // Whose turn it is belongs to the event of a triggered effect: in the wrong turn it does not trigger at all (10-1-6-2). So does what has to be in play at that moment (GD06-125, SO-105).
        need(a.cond.is_none() || constant && (a.from != Some(At::Trash) || matches!(&a.on, When::Always(_, s) if s.iter().any(Static::prices))) || triggered && a.cond.as_ref().is_some_and(of_event), "a condition of this form belongs to a constant effect; a triggered one has at most whose turn it is and what is in play, the others open with If")?;
        let silent = constant || matches!(a.on, When::PlayBy(_) | When::PlayAsFor(..));
        need(silent == a.text.is_empty(), if silent { "a text on a constant effect" } else { "an effect without a text" })?;
        for n in &a.needs { if let Need::Paired(f) = n { need(f.iter().all(|f| matches!(f, Filter::Name(_) | Filter::NameHas(_) | Filter::Colour(_) | Filter::LvMax(_) | Filter::LvMin(_)) || matches!(f, Filter::Trait(t) if !t.is_empty())), "During Pair with a quality no Pilot is asked for")? } }
        for c in &a.cost {
            need(match c {
                Cost::Resources(n) => *n > 0, Cost::RestThis => a.from.is_none(), Cost::DestroyThis => a.from.is_none(), Cost::DiscardThis => a.from == Some(At::Hand), Cost::Discard(_) => true, Cost::Destroy(n, side, _) => *n > 0 && *side != Side::Enemy, Cost::DestroyUnlike(n, side, _) => *n == 2 && *side != Side::Enemy,
                Cost::Exile(n, _) => *n > 0, Cost::Rest(n, side, _) => *n > 0 && matches!(side, Side::Your | Side::Friendly), Cost::BottomThis => a.from.is_none() && place == Some(At::Battle),
            }, "a cost that cannot be paid from there")?;
        }
        need(a.cost.iter().filter(|c| matches!(c, Cost::Discard(_))).count() < 2, "two cards to be discarded for one effect")?;
        // Each part of a cost takes cards of its own, so no two parts may be able to take the same one.
        let some = |f: &dyn Fn(&Cost) -> bool| a.cost.iter().filter(|c| f(c)).count();
        let (exile, rest) = (some(&|c| matches!(c, Cost::Exile(..))), some(&|c| matches!(c, Cost::Rest(..))));
        need(exile < 2 && rest < 2 && (exile == 0 || some(&|c| matches!(c, Cost::Discard(_) | Cost::DiscardThis)) == 0), "two parts of a cost that may take the same card")?;
        for c in &a.cost {
            let own = Scope { this: if off_field { None } else { place }, ..Scope::on(At::Hand) };
            if let Cost::Exile(_, f) = c { filters(&own, f, At::Trash)? }
            if let Cost::Rest(_, _, f) = c {
                filters(&own, f, At::Battle)?;
                need(f.contains(&Filter::Other) || some(&|c| matches!(c, Cost::RestThis | Cost::DestroyThis | Cost::BottomThis)) == 0, "two parts of a cost that may take the same card")?;
            }
        }
        for c in &a.cost { if let Cost::Destroy(_, _, f) | Cost::DestroyUnlike(_, _, f) = c {
            filters(&Scope::on(place.unwrap_or(At::Battle)), f, At::Battle)?;
            need(f.contains(&Filter::Other) || some(&|c| matches!(c, Cost::RestThis | Cost::DestroyThis | Cost::BottomThis)) == 0, "two parts of a cost that may take the same card")?;
        } }
        for c in &a.cost { if let Cost::Discard(f) = c { filters(&Scope { this: None, ..Scope::on(At::Hand) }, f, At::Hand)? } }
        let mut sc = Scope { this: if off_field { None } else { place }, card: off_field, burst: a.on == When::Burst, hit: false, peeked: false, number: false, drawn: false, chosen: false, killed: false, rested: false, slots: BTreeMap::new(), many: BTreeSet::new() };
        if let (true, Some(c)) = (triggered, &a.cond) { self.cond(c, &sc)? }
        match &a.on {
            When::On(on, subject) => {
                need(on.of_player() == matches!(subject, Subject::You | Subject::Us | Subject::Foe) && (*subject != Subject::Foe || matches!(on, On::TurnStart | On::TurnEnd)) && (*subject != Subject::Us || *on == On::Paid), "an event that never happens to such a subject")?;
                need(!on.of_unit() || *subject != Subject::This || place == Some(At::Battle), "a Base never does that")?;
                if let Subject::Card(_, f) = subject { filters(&sc, f, At::Field)? }
                let gone = matches!(on, On::Destroyed | On::DestroyedByDamage | On::DestroyedByEffect | On::ReturnedToHand);
                if matches!(subject, Subject::Card(_, f) if on.of_unit() || !gone && f.contains(&Filter::Is(Unit))) {
                    // An attack, a block or a pairing is about one Unit, everything else can happen to several at once (10-1-6-3).
                    sc.name("event", At::Battle, on.of_unit() && *on != On::ApReducedByEnemy);
                }
                sc.killed = matches!((on, subject), (On::Destroyed, Subject::This));
                sc.number = *on == On::Paid;
                sc.card = matches!((on, subject), (On::Destroyed | On::DestroyedByDamage | On::DestroyedByEffect | On::ReturnedToHand, Subject::This));
            }
            When::Destroys { by, how, what, with, .. } => {
                need(!matches!(by, Subject::You | Subject::Us | Subject::Foe), "a destroyer is a card")?;
                if let Subject::Card(_, f) = by { filters(&sc, f, At::Field)? }
                need(!what.is_empty(), "nothing that could be destroyed")?;
                need(with.is_empty() || !what.contains(&Prey::Shield), "a Shield has no qualities before it is shown")?;
                filters(&sc, with, At::Field)?;
                // Battle damage hits one side. An effect can destroy cards of several enemies in one event, and then nobody has said whose is meant (OQ-38).
                sc.hit = *how == How::Battle;
                if matches!(by, Subject::Card(_, f) if f.contains(&Filter::Is(Unit))) { sc.slots.insert("event".into(), (At::Battle, Some(Unit), false)); }
            }
            When::Deals { by, to } => {
                need(*by != Subject::You && *to != Subject::You && by != to, "battle damage is dealt by one card to another")?;
                for x in [by, to] { if let Subject::Card(_, f) = x { filters(&sc, f, At::Field)? } }
                let it = if *to == Subject::This { by } else { to };
                if matches!(it, Subject::Card(_, f) if f.contains(&Filter::Is(Unit))) { sc.slots.insert("event".into(), (At::Battle, Some(Unit), false)); }
            }
            When::Plays(f, _) => {
                filters(&sc, f, At::Trash)?;
                sc.slots.insert("event".into(), (At::Trash, Some(Command), false));
            }
            When::Supports(f) => {
                need(place == Some(At::Battle), "a Base never does that")?;
                filters(&sc, f, At::Battle)?;
            }
            When::Instead(would, subject, _) => {
                need((*would == Would::Lose) == (*subject == Subject::You) && *subject != Subject::Foe, "an event that never happens to such a subject")?;
                if let Subject::Card(_, f) = subject { filters(&sc, f, At::Field)? }
                sc.rested = *would == Would::BeRestedByUnit;
            }
            When::PlayBy(f) => {
                need(a.from == Some(At::Hand) && !a.below && matches!(self.kind, Unit | Base), "another way to play belongs to a Unit or Base card and names the hand")?;
                return filters(&sc, f, At::Battle);
            }
            When::PlayAsFor(f, n) => {
                need(a.from == Some(At::Hand) && !a.below && self.kind == Kind::Command && *n >= 0, "a price to be discarded belongs to a Command card and names the hand")?;
                return filters(&Scope { this: None, ..Scope::on(At::Hand) }, f, At::Hand);
            }
            When::Always(what, s) => {
                need(!s.is_empty(), "a constant effect that does nothing")?;
                // What a card can do or has where it is played from: an effect of its own, which names the place.
                let (own, prices) = (*what == What::This && !a.below, s.iter().any(Static::prices));
                let trash = s.contains(&Static::PlayFromTrash);
                need(if trash { a.from == Some(At::Trash) && s.len() == 1 && own } else { prices || a.from != Some(At::Trash) }, "playing a card from the trash is an effect of its own that names the trash")?;
                need(if prices { a.from.is_some() && s.iter().all(Static::prices) && own } else { a.from != Some(At::Hand) }, "the cost of a card in hand is an effect of its own that names the hand")?;
                if prices {
                    need(a.from == Some(At::Hand) || !s.iter().any(|s| matches!(s, Static::PlayAs(_) | Static::CostOn(..) | Static::CostOnIs(..))), "a card is played like this from the hand alone")?;
                    // A card in the hand that asked for the Lv. of cards in the hand would ask for its own.
                    let own = format!("{:?}{s:?}", a.cond);
                    need(!(own.contains(", Hand, [") || own.contains(", Trash, [")) || !["LvMax", "LvMin", "LvUpTo"].iter().any(|w| own.contains(w)), "a price that hangs on the Lv. of cards in hand or trash")?;
                }
                let at = match what {
                    What::This => place.unwrap_or(At::Battle),
                    What::All(sel) => {
                        need(matches!(sel.1, At::Battle | At::Base), "a constant effect reaches Units or Bases")?;
                        filters(&sc, &sel.2, sel.1)?;
                        need(!circular(&sel.2), "a constant effect may not depend on AP, HP or keywords")?;
                        sel.1
                    }
                    _ => return no("a constant effect has no chosen card"),
                };
                s.iter().try_for_each(|s| self.gives(s, at, &sc))?;
                need(*what == What::This || !s.iter().any(relative), "a quality measured by the card that gives this, for another card that does not know it")?;
                need(!s.iter().any(|s| matches!(s, Static::Reduce(_, Damage::Next))), "the next damage only is for an effect that ends")?;
                // Numbers obey the same order as conditions.
                need(s.iter().all(|s| match s { Static::ApBy(_, n) | Static::KwBy(_, n) => !changes(n) || *what == What::This && value(n).is_some_and(|r| r < s.rank()), _ => true }), "a constant effect may not depend on AP, HP or keywords")?;
                // Who has a trait is asked everywhere, so an effect that gives one may itself ask for none.
                need(!s.iter().any(|s| matches!(s, Static::Trait(_))) || s.len() == 1 && a.cond.is_none() && !format!("{what:?}").contains("Trait("), "a trait is given by an effect of its own that asks for no trait and has no condition")?;
                if let Some(c) = &a.cond {
                    self.cond(c, &sc)?;
                    // Except on those of its own Unit that are worked out before what it gives.
                    let own = if *what == What::This { reads(c) } else { None };
                    need(!unstable(c) || own.is_some_and(|r| s.iter().all(|s| s.rank() > r && (!beside(c) || !matches!(s, Static::Kw(Keyword::Repair, _))))), "a constant effect may not depend on AP, HP or keywords")?;
                }
                return Ok(());
            }
            _ => {}
        }
        need(matches!(a.text.first(), Some(Part::Do(_))), "an effect begins with Do")?;
        need(!matches!(a.text[0].ops(), [Op::If(..), _, ..]), "the If at the head of an effect is the condition of all of it: put the rest into it or after Then; for one thing or the other say IfElse")?;
        for p in &a.text { self.ops(p.ops(), &mut sc)? }
        // What a player could not do inside `Each` or `Owners` stays there, so nothing can hang on it.
        need(!a.text.windows(2).any(|w| matches!(w[1], Part::IfYouDo(_) | Part::IfNot(_)) && by_all(w[0].ops())), "an \"if you do\" after something that several players do")?;
        Ok(())
    }
    /// `sc`: what the effect that gives it may refer to.
    fn gives(&self, s: &Static, at: At, sc: &Scope) -> Res {
        match s {
            Static::Lv(0) | Static::CostOn(_, 0) | Static::LvBy(0, _) | Static::CostBy(0, _) => no("a change by 0"),
            Static::LvBy(_, n) | Static::CostBy(_, n) => self.num(n, sc),
            Static::PlayAs(n) => need(*n >= 0, "a cost below 0"),
            Static::CostOn(f, n) | Static::CostOnIs(f, n) => { need(self.kind == Kind::Pilot || self.pilot.is_some(), "only a Pilot is paired")?; need(matches!(s, Static::CostOn(..)) || *n >= 0, "a cost below 0")?; filters(&Scope { this: None, ..Scope::on(At::Battle) }, f, At::Battle) }
            Static::MoreDamage(f, n) => { need(at == At::Battle && *n > 0, "more damage for something that is not a Unit, or a change by less than 1")?; filters(&Scope { this: None, ..Scope::on(At::Hand) }, f, At::Hand) }
            Static::Reduce(n, d) => { need(*n > 0, "a reduction by less than 1")?; if let Damage::EnemyBattle(f) = d { filters(&Scope::on(at), f, At::Battle)? } Ok(()) }
            Static::NoEffectDamageFrom(f) => filters(&Scope::on(at), f, At::Battle),
            Static::NoEnemyEffectDamageUpTo(n) => need(*n > 0, "a reduction by less than 1"),
            Static::ApBy(k, n) => { need(*k != 0, "a change by 0")?; self.num(n, sc) }
            Static::KwBy(k, n) => { need(at == At::Battle, "a keyword on something that is not a Unit")?; keyword(*k, 2)?; self.num(n, sc) }
            Static::CantBlock | Static::MayAttackUnitsWhenDeployed | Static::CantBeReadiedByEnemies => need(at == At::Battle, "an attack by something that is not a Unit"),
            Static::CantBeAttackedBy(f) => { need(at == At::Battle, "an attack on something that is not a Unit")?; filters(&Scope::on(at), f, At::Battle) }
            Static::CantAttackHit => { need(at == At::Battle, "an attack by something that is not a Unit")?; need(sc.hit, "no event names whose card was hit") }
            Static::CantAttackSide(_) => no("a word of the engine's own: say CantAttackHit"),
            Static::Ap(0) | Static::Hp(0) | Static::Cost(0) => no("a change by 0"),
            Static::ReduceDamage(n) => need(*n > 0, "a reduction by less than 1"),
            Static::Kw(k, n) => { need(at == At::Battle, "a keyword on something that is not a Unit")?; keyword(*k, *n) }
            Static::Has(a) => self.ability(a, Some(at)),
            Static::NoBattleDamageFrom(f) => filters(&Scope::on(at), f, At::Battle),
            Static::StaysRested => need(at == At::Battle, "a start phase rested is for Units"),
            Static::NoEnemyEffectDamage | Static::NoEnemyCommandDamage => Ok(()),
            Static::CantAttack => need(at == At::Battle, "an attack by something that is not a Unit"),
            Static::MustBeAttackedBy(f) => { need(at == At::Battle, "a Base is not chosen as the target of an attack")?; filters(&Scope::on(at), f, At::Battle) }
            Static::GuardShields(f) | Static::ArriveRested(f) | Static::EnemiesArriveRested(f) => filters(&Scope::on(at), f, At::Battle),
            Static::CantReady | Static::CantBePaired => need(at == At::Battle, "only a Unit is set active or paired"),
            Static::Trait(t) => need(at == At::Battle && !t.is_empty(), "a trait without a name, or for something that is not a Unit"),
            Static::MayAttackActive(f) => {
                need(at == At::Battle, "an attack by something that is not a Unit")?;
                need(!f.iter().any(|f| matches!(f, Filter::Rested | Filter::Active)), "a permission for active Units that asks for rested or active ones")?;
                filters(&Scope::on(at), f, At::Battle)
            }
            _ => Ok(()),
        }
    }

    fn ops(&self, list: &[Op], sc: &mut Scope) -> Res {
        need(!list.is_empty(), "an empty list of instructions")?;
        list.iter().try_for_each(|o| self.op(o, sc))
    }
    fn op(&self, o: &Op, sc: &mut Scope) -> Res {
        use At::*;
        const UNITS: &[At] = &[Battle];
        const BODIES: &[At] = &[Battle, Base];
        const TABLE: &[At] = &[Battle, Base, Resources, Field];
        let places = |w: &What, ok: &[At], sc: &Scope| -> Res {
            match self.place(w, sc)? { Some(at) => need(ok.contains(&at), "an instruction for cards in a place where it cannot work"), None => need(ok.contains(&Hand) || ok.contains(&Trash), "an instruction that needs a card on the field") }
        };
        match o {
            Op::Discard(n) => { self.num(n, sc)?; sc.name("discarded", Trash, *n == Num::N(1)); Ok(()) }
            Op::Draw(n) => { self.num(n, sc)?; sc.drawn = true; Ok(()) }
            Op::ShieldsToHand(n) | Op::PlaceExResources(n) | Op::PlaceExRested(n) | Op::PlaceResources(n) | Op::PlaceRested(n) => self.num(n, sc),
            Op::DiscardOf(n, f) => { need(!f.is_empty(), "a discard of any card is written Discard")?; filters(&sc.bare(), f, Hand)?; self.num(n, sc) }
            Op::DiscardRandom(w, n) | Op::Mill(w, n) | Op::DamagePlayer(w, n) | Op::DestroyShields(w, n) => {
                who(*w, sc)?;
                if matches!(o, Op::Mill(..)) { sc.name("milled", Trash, *w == Who::You && *n == Num::N(1)); }
                self.num(n, sc)
            }
            Op::Shuffle => Ok(()),
            Op::Peek(w) => { who(*w, sc)?; need(*w != Who::You, "looking at one's own hand")?; sc.peeked = true; Ok(()) }
            Op::Choose(slot, sel, least, most) => {
                need(free(slot) && *most > 0 && least <= most, "a choice of no card, of more at least than at most, or under a name of the engine's own")?;
                if sel.1 == Hand {
                    need(matches!(sel.0, Side::Your | Side::Friendly | Side::Enemy), "a choice from everybody's hand")?;
                    need(sel.0 != Side::Enemy || sel.2.is_empty() || sc.peeked, "a hand nobody has looked at offers cards by quality")?;
                }
                if sel.1 == Battled { need(sc.this == Some(Battle) && *sel == Sel(Side::Enemy, Battled, vec![]) && *most == 1, "what this Unit battles is one enemy card")? }
                filters(sc, &sel.2, sel.1)?;
                add(sc, slot, sel, *most == 1)
            }
            Op::EachChoose(slot, w, sel, n) => {
                who(*w, sc)?;
                need(free(slot) && *n > 0 && sel.1 != Battled && !sel.2.contains(&Filter::Other), "a choice each player cannot make")?;
                need(sel.1 != Hand || sel.0 == Side::Your, "a choice from somebody else's hand")?;
                filters(sc, &sel.2, sel.1)?;
                add(sc, slot, sel, *n == 1 && matches!(w, Who::You | Who::Chosen))
            }
            Op::ChooseEach(slot, w, sel, n) => {
                who(*w, sc)?;
                need(free(slot) && *n > 0 && *w != Who::You && sel.1 != Battled, "a choice from each player that is none")?;
                need(sel.1 != Hand, "a choice from somebody else's hand")?;
                filters(sc, &sel.2, sel.1)?;
                add(sc, slot, sel, *n == 1 && matches!(w, Who::You | Who::Chosen))
            }
            Op::ChoosePlayer(w, l) => { who(*w, sc)?; need(*w != Who::You && *w != Who::Chosen, "a choice of the only player there is")?; l.iter().try_for_each(|c| self.cond(c, sc))?; sc.chosen = true; Ok(()) }
            Op::ChooseNumber(n) => { need(*n > 0, "no number to choose")?; sc.number = true; Ok(()) }
            Op::Damage(w, n) => { places(w, &[Battle, Base, Battled], sc)?; self.num(n, sc) }
            Op::Recover(w, n) => {
                let both = match w { What::It(s) => sc.slots.get(s).is_some_and(|x| x.2), What::All(sel) => bodies(sel), _ => false };
                places(w, if both { &[Field] } else { BODIES }, sc)?;
                self.num(n, sc)
            }
            Op::Rest(w) => { places(w, TABLE, sc)?; let at = self.place(w, sc)?.unwrap_or(Battle); let one = sc.one(w); sc.name("rested", at, one); Ok(()) }
            Op::Ready(w) => places(w, TABLE, sc),
            // A Pilot alone only if it was chosen as the Pilot of some Unit (GD03-110).
            Op::Destroy(w) => places(w, if matches!(w, What::It(s) if sc.slots.get(s).is_some_and(|x| matches!(x, (Pilots, Some(Kind::Pilot), _)))) { &[Pilots] } else { TABLE }, sc),
            Op::Exile(w) | Op::ToHand(w) => places(w, &[Battle, Base, Pilots, Trash, Hand], sc),
            Op::ToDeckBottom(w) | Op::ShuffleIn(w) => places(w, &[Battle, Base, Pilots, Trash, Hand], sc),
            Op::Give(w, s, until) => {
                need((*until == Until::NextStart) == s.contains(&Static::StaysRested) && (s.len() == 1 || *until != Until::NextStart), "StaysRested and NextStart belong together and to nothing else")?;
                places(w, BODIES, sc)?;
                need(!s.is_empty(), "a gift of nothing")?;
                let at = self.place(w, sc)?.unwrap();
                need(!s.iter().any(|s| relative(s) && (*w != What::This || format!("{s:?}").contains("It("))), "a quality measured by the card that gives this, for another card that does not know it")?;
                s.iter().try_for_each(|s| { need(*s != Static::PlayFromTrash && !s.prices(), "a Unit on the field cannot be played")?; need(!matches!(s, Static::Trait(_) | Static::ArriveRested(_) | Static::EnemiesArriveRested(_)), "only a constant effect does that")?; self.gives(s, at, sc) })
            }
            Op::Deploy(w) | Op::DeployRested(w) => {
                places(w, &[Trash, Hand], sc)?;
                let kind = match w { What::It(s) => sc.slots[s].1, What::Card => Some(self.kind), _ => None };
                need(matches!(kind, Some(Kind::Unit | Kind::Base)), "deploying something that need not be a Unit or a Base")
            }
            Op::DeployPaying(w) => {
                let unit = matches!(w, What::It(s) if sc.slots.get(s).is_some_and(|x| matches!(x, (Trash, Some(Kind::Unit), _))));
                need(unit && sc.one(w), "paying to deploy takes one chosen Unit card from the trash")
            }
            Op::DeployTokens(t, n, _) => { need(!t.is_empty(), "a token without a number")?; self.num(n, sc) }
            Op::LookTake(n, f, most) => self.op(&Op::Look(*n, Take::Hand(f.clone(), *most), Back::AnyOrder), sc),
            Op::Look(n, Take::Nothing, back) => need(matches!((n, back), (1, Back::TopOrBottom | Back::TopOrTrash) | (2.., Back::OneOnTop | Back::TopOrTrash | Back::HandOrTrash) | (3.., Back::OneOnTopAnyOrder)), "a look after which nothing is decided, or about the wrong number of cards"),
            Op::Look(n, Take::Just(f, m), back) => { need(*n > 0 && matches!(back, Back::AnyOrder | Back::Random), "a choice between top and bottom after a card was taken")?; self.num(m, sc)?; filters(&sc.bare(), f, Hand) }
            Op::Look(n, Take::Pair(f), back) => { need(*n > 0 && matches!(back, Back::AnyOrder | Back::Random), "a choice between top and bottom after a card was taken")?; need(sc.this == Some(Battle) && f.contains(&Filter::Is(Kind::Pilot)), "pairing takes one chosen Pilot card from hand or trash, and one Unit")?; filters(&sc.bare(), f, Hand) }
            Op::Look(n, take @ (Take::Hand(f, most) | Take::Deploy(f, most) | Take::Top(f, most)), back) => {
                need(*n > 0 && *most > 0 && most <= n, "looking at no card, or taking more than one looks at")?;
                need(matches!(back, Back::AnyOrder | Back::Random) || (*n == 1 && *back == Back::TopOrBottom || *back == Back::Trash) && matches!(take, Take::Hand(..)), "a choice between top and bottom after a card was taken")?;
                let sc = &sc.bare();
                need(matches!(take, Take::Hand(..) | Take::Top(..)) || f.iter().filter(|f| matches!(f, Filter::Is(Kind::Unit | Kind::Base))).count() == 1, "deploying something that need not be a Unit or a Base")?;
                filters(sc, f, Hand)
            }
            Op::Pair(c, u) => {
                let pilot = *c == What::Card && sc.card && self.pilot.is_some() || matches!(c, What::It(s) if sc.slots.get(s).is_some_and(|x| matches!(x, (Trash | Hand, Some(Kind::Pilot), _) | (Trash, Some(Kind::Command), _))));
                need(pilot && sc.one(c) && matches!(u, What::This | What::It(_)) && sc.one(u), "pairing takes one chosen Pilot card from hand or trash, and one Unit")?;
                places(u, UNITS, sc)
            }
            Op::PassDamage(_, _, Until::NextStart) | Op::GuardArea(_, Until::NextStart) => no("StaysRested and NextStart belong together and to nothing else"),
            Op::Battle(a, b) | Op::PassDamage(a, b, _) => { places(a, UNITS, sc)?; places(b, if let Op::Battle(..) = o { UNITS } else { &[Battle, Base, Field] }, sc)?; need([a, b].iter().all(|w| matches!(w, What::This | What::It(_)) && sc.one(w)) && a != b, "a battle or a passing of damage is between two Units") }
            Op::DamageArea(w, n) | Op::DestroyArea(w, n) => { who(*w, sc)?; need(*w != Who::You, "a shield area of one's own")?; need(matches!(o, Op::DamageArea(..)) || self.kind == Kind::Command, "Base and Shields fall one after the other here, which only a Command cannot notice")?; self.num(n, sc) }
            Op::ReduceArea(n, until) => { need(*n > 0, "a reduction by less than 1")?; need(*until != Until::NextStart, "StaysRested and NextStart belong together and to nothing else") }
            Op::ChooseFrom(slot, from, f, n) => {
                need(free(slot) && *n > 0, "a choice of no card, of more at least than at most, or under a name of the engine's own")?;
                let Some(&(at, ..)) = sc.slots.get(from) else { return no(format!("nothing is chosen as \"{from}\"")) };
                filters(sc, f, at)?;
                add(sc, slot, &Sel(Side::Your, at, f.clone()), *n == 1)
            }
            Op::ChooseUpTo(slot, sel, n) | Op::ChooseJust(slot, sel, n) => {
                need(free(slot) && !matches!(sel.1, Hand | Battled), "a choice up to a number is made among cards everybody sees")?;
                self.num(n, sc)?;
                filters(sc, &sel.2, sel.1)?;
                add(sc, slot, sel, *n == Num::N(1))
            }
            Op::DeployCopy(w, _) => { need(matches!(w, What::It(_)) && sc.one(w), "a copy of a token that was not chosen, or of several")?; places(w, UNITS, sc) }
            Op::DeployAsUnit(ap, hp) => need(sc.burst && self.kind == Kind::Pilot && *ap >= 0 && *hp > 0, "only the Burst of a Pilot card makes it a Unit, with an HP of 1 or more"),
            Op::Pay(n) => need(*n > 0, "a number below 1"),
            Op::ToDeckTop(w) => places(w, &[Battle, Base, Pilots, Trash, Hand], sc),
            Op::ActivateMain(What::Card) => need(sc.burst && self.command().is_some(), "activating a Main effect the card does not have"),
            Op::ActivateMain(w) | Op::ActivateAction(w) => { need(matches!(w, What::It(_) | What::This) && sc.one(w), "the Main effect of a card that was not chosen, or of several")?; places(w, if matches!(w, What::It(s) if s == "discarded") { &[Trash] } else { UNITS }, sc) }
            Op::Retarget(w) => { need(matches!(w, What::This | What::It(_)) && sc.one(w), "an attack goes to one Unit")?; places(w, UNITS, sc) }
            Op::DeployTokenList(l, _) => need(l.len() > 1 && l.iter().all(|t| !t.is_empty()), "a list of one token, or a token without a number"),
            Op::DeployExBase => Ok(()),
            Op::Reveal(w) => need(matches!(w, What::It(s) if sc.slots.get(s).is_some_and(|x| x.0 == Hand)), "only a chosen card from the hand is shown"),
            Op::CopyKeywords(from, to) => { need(matches!(from, What::It(_)) && matches!(to, What::This | What::It(_)) && from != to && sc.one(from) && sc.one(to), "keywords go from one chosen card to one Unit")?; places(from, &[Battle, Trash], sc)?; places(to, UNITS, sc) }
            Op::ForTurn(a) => {
                need(matches!(a.on, When::On(..) | When::Destroys { .. } | When::Deals { .. } | When::Plays(..)) && !a.once && a.needs.is_empty() && a.cond.is_none() && a.development == 0, "only a plain effect that waits for an event is set up for the turn")?;
                need(!format!("{a:?}").contains("This"), "an effect set up for the turn has no card on the field to speak of")?;
                self.ability(a, Some(Trash))
            }
            Op::GuardArea(f, _) => {
                filters(sc, f, Battle)?;
                use Filter::*;
                need(f.iter().all(|f| matches!(f, Colour(_) | Trait(_) | Name(_) | NameHas(_) | Terrain(_) | LvMax(_) | LvMin(_) | CostMax(_) | Token | ApMax(_))), "a guard against Units of a quality that is not printed on them: they may be gone when their damage comes")
            }
            Op::Modes(m) => { need(m.len() > 1, "a choice of one")?; self.branches(m, sc) }
            Op::IfElse(c, a, b) => { self.cond(c, sc)?; self.branches(&[a.clone(), b.clone()], sc) }
            Op::May(l) => self.ops(l, sc),
            Op::Times(n, l) => { self.num(n, sc)?; self.ops(l, sc) }
            Op::If(c, l) => { self.cond(c, sc)?; self.ops(l, sc) }
            // Carried out by another player, who knows nothing of what was chosen here.
            Op::Owners(..) | Op::AnyMay(..) | Op::Each(..) => {
                let (Op::Owners(_, l) | Op::AnyMay(_, l) | Op::Each(_, l)) = o else { unreachable!() };
                match o { Op::Owners(w, _) => { need(matches!(w, What::It(_)), "owners of cards that were not chosen")?; places(w, &[Battle, Base], sc)? } Op::AnyMay(w, _) | Op::Each(w, _) => who(*w, sc)?, _ => {} }
                need(!any(l, &|o| matches!(o, Op::Owners(..) | Op::Each(..))), "several players inside what several players carry out: which events are one is not said")?;
                need(!any(l, &|o| matches!(o, Op::ForTurn(_))), "an effect for the turn that others set up: whether \"you\" is the player whose effect it is or the one who carries it out is not said")?;
                need(matches!(o, Op::AnyMay(..)) || falls_last(l), "something after a destruction that several players carry out: the cards fall together when all of them are through (OQ-40)")?;
                self.ops(l, &mut sc.bare())
            }
        }
    }
    /// Lists of which one is carried out. What comes after may use a name that any of them gives, so they must mean the same by it.
    fn branches(&self, lists: &[Vec<Op>], sc: &mut Scope) -> Res {
        let start = sc.clone();
        for l in lists {
            let mut own = start.clone();
            self.ops(l, &mut own)?;
            sc.many.append(&mut own.many);
            for (name, place) in own.slots { if let Some(old) = sc.slots.insert(name, place) { need(old == place, "one name for choices from different places")? } }
        }
        Ok(())
    }
    /// The place of the cards meant; `None` for a card off the field.
    fn place(&self, w: &What, sc: &Scope) -> Result<Option<At>, String> {
        match w {
            What::This => sc.this.map(Some).ok_or_else(|| "\"this\" card is not on the field".into()),
            What::ThisPilot => { need(sc.this == Some(At::Battle), "only a Unit has a Pilot")?; Ok(Some(At::Pilots)) }
            What::Card => if sc.card { Ok(None) } else { Err("the card itself is on the field: say This".into()) },
            What::Both(a, b) => { let (a, b) = (self.place(a, sc)?, self.place(b, sc)?); need(a == b, "two things from different places")?; Ok(a) }
            What::It(s) => sc.slots.get(s).map(|x| Some(x.0)).ok_or_else(|| format!("nothing is chosen as \"{s}\"")),
            What::All(sel) => {
                need(!matches!(sel.1, At::Battled | At::Pilots) && !(sel.1 == At::Hand && sel.0 != Side::Your), "all cards of a place that is not open to the effect")?;
                filters(sc, &sel.2, sel.1)?;
                Ok(Some(sel.1))
            }
        }
    }
    fn num(&self, n: &Num, sc: &Scope) -> Res {
        hidden(n)?;
        match n {
            Num::N(n) => need(*n > 0, "a number below 1"),
            Num::Chosen => need(sc.number, "no number has been chosen"),
            Num::Drawn => need(sc.drawn, "nothing has been drawn before"),
            Num::Div(a, n) => { need(*n > 1, "a division by less than 2")?; self.num(a, sc) }
            // The card in the trash is a new one and may have moved on: what the Unit was is asked of its last state on the field (13-2-8-2-1).
            Num::Count(What::Card, _) | Num::Names(What::Card, _) if sc.this.is_some() => no("a quality of the card that has left the field, which may lie somewhere else by now: say This"),
            Num::Count(w, f) | Num::Names(w, f) => { let at = self.place(w, sc)?; filters(sc, f, at.unwrap_or(At::Hand)) }
            Num::Sub(a, b) => { self.num(a, sc)?; self.num(b, sc) }
            Num::Plus(a, b) => { self.num(a, sc)?; self.num(b, sc) }
            Num::Lv(w) | Num::Ap(w) | Num::Damage(w) => {
                need(matches!(w, What::This | What::It(_)) && sc.one(w), "a value of more than one card")?;
                let at = self.place(w, sc)?.unwrap();
                need(if matches!(n, Num::Lv(_)) { at != At::Hand && at != At::Battled } else { at == At::Battle || at == At::Base }, "a value of a card in a place where it has none, or is not shown")
            }
            Num::ThisAp => need(sc.this == Some(At::Battle), "the AP of something that is not a Unit"),
            Num::Shields(w) => who(*w, sc),
            Num::Players(w) => { need(*w != Who::You, "a count that is always 1")?; who(*w, sc) }
        }
    }
    fn cond(&self, c: &Cond, sc: &Scope) -> Res {
        match c {
            Cond::AtLeast(n, k) => { need(*k > 0, "a condition that always holds")?; self.num(n, sc) }
            Cond::AtMost(n, k) => { need(*k >= 0, "a condition that never holds")?; self.num(n, sc) }
            Cond::YourLvMin(n) => need(*n > 0, "a condition that always holds"),
            Cond::Fights(f) => { need(sc.this == Some(At::Battle), "only a Unit battles")?; filters(sc, f, At::Battle) }
            Cond::ThisHadPilot => need(sc.this == Some(At::Battle), "only a Unit has a Pilot"),
            Cond::Someone(w, c) => { need(*w != Who::You, "a condition on somebody that is only about you")?; who(*w, sc)?; self.cond(c, sc) }
            Cond::RestedBy(_, f) => { need(sc.rested, "a Unit that rests, and nothing is rested")?; filters(&sc.bare(), f, At::Battle) }
            Cond::KilledBy(_, _, f) => { need(sc.killed, "a cause of destruction without a [Destroyed]")?; filters(&sc.bare(), f, At::Trash) }
            Cond::Not(c) => { need(!matches!(**c, Cond::Not(_)), "a condition turned round twice")?; self.cond(c, sc) }
            Cond::ThisTurn(d) => {
                // The card is judged as it was then, so only by what is printed on it.
                fn then(f: &Filter, pilot: bool) -> bool {
                    use Filter::*;
                    match f { Is(_) | Colour(_) | Trait(_) | Name(_) | NameHas(_) | LvMax(_) | LvMin(_) | Token | Other => true, Paired => pilot, Not(f) => then(f, pilot), OneOf(l) | AllOf(l) => l.iter().all(|f| then(f, pilot)), _ => false }
                }
                let (l, pilot): (&[Filter], bool) = match d { Deed::Beat(l) => (l, true), Deed::Command(l) | Deed::Lost(l) | Deed::Paid(_, l) | Deed::Deployed(l) => (l, false), _ => (&[], false) };
                need(!matches!(d, Deed::Paid(..=0, _)), "a condition that always holds")?;
                need(l.iter().all(|f| then(f, pilot)), "a quality of a card that may have changed since")?;
                filters(&Scope { this: Some(At::Battle), ..Scope::on(At::Battle) }, l, At::Battle)
            }
            Cond::YourTurn | Cond::EnemyTurn => Ok(()),
            Cond::PaidEx => need(self.kind == Kind::Command && sc.this.is_none(), "only a Command is asked how it was paid for"),
            Cond::FromTrash | Cond::PairedThisTurn => need(sc.this == Some(At::Battle), "only a Unit is asked that"),
            Cond::Destroyed(s) => need(sc.slots.contains_key(s), "nothing is chosen under that name"),
            Cond::HandAtLeast(w, n) => { need(*w != Who::Each && *n > 0, "a hand of nobody in particular, or a condition that always holds")?; who(*w, sc) }
            Cond::All(l) => { need(l.len() > 1 && !l.iter().any(|c| matches!(c, Cond::All(_))), "a list of conditions with one or none, or a list within a list")?; l.iter().try_for_each(|c| self.cond(c, sc)) }
        }
    }
}

/// What the event of a triggered effect can ask for besides itself: whose turn it is, and how many cards that fit are in play.
fn of_event(c: &Cond) -> bool {
    match c {
        Cond::YourTurn | Cond::EnemyTurn => true,
        Cond::AtLeast(Num::Count(What::All(Sel(_, at, _)), _), _) | Cond::AtMost(Num::Count(What::All(Sel(_, at, _)), _), _) => matches!(at, At::Battle | At::Base | At::Field),
        Cond::All(l) => l.iter().all(of_event),
        _ => false,
    }
}

/// Units and Bases together, and nothing else of the field: `(.., Field, [OneOf([Is(Unit), Is(Base)]), ..])`.
fn bodies(sel: &Sel) -> bool { sel.1 == At::Field && sel.2.iter().any(|f| matches!(f, Filter::OneOf(l) if l.iter().all(|f| matches!(f, Filter::Is(Kind::Unit | Kind::Base))))) }
/// A choice under a name. `one`: it is of one card at most; two choices under one name are of two cards.
fn add(sc: &mut Scope, slot: &str, sel: &Sel, one: bool) -> Res {
    let kind = sel.2.iter().find_map(|f| match f { Filter::Is(k) => Some(*k), Filter::PilotOn(_) => Some(Kind::Pilot), _ => None });
    let place = (sel.1, kind, bodies(sel));
    if !one || sc.slots.contains_key(slot) { sc.many.insert(slot.into()); }
    if let Some(old) = sc.slots.insert(slot.into(), place) { need(old == place, "one name for choices from different places")? }
    Ok(())
}
fn who(w: Who, sc: &Scope) -> Res { need(w != Who::Hit || sc.hit, "no event names whose card was hit")?; need(w != Who::Chosen || sc.chosen, "no player has been chosen")?; need(!matches!(w, Who::Killer | Who::YouAndKiller) || sc.killed, "a cause of destruction without a [Destroyed]") }
/// Whether several players carry out something in this list.
fn any(l: &[Op], f: &dyn Fn(&Op) -> bool) -> bool { l.iter().any(|o| f(o) || o.inner().into_iter().any(|l| any(l, f))) }
/// Whether nothing comes after an instruction that destroys, in a row or around it.
fn falls_last(l: &[Op]) -> bool {
    let falls = |o: &Op| matches!(o, Op::Destroy(_) | Op::DestroyArea(..));
    l.iter().enumerate().all(|(i, o)| (i + 1 == l.len() || !any(std::slice::from_ref(o), &falls)) && (!matches!(o, Op::Times(..)) || !any(std::slice::from_ref(o), &falls)) && o.inner().into_iter().all(falls_last))
}
fn by_all(l: &[Op]) -> bool {
    l.iter().any(|o| match o { Op::Each(..) | Op::Owners(..) => true, Op::May(l) | Op::If(_, l) | Op::Times(_, l) => by_all(l), Op::IfElse(_, a, b) => by_all(a) || by_all(b), Op::Modes(m) => m.iter().any(|l| by_all(l)), _ => false })
}
/// Whether a constant effect is read on the card that has it with qualities that only the card that gives it can measure. The others are settled when they are given (`State::fixed`).
fn relative(s: &Static) -> bool {
    fn asks(l: &[Filter]) -> bool {
        l.iter().any(|f| match f { Filter::LvUpTo(_) | Filter::ApUpTo(_) | Filter::LvMaxThis | Filter::Other | Filter::BattlingThis => true, Filter::OneOf(l) | Filter::AllOf(l) => asks(l), Filter::Not(f) => asks(std::slice::from_ref(f)), _ => false })
    }
    matches!(s, Static::CantBeAttackedBy(l) | Static::MayAttackActive(l) | Static::MustBeAttackedBy(l) | Static::GuardShields(l) | Static::ArriveRested(l) | Static::EnemiesArriveRested(l) | Static::MoreDamage(l, _) if asks(l))
}
/// Names an effect may give; the others are the engine's own.
fn free(slot: &str) -> bool { !["milled", "event", "discarded", "rested", "cause", "taken"].contains(&slot) }
fn keyword(k: Keyword, n: i32) -> Res {
    let counted = matches!(k, Keyword::Repair | Keyword::Breach | Keyword::Support);
    need(if counted { n > 0 } else { n == 0 || n == 1 }, "a keyword with a number that means nothing")
}
fn circular(f: &[Filter]) -> bool { f.iter().any(|x| match x { Filter::HpMax(_) | Filter::HpMin(_) | Filter::ApMax(_) | Filter::ApMin(_) | Filter::ApUpTo(_) | Filter::Has(_) | Filter::LowestHp(_) | Filter::HasOn(_) | Filter::AnyKeyword => true, Filter::LvUpTo(n) => changes(n), Filter::OneOf(l) | Filter::HighestLv(l) | Filter::LowestLvOfAll(l) | Filter::PilotOn(l) | Filter::LowestLv(l) | Filter::AllOf(l) | Filter::BattlingA(_, l) => circular(l), Filter::Not(f) => circular(std::slice::from_ref(f)), _ => false }) }
/// What everybody can see must not hang on what lies in a hand, only on how many cards do: no number, no condition and no border of a filter reads more of it.
fn hidden(n: &Num) -> Res {
    fn shows(n: &Num) -> bool {
        match n { Num::Count(What::All(s), f) => s.1 == At::Hand && !(s.2.is_empty() && f.is_empty()), Num::Names(What::All(s), _) => s.1 == At::Hand, Num::Sub(a, b) | Num::Plus(a, b) => shows(a) || shows(b), Num::Div(a, _) => shows(a), _ => false }
    }
    need(!shows(n), "a value that shows something of a hand")
}
/// Whether a number can change through constant effects.
fn changes(n: &Num) -> bool {
    match n { Num::ThisAp | Num::Ap(_) => true, Num::Plus(a, b) => changes(a) || changes(b), Num::Div(a, _) => changes(a), Num::Count(w, f) | Num::Names(w, f) => circular(f) || matches!(w, What::All(s) if circular(&s.2)), Num::Sub(a, b) => changes(a) || changes(b), _ => false }
}
/// The highest rank (`Static::rank`) of the values a condition reads that can change through constant effects. Of another card it may read keywords
/// and effects alone. `None` if it reads something else of another card.
fn reads(c: &Cond) -> Option<u8> {
    match c {
        Cond::AtLeast(n, _) | Cond::AtMost(n, _) => value(n),
        Cond::Fights(f) if f.iter().all(words) => Some(most(f)),
        Cond::Not(c) => reads(c),
        Cond::All(l) => l.iter().map(reads).try_fold(0, |r, x| x.map(|x| r.max(x))),
        c => (!unstable(c)).then_some(0),
    }
}
/// Whether a condition asks for keywords or effects of other cards. No card has <Repair> by that, so it stays refused.
fn beside(c: &Cond) -> bool {
    match c { Cond::AtLeast(Num::Count(What::All(s), f), _) | Cond::AtMost(Num::Count(What::All(s), f), _) => circular(&s.2) || circular(f), Cond::Fights(f) => circular(f), Cond::All(l) => l.iter().any(beside), Cond::Not(c) => beside(c), _ => false }
}
/// How early or late a quality of a card is worked out; `most` for a list of them.
fn step(f: &Filter) -> u8 {
    match f { Filter::HasOn(_) => 0, Filter::Has(k) => k.rank(), Filter::HpMax(_) | Filter::HpMin(_) => HP, Filter::ApMax(_) | Filter::ApMin(_) | Filter::ApUpTo(_) => AP, Filter::LvUpTo(n) if changes(n) => AP, Filter::LowestHp(_) | Filter::AnyKeyword => ALL_VALUES, Filter::HighestLv(l) | Filter::LowestLvOfAll(l) | Filter::PilotOn(l) | Filter::OneOf(l) | Filter::AllOf(l) | Filter::LowestLv(l) | Filter::BattlingA(_, l) => most(l), Filter::Not(f) => step(f), _ => 0 }
}
fn most(l: &[Filter]) -> u8 { l.iter().map(step).max().unwrap_or(0) }
/// Whether it reads nothing but keywords and effects of the other card.
fn words(f: &Filter) -> bool {
    match f { Filter::Has(_) | Filter::HasOn(_) => true, Filter::OneOf(l) | Filter::AllOf(l) => l.iter().all(words), Filter::Not(f) => words(f), f => !circular(std::slice::from_ref(f)) }
}
/// The same as `reads` for a number.
fn value(n: &Num) -> Option<u8> {
    match n {
        Num::ThisAp | Num::Ap(What::This) => Some(AP),
        Num::Div(a, _) => value(a),
        Num::Count(What::This, f) => Some(most(f)),
        Num::Count(What::All(s), f) if s.2.iter().chain(f).all(words) => Some(most(&s.2).max(most(f))),
        Num::Sub(a, b) | Num::Plus(a, b) => Some(value(a)?.max(value(b)?)),
        n => (!changes(n)).then_some(0),
    }
}
/// Whether a condition can change through constant effects.
fn unstable(c: &Cond) -> bool {
    match c { Cond::AtLeast(n, _) | Cond::AtMost(n, _) => changes(n), Cond::Fights(f) => circular(f), Cond::All(l) => l.iter().any(unstable), Cond::Someone(_, c) | Cond::Not(c) => unstable(c), Cond::ThisTurn(_) | Cond::KilledBy(..) | Cond::RestedBy(..) | Cond::PaidEx | Cond::FromTrash | Cond::PairedThisTurn | Cond::Destroyed(_) => false, Cond::YourLvMin(_) | Cond::ThisHadPilot | Cond::YourTurn | Cond::EnemyTurn | Cond::HandAtLeast(..) => false }
}
/// A number as the border of a filter: of a card or player the effect knows, not a plain one.
fn border(n: &Num, sc: &Scope) -> bool {
    match n {
        Num::Lv(w) | Num::Ap(w) | Num::Damage(w) if !sc.one(w) => false,
        Num::Lv(w) | Num::Ap(w) | Num::Damage(w) | Num::Count(w, _) | Num::Names(w, _) => match w { What::This => sc.this.is_some(), What::It(s) => sc.slots.contains_key(s), What::All(s) => filters(&sc.bare(), &s.2, s.1).is_ok(), _ => false },
        Num::Div(a, _) => border(a, sc),
        Num::Sub(a, b) | Num::Plus(a, b) => [a, b].into_iter().all(|n| matches!(**n, Num::N(_)) || border(n, sc)),
        Num::Players(w) | Num::Shields(w) => who(*w, sc).is_ok(),
        Num::Chosen => sc.number, Num::Drawn => sc.drawn, Num::ThisAp => sc.this == Some(At::Battle), Num::N(_) => false,
    }
}
fn filters(sc: &Scope, list: &[Filter], at: At) -> Res {
    use Filter::*;
    let lies = matches!(at, At::Hand | At::Trash | At::Pilots | At::Battled);
    for f in list {
        if let LvUpTo(n) | ApUpTo(n) = f { hidden(n)? }
        need(match f {
            Trait(t) => !t.is_empty() && t.iter().all(|t| !t.is_empty()),
            Name(s) | NameHas(s) | Terrain(s) | LinksTo(s) => !s.is_empty(),
            LvMax(n) | CostMax(n) | HpMax(n) | ApMax(n) => *n >= 0,
            LvMin(n) | ApMin(n) | HpMin(n) => *n > 0,
            LvUpTo(n) | ApUpTo(n) => border(n, sc),
            LowestLv(l) => at == At::Battle && !crate::effects::bordered(l) && !circular(l) && !l.iter().any(|f| matches!(f, LowestLv(_))),
            HighestLv(l) | LowestHp(l) | LowestLvOfAll(l) => at == At::Battle && !crate::effects::bordered(l) && !l.iter().any(|f| matches!(f, HighestLv(_) | LowestHp(_) | LowestLv(_) | LowestLvOfAll(_))),
            HasOn(on) => *on == On::Destroyed,
            PilotOn(l) => at == At::Pilots && !crate::effects::bordered(l) && !l.is_empty(),
            AllOf(l) => l.len() > 1 && !l.iter().any(|f| matches!(f, AllOf(_))),
            Not(f) => !matches!(**f, Not(_) | OneOf(_) | AllOf(_)),
            PilotIs(l) => !l.is_empty() && l.iter().map(|f| if let Not(f) = f { f } else { f }).all(|f| matches!(f, Name(_) | NameHas(_) | Colour(_) | LvMax(_) | LvMin(_) | Trait(_))),
            BattlingA(_, l) => !l.is_empty() && !crate::effects::bordered(l) && !l.iter().any(|f| matches!(f, Battling | BattlingYours | BattlingThis | BattlingA(..))),
            OneOf(l) => l.len() > 1 && !l.iter().any(|f| matches!(f, OneOf(_))),
            _ => true,
        }, "a filter that lets nothing or everything through")?;
        need(!lies || !matches!(f, Rested | Active | Damaged | Battling | BattlingYours | BattlingThis | BattlingA(..) | PilotIs(_) | Paired | Linked | PairedCommand | MostUnits | Attacked | HasOn(_) | AnyKeyword), "a quality that only cards on the field have")?;
        need(!lies || !matches!(f, CostMax(_)), "the cost of a card that may have another one where it lies")?;
        need(*f != LvMaxThis || sc.this.is_some(), "the Lv. of a card that is not on the field")?;
        need(*f != BattlingThis || sc.this == Some(At::Battle), "only a Unit battles")?;
        match f { OneOf(l) | LowestLv(l) | AllOf(l) | PilotIs(l) => filters(sc, l, at)?, BattlingA(_, l) | HighestLv(l) | LowestLvOfAll(l) | LowestHp(l) | PilotOn(l) => filters(sc, l, At::Battle)?, Not(f) => filters(sc, std::slice::from_ref(f), at)?, _ => {} }
    }
    Ok(())
}
