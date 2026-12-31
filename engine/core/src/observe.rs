//! What one player may see. Nothing else in the crate shows a state to a player.
use crate::cards::*;
use crate::engine::Act;
use crate::rules::*;
use crate::state::*;

/// An entry of the event log. It holds everything; `State::log_for` gives a player's version of it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Ev {
    Step { step: Step, side: SideId },
    /// Cards of one player moved as one event, each with the players who could see it before or after.
    Move { player: Player, cards: Vec<(usize, Mask)>, from: Zone, to: Zone },
    /// So many cards of the player's deck have gone to its top and to its bottom. Which ones only the player knows.
    Place { player: Player, top: usize, bottom: usize },
    Reveal { player: Player, card: usize }, Look { player: Player, cards: Vec<usize> }, Use { player: Player, card: usize },
    /// An effect that nobody activated is carried out: one that waited for an event, or one that works in place of an event.
    Trigger { player: Player, card: usize, place: Place },
    Shuffle { player: Player }, Redraw { player: Player, redraw: bool }, Pay { player: Player, normal: usize, ex: usize }, Pass { player: Player },
    Battle { attacker: usize, target: Result<usize, SideId>, by_effect: bool }, Block { player: Player, card: usize },
    Damage { cards: Vec<(usize, i32)>, battle: bool }, PlayerHit { side: SideId, n: i32, battle: bool },
    Recover { cards: Vec<usize>, n: i32 }, Rest { cards: Vec<usize> }, Ready { cards: Vec<usize> }, Destroy { cards: Vec<usize> },
    Concede { player: Player }, Defeat { side: SideId }, End { winners: Vec<Player> },
}

/// A card whose face the viewer may see.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CardView {
    pub obj: Obj, pub number: String, pub rested: bool, pub damage: i32, pub ap: i32, pub hp: i32, pub keywords: Vec<(Keyword, i32)>,
    pub linked: bool, pub new: bool, pub pilot: Option<Box<CardView>>,
    /// What effects have given it for a time, and how long it lasts. AP, HP and keywords are in the numbers above already.
    pub given: Vec<(Static, Until)>,
    /// Its once-per-turn effects that have been used.
    pub used: Vec<EffectView>,
    /// Battle damage it would receive goes to this card instead.
    pub passes: Vec<(Obj, Until)>,
}
/// An effect as the table names it: the card it is printed on, and where it stands there.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EffectView { pub card: String, pub what: Stands }
/// A choice a player has made for all to see (1-3-4): between public cards, players, yes and no, numbers and the like. What was chosen need not show on the table yet, though others may have
/// to decide next. The cards are named by their numbers, under which everybody saw them when the choice was made.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Choice {
    pub turn: u32, pub player: Player, pub why: Why, pub effect: Option<Place>,
    /// Nothing, if the player chose none of what there was.
    pub picked: Vec<Opt>,
    /// Where it was between effects, the one that was chosen.
    pub taken: Option<Place>,
}
/// The same as a player sees it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ChoiceView { pub turn: u32, pub player: Player, pub why: Why, pub effect: Option<EffectView>, pub picked: Vec<Opt>, pub taken: Option<EffectView> }
/// What a question is about.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Stake { Card(Obj), Side(SideId) }
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct HandView {
    pub count: usize,
    /// The cards the viewer knows, sorted: the order of a hand is no information.
    pub known: Vec<String>,
    /// Object numbers for one's own cards, needed to play them. They are in the order of these numbers, in which they came.
    pub own: Vec<(Obj, String)>,
}
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PlayerView {
    pub player: Player, pub side: SideId, pub playing: bool, pub level: i32, pub deck: usize, pub resource_deck: usize, pub hand: HandView,
    pub resources: Vec<CardView>, pub battle: Vec<CardView>, pub trash: Vec<CardView>, pub removal: Vec<CardView>,
    /// Tokens outside the game: `None` where the rules in force do not say who may know their number.
    pub outside: Option<usize>, pub outside_faces: Option<Vec<String>>,
}
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct AreaView {
    pub side: SideId, pub base: Vec<CardView>, pub shields: usize,
    /// For now it receives no damage from enemy Units that fit one of these.
    pub guards: Vec<Vec<Filter>>,
    /// So much less damage of enemy effects to each of its cards, for now.
    pub less: i32,
}
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct AskView {
    pub player: Player, pub why: Why,
    /// The effect that asks, if one does. Everybody has heard which one it is.
    pub effect: Option<EffectView>,
    /// Only for those who may answer, with the card behind each option as far as they may know it; for an effect the card it is printed on.
    pub options: Option<Vec<(Opt, Option<String>)>>,
    /// The rest is for them alone as well, for the number of cards that may be taken tells what lies in a hand or a deck.
    /// How many have to be picked at least and may be at most, and what has been picked.
    pub min: usize, pub max: usize, pub picked: Vec<Opt>,
    /// For each `Opt::Effect` where that effect stands.
    pub effects: Vec<EffectView>,
}
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Observation {
    pub viewer: Player, pub mode: Mode, pub turn: u32, pub active: SideId, pub order: Vec<SideId>, pub step: Step,
    pub players: Vec<PlayerView>, pub areas: Vec<AreaView>, pub limbo: Vec<CardView>,
    pub battles: Vec<(Obj, Target, bool)>, pub ask: Option<AskView>, pub outcome: Option<Outcome>,
    /// Effects set up for the rest of the turn, with the player whose effect each is.
    pub standing: Vec<(Player, EffectView)>,
    /// What the question `ask` is about, for everybody: the card or side to which something is about to happen, if something else may take its place (`Why::Replace`);
    /// for an effect that has triggered, the cards of that event as far as all may know them.
    pub stake: Vec<Stake>,
    /// For each effect in `AskView::effects`, and for the same viewers, the card that has it and what it is about.
    pub bearers: Vec<(Obj, Vec<Obj>)>,
    /// What has been chosen in the open in this turn and the last, the latest at the end.
    pub choices: Vec<ChoiceView>,
}

