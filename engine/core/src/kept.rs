//! The state together with what has been worked out from it, so that nothing has to be worked out twice while nobody changes anything.
//! Only this file can reach the position itself: whoever wants to change it goes through `DerefMut`, and there everything that was kept is thrown away.
use crate::cards::*;
use crate::engine::Action;
use crate::observe::{Choice, Ev};
use crate::rules::Config;
use crate::state::*;
use std::cell::{Cell, OnceCell};
use std::collections::BTreeMap;
use std::ops::{Deref, DerefMut};
use std::sync::Arc;

/// Everything the values of cards and the legal actions are worked out from.
#[derive(Clone, Debug)]
pub struct Game {
    /// Card texts in force for this game, and its configuration: fixed when the game is made.
    pub defs: Arc<Vec<CardDef>>, pub cfg: Arc<Config>, pub ex: (usize, usize),
    pub core: Core,
}
impl Deref for Game { type Target = Core; fn deref(&self) -> &Core { &self.core } }
impl DerefMut for Game { fn deref_mut(&mut self) -> &mut Core { &mut self.core } }

pub struct State {
    game: Game,
    kept: Kept,
    /// How often something kept was thrown away: every 64th time it is worked out again first, to see that it still held.
    thrown: u32,
    pub log: Vec<Ev>,
    /// What the players have chosen in the open, in this turn and the last, for `State::observation`. As with the log, no rule reads it.
    pub choices: Vec<Choice>,
    /// How often each effect began, by the card text it stands in and its place there: the abilities first, then what they give (`CardDef::given`).
    /// For the report of the random games only: no rule reads it.
    pub begun: BTreeMap<(usize, usize), u32>,
    /// For that count: where the effects at work, and those that others gave for a time, stand. By the number of the one or the other.
    pub(crate) origin: BTreeMap<u32, (usize, usize)>,
}
impl Deref for State { type Target = Game; fn deref(&self) -> &Game { &self.game } }
impl DerefMut for State {
    /// The one place where what was kept is thrown away.
    fn deref_mut(&mut self) -> &mut Game {
        if self.kept.any() {
            let old = std::mem::take(&mut self.kept);
            self.thrown = self.thrown.wrapping_add(1);
            if cfg!(debug_assertions) && self.thrown.is_multiple_of(64) { self.check(&old); self.kept = Kept::default() }
        }
        &mut self.game
    }
}
impl Clone for State {
    /// A copy is made to be changed, so it begins with nothing kept.
    fn clone(&self) -> State { State { game: self.game.clone(), kept: Kept::default(), thrown: self.thrown, log: self.log.clone(), choices: self.choices.clone(), begun: self.begun.clone(), origin: self.origin.clone() } }
}
impl std::fmt::Debug for State { fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result { f.debug_struct("State").field("game", &self.game).field("log", &self.log).finish_non_exhaustive() } }

/// What has been worked out since the last change. None of it reads the log, `choices`, `begun` or `origin`, which can be changed without `DerefMut`.
#[derive(Default)]
struct Kept { board: OnceCell<Board>, givers: OnceCell<Vec<(Cid, usize, usize)>>, offers: OnceCell<Vec<Action>> }
impl Kept { fn any(&self) -> bool { self.board.get().is_some() || self.givers.get().is_some() || self.offers.get().is_some() } }

/// Every effect on the field, in the order of `State::board`, and the cards on it with what applies to each.
pub(crate) struct Board { pub list: Vec<Effect>, field: Vec<(Cid, Values)> }
/// The constant and timed effects of one card, for each rank up to which they were asked for.
type Values = [OnceCell<Vec<(Static, Player)>>; ALL_VALUES as usize + 1];
/// An effect on the field with the card that has it. `root`: the ability of a definition, or the timed effect, in which it stands; `path`: which of its
/// constant effects gives it, which of that one's, and so on. `always`: it is a constant effect itself. `works`: once somebody has asked.
pub(crate) struct Effect { pub card: Cid, pub key: Key, pub root: Root, pub path: Vec<usize>, pub always: bool, works: Cell<Option<bool>> }
#[derive(Clone, Copy)]
pub(crate) enum Root { Def(usize, usize), Mod(usize) }
impl Effect { pub fn new(card: Cid, key: Key, root: Root, path: Vec<usize>, a: &Ability) -> Effect { Effect { card, key, root, path, always: matches!(a.on, When::Always(..)), works: Cell::new(None) } } }