/// A set of all players includes those without a seat.
fn may_see(m: Mask, viewer: Player) -> bool { m == ALL || viewer < MAX_SEATS && m >> viewer & 1 == 1 }
pub fn observation(s: &State, viewer: Player) -> Observation { s.observation(viewer) }

impl State {
    pub fn view(&self, c: Cid) -> CardView {
        let (k, d) = (&self.cards[c], self.def(c));
        let body = matches!(k.zone, Zone::Battle | Zone::Base) && k.unit.is_none();
        let st = if body { self.applied(c, ALL_VALUES) } else { vec![].into() };
        use Keyword::*;
        let keywords = [Repair, Breach, Support, Blocker, FirstStrike, HighManeuver, Suppression].into_iter().map(|w| (w, keyword(st.iter().map(|x| &x.0), w))).filter(|x| x.1 > 0).collect();
        CardView {
            obj: k.obj, number: d.number.clone(), rested: k.rested, damage: k.damage, ap: if body { self.ap(c) } else { d.ap }, hp: if body { self.hp(c) } else { d.hp },
            given: self.mods.iter().filter(|m| m.on == k.obj).map(|m| (m.what.clone(), m.until)).collect(),
            // Not those of a Pilot that has left it: the card may lie where nobody sees it. One that another effect gives is named by the card that gives it, as long as that one does.
            used: self.used.iter().filter(|u| u.0 == k.obj && !matches!(u.1, Key::Printed(o, _) if self.get(o).is_none())).filter_map(|u| {
                if matches!(u.1, Key::Aura(_)) && !self.laid().list.iter().any(|e| e.card == c && e.key == u.1) { return None }
                Some(self.effect_view(self.place(u.1, u.0)))
            }).collect(),
            passes: self.passes.iter().filter(|p| p.from == k.obj).map(|p| (p.to, p.until)).collect(),
            keywords, linked: body && self.linked(c), new: body && k.entered == self.turn, pilot: k.pilot.map(|p| Box::new(self.view(p))),
        }
    }
    /// What a player may know. A viewer without a seat is a spectator and sees what everybody sees.
    pub fn observation(&self, viewer: Player) -> Observation {
        let views = |l: &[Cid]| l.iter().map(|&c| self.view(c)).collect::<Vec<_>>();
        let name = |c: Cid| self.def(c).number.clone();
        // Cards in trash and removal area lie in the order in which they came, which everybody saw; it carries no meaning.
        let sorted = |l: &[Cid]| { let mut l = l.to_vec(); l.sort_by_key(|&c| self.obj(c)); views(&l) };
        let players = (0..self.seats.len()).map(|p| {
            let t = &self.seats[p];
            let open = self.sides[self.side(p)].contains(&viewer);
            let mut known: Vec<String> = if open { t.hand.iter().map(|&c| name(c)).collect() } else { t.told.get(viewer).into_iter().flatten().map(|&d| self.defs[d].number.clone()).collect() };
            known.sort();
            let own: Vec<(Obj, String)> = if p == viewer { t.hand.iter().map(|&c| (self.obj(c), name(c))).collect() } else { vec![] };
            let told = self.cfg.rules.new(Switch::TokenBoxInformation);
            let mut faces: Vec<String> = t.outside.iter().map(|&c| name(c)).collect();
            faces.sort();
            PlayerView {
                player: p, side: self.side(p), playing: self.order.contains(&self.side(p)), level: self.level(p), deck: t.deck.len(), resource_deck: t.resource_deck.len(),
                hand: HandView { count: t.hand.len(), known, own }, resources: views(&t.resources), battle: views(&t.battle), trash: sorted(&t.trash), removal: sorted(&t.removal),
                outside: (told || p == viewer).then_some(t.outside.len()), outside_faces: (p == viewer).then_some(faces),
            }
        }).collect();
        let (stake, bearers) = if self.ask.is_some() { self.stake() } else { Default::default() };
        // A card that has left the field was seen there; another one that lies hidden now must not be named.
        let open = |o: &Obj| self.last(*o).is_some() || self.get(*o).is_some_and(|c| self.sees(self.cards[c].zone, c) == ALL);
        let stake = stake.into_iter().filter(|s| if let Stake::Card(o) = s { open(o) } else { true }).collect();
        let ask = self.ask.as_ref().map(|a| {
            let named = |o: &Opt| match o {
                // A Shield that is chosen stays unseen.
                Opt::Card(c) => self.get(*c).filter(|&c| may_see(self.sees(self.cards[c].zone, c), viewer)).map(name),
                Opt::Effect(i) => a.places.get(*i).map(|p| self.defs[p.card].number.clone()),
                _ => None,
            };
            let mine: Vec<Opt> = if a.player == viewer { a.options.clone() } else { self.legal_actions_for(viewer).into_iter().filter_map(|a| if let Act::Pick(o) = a.act { Some(o) } else { None }).collect() };
            let asked = a.player == viewer || !mine.is_empty();
            AskView {
                player: a.player, why: a.why, effect: self.asking().map(|p| self.effect_view(p)), options: asked.then(|| mine.iter().map(|o| (*o, named(o))).collect()),
                min: if asked { a.min } else { 0 }, max: if asked { a.max } else { 0 }, picked: if asked { a.picked.clone() } else { vec![] },
                effects: if asked { a.places.iter().map(|&p| self.effect_view(p)).collect() } else { vec![] },
            }
        });
        let choices = self.choices.iter().filter(|c| c.turn + 1 >= self.turn).map(|c| ChoiceView {
            turn: c.turn, player: c.player, why: c.why, effect: c.effect.map(|p| self.effect_view(p)), picked: c.picked.clone(), taken: c.taken.map(|p| self.effect_view(p)),
        }).collect();
        let bearers = if ask.as_ref().is_some_and(|a| !a.effects.is_empty()) { bearers.into_iter().map(|(o, about)| (o, about.into_iter().filter(open).collect())).collect() } else { vec![] };
        Observation {
            stake, bearers, choices, viewer, mode: self.cfg.mode, turn: self.turn, active: self.active, order: self.order.clone(), step: self.step, players,
            areas: self.areas.iter().enumerate().map(|(i, a)| AreaView { side: i, base: views(&a.base), shields: a.shields.len(), guards: self.guards.iter().filter(|g| g.side == i && g.less == 0).map(|g| g.from.clone()).collect(), less: self.guards.iter().filter(|g| g.side == i).map(|g| g.less).sum() }).collect(),
            limbo: views(&self.limbo), battles: self.battles.iter().map(|b| (b.attacker, b.target, b.by_effect)).collect(), ask, outcome: self.outcome.clone(),
            standing: self.standing.iter().map(|t| (t.by, self.effect_view(self.place(Key::Standing(t.id), t.this)))).collect(),
        }
    }
    /// Remembers a choice that is complete, if everybody could see what there was to choose from. What a player takes from cards nobody else sees, and in which order cards go
    /// under a deck, shows when they move or not at all; that there was nothing to take shows never.
    pub(crate) fn note(&mut self, ask: &Ask, effect: Option<Place>) {
        let open = |o: &Opt| match o { Opt::Card(c) => self.get(*c).is_some_and(|c| self.sees(self.cards[c].zone, c) == ALL), Opt::Hidden(_) => false, _ => true };
        if matches!(ask.why, Why::Look | Why::OnTop | Why::OrderCards) || ask.options.is_empty() || !ask.options.iter().all(open) { return }
        let (turn, taken) = (self.turn, ask.picked.iter().find_map(|o| if let Opt::Effect(i) = o { ask.places.get(*i).copied() } else { None }));
        self.choices.retain(|c| c.turn + 1 >= turn);
        self.choices.push(Choice { turn, player: ask.player, why: ask.why, effect, picked: ask.picked.clone(), taken });
    }
    fn effect_view(&self, p: Place) -> EffectView { EffectView { card: self.defs[p.card].number.clone(), what: p.what } }
    /// The effect that has led to the question, as far as one has: the task that asks belongs to it, or the next one below that does; one that is not at work yet still waits. Where the
    /// options are effects themselves, and in the course of the turn, there is none.
    pub(crate) fn at_work(&self) -> Option<Result<&Ctx, &Waiting>> {
        for t in self.stack.iter().rev() {
            match t {
                Task::Resolve(w) | Task::Develop(w) => return Some(Err(w)),
                Task::Op { ctx, .. } | Task::Part { ctx, .. } | Task::End { ctx } | Task::Forget { ctx, .. } | Task::AnyMay { ctx, .. } | Task::EachChoose { ctx, .. } | Task::EachDo { ctx, .. } => {
                    if let Some(x) = self.ctxs.iter().find(|x| x.id == *ctx) { return Some(Ok(x)) }
                }
                // A card that is being paid for: what is asked belongs to playing it, not to an effect.
                Task::Pay { .. } | Task::Arrive { .. } | Task::Price { .. } | Task::DiscardFor { .. } | Task::DestroyFor { .. } | Task::ToBottom { .. } => {}
                _ => return None,
            }
        }
        None
    }
    /// The same as the table names it.
    pub(crate) fn asking(&self) -> Option<Place> {
        let x = match self.at_work()? { Err(w) => return Some(self.place_of(w)), Ok(x) => x };
        if let Some(&(card, i)) = self.origin.get(&x.id) { return Some(Place { card, what: Stands::Text(i) }) }
        // <Support> is a keyword. No other effect at work is without a place, except one whose giver has gone, and that one is called as `State::place` calls it.
        let card = self.face(x.this);
        Some(Place { card, what: if x.source == Source::Support { Stands::Keyword(Keyword::Support) } else { Stands::Text(self.defs[card].abilities.len()) } })
    }
    /// The event log as one player may read it, one line per event.
    pub fn log_for(&self, viewer: Player) -> Vec<String> { self.log_from(viewer, 0) }
    /// The same without the first events.
    pub fn log_from(&self, viewer: Player, first: usize) -> Vec<String> { self.log[first..].iter().map(|e| tell(e, &self.defs, &self.sides, viewer)).collect() }
    /// Whether a player reads the same in two logs from line `first` on. The same event under the same names is the same line, for `tell` knows nothing else.
    pub(crate) fn same_log(&self, other: &State, viewer: Player, first: usize) -> bool {
        let names = std::sync::Arc::ptr_eq(&self.defs, &other.defs) && self.sides == other.sides;
        let line = |s: &State, e: &Ev| tell(e, &s.defs, &s.sides, viewer);
        let (a, b) = (&self.log[first..], &other.log[first..]);
        a.len() == b.len() && a.iter().zip(b).all(|(x, y)| names && x == y || line(self, x) == line(other, y))
    }
}
/// The line of the log for an event. It hangs on nothing but the event, the names of the cards and the sides.
fn tell(e: &Ev, defs: &[CardDef], sides: &[Vec<Player>], viewer: Player) -> String {
    let n = |d: &usize| defs[*d].number.clone();
    let all = |l: &[usize]| l.iter().map(n).collect::<Vec<_>>().join(", ");
    let mate = |p: Player| sides.iter().any(|s| s.contains(&p) && s.contains(&viewer));
    match e {
        Ev::Step { step, side } => format!("side {side}: {step:?}"),
        Ev::Move { player, cards, from, to } => {
            let mut seen: Vec<String> = cards.iter().filter(|c| may_see(c.1, viewer)).map(|c| n(&c.0)).collect();
            let hidden = cards.len() - seen.len();
            // The order given to cards that go into a private place stays with their owner (4-1-7).
            let secret = cards.len() > 1 && matches!(to, Zone::Deck | Zone::ResourceDeck) && !mate(*player);
            if secret { seen.sort() }
            let what = match (seen.len(), hidden) { (0, k) => format!("{k} hidden"), (_, 0) => seen.join(", "), (_, k) => format!("{} and {k} hidden", seen.join(", ")) };
            format!("P{}: {what}{} from {from:?} to {to:?}", player + 1, if secret && !seen.is_empty() { " in secret order" } else { "" })
        }
        Ev::Look { player, cards } => format!("P{} looks at {}", player + 1, if *player == viewer { all(cards) } else { format!("{} cards", cards.len()) }),
        Ev::Reveal { player, card } => format!("P{} reveals {}", player + 1, n(card)),
        Ev::Use { player, card } => format!("P{} uses the effect of {}", player + 1, n(card)),
        Ev::Trigger { player, card, place } => {
            let what = match place.what { Stands::Keyword(k) => format!("<{k:?}>"), Stands::Text(i) => format!("effect {}", i + 1), Stands::Passing => "effect".into() };
            format!("P{}: {what} of {}{} comes", player + 1, n(card), if place.card == *card { String::new() } else { format!(", from {},", n(&place.card)) })
        }
        Ev::Place { player, top, bottom } => format!("P{} puts {top} on top and {bottom} at the bottom of the deck", player + 1),
        Ev::Shuffle { player } => format!("P{} shuffles", player + 1),
        Ev::Redraw { player, redraw } => format!("P{} {}", player + 1, if *redraw { "redraws" } else { "keeps" }),
        Ev::Pay { player, normal, ex } => format!("P{} pays {normal}+{ex}", player + 1),
        Ev::Pass { player } => format!("P{} passes", player + 1),
        Ev::Battle { attacker, target, by_effect } => {
            let t = match target { Ok(d) => n(d), Err(s) => format!("side {s}") };
            format!("{} {} {t}", n(attacker), if *by_effect { "battles" } else { "attacks" })
        }
        Ev::Block { player, card } => format!("P{} blocks with {}", player + 1, n(card)),
        Ev::Damage { cards, battle } => format!("{} damage: {}", if *battle { "battle" } else { "effect" }, cards.iter().map(|c| format!("{} {}", n(&c.0), c.1)).collect::<Vec<_>>().join(", ")),
        Ev::PlayerHit { side, n, battle } => format!("side {side} receives {n} {} damage", if *battle { "battle" } else { "effect" }),
        Ev::Recover { cards, n } => format!("recovers {n}: {}", all(cards)),
        Ev::Rest { cards } => format!("rested: {}", all(cards)),
        Ev::Ready { cards } => format!("set active: {}", all(cards)),
        Ev::Destroy { cards } => format!("destroyed: {}", all(cards)),
        Ev::Concede { player } => format!("P{} concedes", player + 1),
        Ev::Defeat { side } => format!("side {side} is defeated"),
        Ev::End { winners } => format!("winners: {winners:?}"),
    }
}