impl State {
    pub(crate) fn with(game: Game) -> State { State { game, kept: Kept::default(), thrown: 0, log: vec![], choices: vec![], begun: BTreeMap::new(), origin: BTreeMap::new() } }
    pub(crate) fn laid(&self) -> &Board {
        self.kept.board.get_or_init(|| {
            let field = self.field();
            Board { list: self.lay(&field), field: field.into_iter().map(|c| (c, Values::default())).collect() }
        })
    }
    /// The printed effects on the field that give a trait: the card that has it, its definition and the place there.
    pub(crate) fn givers(&self) -> &[(Cid, usize, usize)] { self.kept.givers.get_or_init(|| self.trait_givers()) }
    /// `State::works` for an effect of the board.
    pub(crate) fn runs(&self, e: &Effect) -> bool {
        if let Some(yes) = e.works.get() { return yes }
        let yes = self.works(e.card, self.text(e));
        e.works.set(Some(yes));
        yes
    }
    /// `State::applied` for a card that is a Unit or a Base on the field; nothing for any other card.
    pub(crate) fn values(&self, c: Cid, rank: u8) -> Option<&Vec<(Static, Player)>> {
        let (_, values) = self.laid().field.iter().find(|x| x.0 == c)?;
        Some(values[rank as usize].get_or_init(|| self.work_out(c, rank)))
    }
    pub(crate) fn offers(&self) -> &[Action] { self.kept.offers.get_or_init(|| self.all_actions()) }
    /// Whether what was kept is what comes out when it is worked out afresh. To be called while nothing is kept.
    fn check(&self, old: &Kept) {
        if let Some(b) = old.board.get() {
            let new = self.laid();
            let same = |(e, f): (&Effect, &Effect)| (e.card, e.key, e.always) == (f.card, f.key, f.always) && self.text(e) == self.text(f);
            assert!(b.field.iter().map(|x| x.0).eq(new.field.iter().map(|x| x.0)) && b.list.len() == new.list.len() && b.list.iter().zip(&new.list).all(same), "the board that was kept is out of date");
            for (e, f) in b.list.iter().zip(&new.list) { assert!(e.works.get().is_none_or(|yes| yes == self.runs(f)), "whether an effect works was kept and is out of date") }
            for (c, values) in &b.field {
                for (rank, l) in values.iter().enumerate() { assert!(l.get().is_none_or(|l| *l == self.work_out(*c, rank as u8)), "the effects on a card were kept and are out of date") }
            }
        }
        assert!(old.givers.get().is_none_or(|l| *l == self.trait_givers()), "the effects that give traits were kept and are out of date");
        assert!(old.offers.get().is_none_or(|l| *l == self.all_actions()), "the legal actions were kept and are out of date");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{engine::new_game, fixtures::{Fixtures, EXTRA}, rules::Config, rules::Mode, state::Rng};
    /// Something changed past `DerefMut` leaves what was kept behind, and the check has to notice it.
    #[test]
    fn what_was_kept_and_no_longer_holds_is_noticed() {
        let fx = Fixtures::new();
        let mut rng = Rng::new(1);
        let decks = [fx.random_deck(&mut rng), fx.random_deck(&mut rng)];
        let mut s = new_game(&fx.db(&EXTRA), Config::current(Mode::Duel), &decks, 1).unwrap();
        while !s.started { let a = s.offers()[0]; s.apply(a).unwrap() }
        let base = s.areas[0].base[0];
        let thrown = |spoil: &dyn Fn(&mut Game)| {
            let mut t = s.clone();
            t.offers();
            t.applied(base, ALL_VALUES);
            spoil(&mut t.game);
            t.thrown = 63;
            std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| { let _ = &mut *t; })).map_err(|e| e.downcast_ref::<&str>().unwrap().to_string())
        };
        assert_eq!(thrown(&|_| ()), Ok(()));
        assert_eq!(thrown(&|g| g.areas[0].base.clear()), Err("the board that was kept is out of date".into()));
        assert_eq!(thrown(&|g| { let on = g.cards[base].obj; g.mods.push(Mod { id: 0, on, what: Static::Ap(1), until: Until::Turn, by: 0, battle: 0, bound: vec![] }) }), Err("the effects on a card were kept and are out of date".into()));
        assert_eq!(thrown(&|g| g.ask = None), Err("the legal actions were kept and are out of date".into()));
        // Another card now lies there: an effect at the same place, with other words. And the effects that give a trait may be all that was kept.
        let to = |g: &mut Game, what: &str| {
            let d = CardDef { abilities: vec![crate::cards::ron_options().from_str(&format!("(on: Always(This, [{what}]))")).unwrap()], ..g.defs[g.cards[base].def].clone() };
            std::sync::Arc::make_mut(&mut g.defs).push(d);
            g.cards[base].def = g.defs.len() - 1;
        };
        let changed = |ask: &dyn Fn(&State), what: &str| {
            let mut t = s.clone();
            to(&mut t.game, "Hp(1)");
            ask(&t);
            to(&mut t.game, what);
            t.thrown = 63;
            std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| { let _ = &mut *t; })).map_err(|e| e.downcast_ref::<&str>().unwrap().to_string())
        };
        assert_eq!(changed(&|t| { t.laid(); }, "Hp(1)"), Ok(()));
        assert_eq!(changed(&|t| { t.laid(); }, "Hp(2)"), Err("the board that was kept is out of date".into()));
        assert_eq!(changed(&|t| { t.givers(); }, "Trait(\"Neo\")"), Err("the effects that give traits were kept and are out of date".into()));
    }
}
