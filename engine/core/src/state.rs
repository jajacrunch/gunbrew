//! The state: zones, moving cards, and the values computed from it.
use crate::cards::*;
use crate::kept::*;
use crate::observe::Ev;
use crate::rules::*;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::hash::{Hash, Hasher};
use std::sync::Arc;

pub use crate::kept::State;

/// A player's seat, counted from 0.
pub type Player = usize;
/// A player, or a team: whoever shares turns, a shield area and defeat.
pub type SideId = usize;
/// Index of a physical card in `Core::cards`. Internal; never shown to a player.
pub type Cid = usize;
/// A set of players, one bit each.
pub type Mask = u32;
pub const ALL: Mask = u32::MAX;

/// A card in one location. A card that changes location is a new object with a new number (4-1-5).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub struct Obj(pub u32);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Zone {
    Deck, ResourceDeck, Resources, Battle, Base, Shields, Removal, Hand, Trash,
    /// Tokens outside the game.
    Outside,
    /// In no location: a played card, or a Command or Burst card at work (3-4-3, 4-1-2).
    Limbo,
    /// Out of the game with its eliminated player (12-2-5-2).
    Gone,
}
impl Zone {
    pub fn public(self) -> bool { matches!(self, Zone::Resources | Zone::Battle | Zone::Base | Zone::Removal | Zone::Trash | Zone::Limbo) }
    pub fn field(self) -> bool { matches!(self, Zone::Resources | Zone::Battle | Zone::Base) }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Card {
    pub def: usize, pub owner: Player, pub obj: Obj, pub zone: Zone,
    pub rested: bool, pub damage: i32,
    /// The Pilot under this Unit, and the Unit above this Pilot.
    pub pilot: Option<Cid>, pub unit: Option<Cid>,
    /// Turn on which it entered the field.
    pub entered: u32,
    /// The place it came from; a card at work in between does not count.
    pub came: Zone,
    /// Who is looking at this card in its deck. In a made-up position it may also be set for cards in a hand; `begin_at` turns that into `Seat::told`.
    pub known: Mask,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Seat {
    pub deck: Vec<Cid>, pub resource_deck: Vec<Cid>, pub resources: Vec<Cid>, pub battle: Vec<Cid>, pub hand: Vec<Cid>,
    pub trash: Vec<Cid>, pub removal: Vec<Cid>, pub outside: Vec<Cid>, pub gone: Vec<Cid>,
    /// For every player outside the side: which cards (definitions, sorted) they know to be in this hand. Names, not copies:
    /// nobody can tell which of two equal cards leaves it.
    pub told: Vec<Vec<usize>>,
}
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Area { pub base: Vec<Cid>, pub shields: Vec<Cid> }

/// Names one effect of one card, for "once per turn" and for replacement: printed on a card, given for a time,
/// or given by another effect (a hash of that effect's key, its card and the place in its list). A printed one belongs to the present life of its card:
/// a Pilot that was in the hand has not used its effect yet (4-1-5).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Key { Printed(Obj, usize), Given(u32), Aura(u64), Support, Standing(u32) }
impl Key {
    pub(crate) fn inner(self, giver: Obj, place: usize) -> Key { let mut h = Mixer(1); (self, giver, place).hash(&mut h); Key::Aura(h.finish()) }
}

/// What did something to a card, with the card it comes from and the player whose effect it is.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Cause { Battle(Obj), Damage(Obj, Player), Effect(Obj, Player), Rules }

/// What a card was when it left the field, as far as an effect may still ask (10-1-6-4, OQ-11).
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
/// `def`: what it was there, for a Pilot card can be a Unit. `hp`: what was left of it. `pilot`: the card its Pilot has become where it went with the Unit. `lent`: the traits other effects gave it.
pub struct Snap { pub obj: Obj, pub def: usize, pub lv: i32, pub ap: i32, pub hp: i32, pub damage: i32, pub rested: bool, pub linked: bool, pub pilot: Option<Obj>, pub keywords: Vec<(Keyword, i32)>, pub lent: Vec<String>, pub came: Zone,
    /// What destroyed it.
    pub cause: Option<Cause>,
    /// The Pilot it had, by its life on the field and the card it was there: `pilot` follows that card to where it goes.
    pub crew: Option<(Obj, usize)> }
impl Snap { pub fn keyword(&self, k: Keyword) -> i32 { self.keywords.iter().find(|x| x.0 == k).map_or(0, |x| x.1) } }
/// The card behind a deed, as far as somebody may ask for it later in the turn: whether it had a Pilot, and the traits other effects gave it.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Doer { pub card: Obj, pub def: usize, pub paired: bool, pub lent: Vec<String> }

/// A timed effect on one object.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Mod { pub id: u32, pub on: Obj, pub by: Player, pub what: Static, pub until: Until, pub battle: u32, /// The Units that have to attack it, for `MustBeAttackedBy`.
    pub bound: Vec<Obj> }
/// An effect that waits for an event for the rest of the turn, without a card that has it.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Standing { pub id: u32, pub by: Player, pub this: Obj, pub what: Ability }
/// A timed effect that passes battle damage on.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Passing { pub id: u32, pub from: Obj, pub to: Obj, pub by: Player, pub until: Until, pub battle: u32 }
/// A timed effect that keeps damage of enemy Units away from the shield area of a side.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Guard { pub side: SideId, pub from: Vec<Filter>, pub by: Player, pub until: Until, pub battle: u32, /// Not all damage of these Units, but so much less of any enemy effect.
    pub less: i32 }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Source {
    Command, Burst, Ability,
    /// The keyword <Support>.
    Support,
}

/// Whom a destruction or a defeat would befall.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Fate { Card(Obj), Side(SideId) }
/// A replacement effect that has saved a card or side, from what, and in which batch. While the danger lasts it does not do so twice (OQ-32).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Saved { pub fate: Fate, pub key: Key, pub cause: Cause, pub batch: u32 }
/// For an effect that works in place of an event: the batch the event belongs to, the effects used on it, and what is saved.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Stead { pub batch: u32, pub used: Vec<Key>, pub saves: Option<Fate> }

/// What has happened in this turn (`Deed`), with the cards that did it.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Done {
    /// A player of that side discarded for an effect of the first.
    Discarded(Player, SideId),
    Command(Player, Doer),
    /// An effect of that card and player destroyed a Unit of the second player.
    Lost(Player, Doer, Player),
    /// That Unit of the player destroyed a Unit of the side in battle.
    Beat(Player, Doer, SideId),
    Paid(Player, Doer, i32),
    Drew(Player), Attacked(SideId), Readied(Player),
    /// Units, Bases and tokens, of that owner.
    Deployed(Player, Doer),
}

/// One effect being carried out, or only looked at to see whether it could be.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Ctx {
    /// `player` carries it out, `by` is the one whose effect it is: with "each player discards 1" they differ.
    pub id: u32, pub player: Player, pub by: Player, pub this: Obj, pub card: Obj, pub source: Source,
    pub slots: Vec<(String, Vec<Obj>)>, pub number: i32,
    /// Whether the last part was done in full, for "If you do"; and what it was before a chain of such parts began.
    pub done: bool, pub first: Option<bool>,
    /// The side whose card the event hit.
    pub hit: Option<SideId>,
    /// Whether this effect has shown its player the enemy hands.
    pub peeked: bool,
    pub stead: Option<Stead>,
    /// The use of a triggered "once per turn" effect, spent with the first instruction of which anything is carried out.
    pub once: Option<(Obj, Key)>,
    /// The player picked with `ChoosePlayer`.
    pub chosen: Option<Player>,
    /// How many cards its player has drawn with it.
    pub drawn: i32,
    /// What its player has agreed to do for this effect. Not done after all, it counts as if they had not (GD05-034).
    pub agreed: Option<u32>,
    /// The names under which every player has chosen a card of their own: what is done with these cards afterwards, each of them does with their own (Q321, OQ-48).
    pub shared: Vec<String>,
    /// The names of what has been chosen for an instruction that wants more than this ("one of these and one of those").
    pub half: Vec<String>,
}
impl Ctx {
    pub fn new(player: Player, this: Obj, card: Obj, source: Source) -> Ctx {
        Ctx { id: 0, player, by: player, this, card, source, slots: vec![], number: 0, done: true, first: None, hit: None, peeked: false, stead: None, once: None, chosen: None, drawn: 0, agreed: None, shared: vec![], half: vec![] }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Fired { Ability(Key, Ability), Breach(SideId), Repair }
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Waiting { pub generation: u32, pub player: Player, pub burst: bool, pub this: Obj, pub card: Obj, pub hit: Option<SideId>, /// The cards the event was about, for `It("event")`.
    pub about: Vec<Obj>, /// How much was paid, for `Chosen` under `Paid`; the number of <Breach> or <Repair> when it triggered (OQ-44).
    pub number: i32, pub what: Fired }
impl Waiting {
    /// What its text knows when it is carried out.
    pub(crate) fn ctx(&self) -> Ctx {
        let slots = if self.about.is_empty() { vec![] } else { vec![("event".to_string(), self.about.clone())] };
        Ctx { hit: self.hit, slots, number: self.number, ..Ctx::new(self.player, self.this, self.card, if self.burst { Source::Burst } else { Source::Ability }) }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Target { Side(SideId), Unit(Obj) }

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Battle { pub id: u32, pub attacker: Obj, pub target: Target, pub named: Target, pub by_effect: bool }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Step {
    Setup, Active, Start, Draw, Resource, Main, EndAction, End, Hand, Cleanup, TurnOver,
    Attack, Block, BattleAction, Damage, BattleEnd,
}

/// Where an effect stands, as the table would name it. `card`: the definition it is printed on, which need not be the card that has it: a Pilot's effect
/// works for its Unit, and an effect can be given.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Place { pub card: usize, pub what: Stands }
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Stands {
    /// Its place on the card: the abilities first, then what they give (`CardDef::given`).
    Text(usize),
    Keyword(Keyword),
    /// Battle damage that goes to this card instead.
    Passing,
}

/// Work still to do, the next on top of the stack.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Task {
    // setup
    ChooseFirst(Player), Direction, StartingHands, Redraw(Vec<Player>), RedrawTeam(Vec<SideId>, Vec<bool>), PlaceShields, Bases,
    // turn; quiet
    Begin(SideId), Step(Step), HandLimit(Player), DrawOne(Player),
    // action step of a battle or of the end phase
    Actions { side: SideId, passed: Vec<SideId> },
    // battle; quiet
    Battle(Step), AskBlock(Vec<SideId>), HitBack,
    /// This Unit blocks, now that it, or something in its place, has been rested for it.
    Blocked(Obj),
    // playing and arriving
    Pay { player: Player, cost: usize }, Finish { card: Obj, on: Option<Obj> },
    /// `tokens`: definitions of tokens that come from outside the game once there is room.
    Arrive { player: Player, cards: Vec<Obj>, tokens: Vec<usize>, rested: bool },
    // effects
    Part { ctx: u32, part: Part }, Op { ctx: u32, op: Op }, End { ctx: u32 }, Forget { ctx: u32, slots: Vec<String> },
    AnyMay { ctx: u32, players: Vec<Player>, ops: Vec<Op> },
    /// A price the player chooses cards for; a Command whose effect is over.
    Price { player: Player, this: Obj, cost: Cost }, Played { player: Player, card: Obj, seen: Vec<Waiting> },
    Order(Vec<usize>), Resolve(Box<Waiting>), Develop(Box<Waiting>),
    /// A Command or Burst card at work goes to the trash. `main`: its Command effect was used, so what the card says about afterwards follows.
    CardDone { card: Obj, main: bool },
    /// A card from the hand that fits, as the price of an effect.
    DiscardFor { player: Player, fits: Vec<Filter> },
    /// `by`: this player chooses among the cards of each, instead of each among their own.
    EachChoose { ctx: u32, slot: String, players: Vec<Player>, sel: Sel, n: u8, by: Option<Player> },
    /// Every one of these players carries this out, one after the other, and it counts as done at the same time (Q319).
    EachDo { ctx: u32, players: Vec<Player>, ops: Vec<Op>, once: AtOnce },
    /// The rest of a Command that now lies in the trash.
    AfterCommand(Obj),
    /// The cards destroyed as the price of an effect are chosen one by one.
    DestroyFor { player: Player, this: Obj, n: u8, sel: Sel, unlike: bool, picked: Vec<Obj>, /// The card itself is a part of the price.
        too: bool },
    /// Under the decks, all at once when every player has put theirs in order; `random`: in an order nobody knows.
    ToBottom { groups: Vec<(Player, Vec<Obj>)>, sorted: usize, random: bool },
    // events that something else may happen in place of
    Deal { hits: Vec<Hit>, ctx: Option<u32> },
    /// Cards to which this is about to happen at the same moment. A substitute joins the batch (OQ-31).
    Event { id: u32, would: Would, cards: Vec<Doomed> },
    Defeat { id: u32, sides: Vec<Loser> },
    /// This player has said yes to the <Development> above it. What is decided stays decided when somebody else leaves (OQ-49).
    Agreed(Player),
}
impl Task {
    /// A quiet task runs only when no effect waits (7-1-3, 7-2-2, 7-6-2, 8-5-4).
    pub fn quiet(&self) -> bool { matches!(self, Task::Begin(_) | Task::Step(_) | Task::Actions { .. } | Task::Battle(_)) }
    /// The course of a turn, which ends at once with the player whose turn it is. A battle ends by itself without its attacker.
    pub(crate) fn of_turn(&self) -> bool { matches!(self, Task::Begin(_) | Task::Step(_) | Task::Actions { .. } | Task::AskBlock(_) | Task::Blocked(_) | Task::HandLimit(_) | Task::DrawOne(_)) }
}
/// What several players do in one effect is one event (10-1-6-3, Q319, OQ-40), so an effect that hears of it from the part of one player does not trigger again for the part of the next.
/// `heard`: the effects that have triggered, with the instruction (how much work lay above this task) and the part in which they last heard of it (how many players were left).
/// `fall`: the cards the players have destroyed. They fall together when all are through, so each of them still notices the others (10-1-6-4).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct AtOnce { pub heard: Vec<(Obj, Key, usize, usize)>, pub fall: Vec<Doomed> }
/// Says nothing while there is nothing in it, so that a game in which nobody listens keeps the hashes it always had.
impl Hash for AtOnce { fn hash<H: Hasher>(&self, h: &mut H) { if !self.heard.is_empty() || !self.fall.is_empty() { (&self.heard, &self.fall).hash(h) } } }
/// One instruction that destroys Shields of some areas and the Bases of others does it in one event (11-3-1, 10-1-6-3), though the Shields go at once and the Bases when it comes to them.
/// `heard`: the effects that have triggered for the Shields and do not trigger again for the Bases. `event`: the batch in which these fall, 0 as long as there is none.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Blow { pub event: u32, pub heard: Vec<(Obj, Key)> }
/// Says nothing while there is nothing in it, as `AtOnce`.
impl Hash for Blow { fn hash<H: Hasher>(&self, h: &mut H) { if !self.heard.is_empty() { (self.event, &self.heard).hash(h) } } }
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Doomed { pub obj: Obj, pub cause: Cause, pub used: Vec<Key>, pub settled: bool }
/// `by`: who dealt the damage, as long as that player is in the game.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Loser { pub side: SideId, pub by: Option<Player>, pub used: Vec<Key>, pub settled: bool }
/// Damage on its way to a card. `n`: what is left of it after the protections of the cards in `weighed`; `passed`: the effects that have already sent it on.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Hit { pub card: Obj, pub n: i32, pub cause: Cause, pub weighed: Vec<Obj>, pub passed: Vec<u32>, pub settled: bool }

/// One possible answer.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Opt {
    Yes, No, Card(Obj), Num(i32), Player(Player), Mode(usize), Effect(usize),
    /// A card in a hand the player may not look at.
    Hidden(usize),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Why {
    GoFirst, Direction, Redraw, Main, Action, Block, OrderEffects, Burst, May, Target, Look, OrderCards, MakeRoom,
    /// Which of the cards looked at goes on top of the deck.
    OnTop,
    /// The number of EX Resources to use for the cost.
    ExForCost,
    Number, Mode, Replace, Discard, Development,
}
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Ask {
    pub player: Player, pub why: Why, pub options: Vec<Opt>, pub min: usize, pub max: usize, pub picked: Vec<Opt>,
    /// Which card (definition) has the effect behind each `Effect` option, and where that effect stands.
    pub effects: Vec<usize>, pub places: Vec<Place>,
    /// Which card stands behind each `Hidden` option. For nobody's eyes.
    pub hidden: Vec<Obj>,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Outcome { pub winners: Vec<Player> }

/// xoshiro256**, seeded with splitmix64.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Rng([u64; 4]);
impl Rng {
    pub fn new(mut seed: u64) -> Self {
        Rng([0; 4].map(|_: u64| { seed = seed.wrapping_add(0x9e3779b97f4a7c15); mix(seed) }))
    }
    pub fn next(&mut self) -> u64 {
        let s = &mut self.0;
        let out = s[1].wrapping_mul(5).rotate_left(7).wrapping_mul(9);
        let t = s[1] << 17;
        s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t; s[3] = s[3].rotate_left(45);
        out
    }
    /// Uniform below n, without bias.
    pub fn below(&mut self, n: usize) -> usize {
        let (n, zone) = (n as u64, u64::MAX - u64::MAX % n as u64);
        loop { let x = self.next(); if x < zone { return (x % n) as usize } }
    }
    pub fn shuffle<T>(&mut self, v: &mut [T]) { for i in (1..v.len()).rev() { let j = self.below(i + 1); v.swap(i, j) } }
}
fn mix(mut z: u64) -> u64 {
    z = (z ^ z >> 30).wrapping_mul(0xbf58476d1ce4e5b9);
    z = (z ^ z >> 27).wrapping_mul(0x94d049bb133111eb);
    z ^ z >> 31
}
/// Our own hasher, so that hashes do not depend on the standard library's.
struct Mixer(u64);
impl Mixer { fn take(&mut self, x: u64, bytes: usize) { self.0 = mix(self.0 ^ x).wrapping_add(bytes as u64) } }
impl Hasher for Mixer {
    fn finish(&self) -> u64 { mix(self.0) }
    fn write(&mut self, bytes: &[u8]) {
        let mut whole = bytes.chunks_exact(8);
        for c in &mut whole { self.take(u64::from_le_bytes(c.try_into().unwrap()), 8) }
        let c = whole.remainder();
        if !c.is_empty() { let mut b = [0; 8]; b[..c.len()].copy_from_slice(c); self.take(u64::from_le_bytes(b), c.len()) }
    }
    // Numbers without the detour over their bytes; the result is the same.
    fn write_u8(&mut self, x: u8) { self.take(x as u64, 1) }
    fn write_u32(&mut self, x: u32) { self.take(x as u64, 4) }
    fn write_u64(&mut self, x: u64) { self.take(x, 8) }
    fn write_usize(&mut self, x: usize) { self.take(x as u64, 8) }
}

/// Which card has which object number. Numbers are given out in order, so whoever sees one knows how many there were before.
/// Before 1.5.0 nobody may count another player's prepared tokens (`TokenBoxInformation`), so these are numbered apart, from `APART` on, as long as they lie where they were put.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Numbers { list: Vec<Cid>, apart: Vec<Cid> }
const APART: usize = 1 << 31;
impl Numbers {
    pub fn get(&self, i: usize) -> Option<&Cid> { if i < APART { self.list.get(i) } else { self.apart.get(i - APART) } }
    /// How many have been given out in order.
    #[allow(clippy::len_without_is_empty)]
    pub fn len(&self) -> usize { self.list.len() }
    fn next(&mut self, c: Cid) -> Obj { self.list.push(c); Obj(self.list.len() as u32 - 1) }
    fn aside(&mut self, c: Cid) -> Obj { self.apart.push(c); Obj((APART + self.apart.len() - 1) as u32) }
}
impl std::ops::Index<usize> for Numbers { type Output = Cid; fn index(&self, i: usize) -> &Cid { if i < APART { &self.list[i] } else { &self.apart[i - APART] } } }
/// Everything that changes during a game.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Core {
    pub cards: Vec<Card>, pub objs: Numbers,
    pub seats: Vec<Seat>, pub areas: Vec<Area>, pub limbo: Vec<Cid>,
    /// Members of each side, the leader first.
    pub sides: Vec<Vec<Player>>,
    /// Sides still in the game, in turn order.
    pub order: Vec<SideId>,
    pub active: SideId, pub turn: u32, pub step: Step, pub started: bool,
    pub stack: Vec<Task>, pub ctxs: Vec<Ctx>, pub waiting: Vec<Waiting>, pub generation: u32, pub ids: u32,
    pub mods: Vec<Mod>, pub passes: Vec<Passing>, pub guards: Vec<Guard>, pub used: Vec<(Obj, Key)>, pub deeds: Vec<Done>, pub battles: Vec<Battle>, pub snaps: Vec<Snap>, pub saved: Vec<Saved>,
    /// For each battle an effect has begun and that is still going on, the generation of the first effect that can trigger in it. Its battle end step waits for these and not for older ones (8-5-4, OQ-46).
    pub inner: Vec<u32>,
    /// Damage just dealt, and sides just hit with nothing left to protect them; read by rules management at once.
    pub hits: Vec<(Obj, Cause)>, pub beaten: Vec<(SideId, Player)>, pub blow: Blow,
    /// Cards paid for with an EX Resource, cards destroyed, and effects set up, all in this turn.
    pub ex_paid: Vec<Obj>, pub felled: Vec<Obj>, pub standing: Vec<Standing>,
    pub ask: Option<Ask>, pub answer: Option<Vec<Opt>>, pub rng: Rng, pub outcome: Option<Outcome>,
}
/// What something in the state hangs on. A card out of the game hangs on its player.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Tie { Player(Player), Side(SideId), Card(Obj), Effect(u32) }
impl Core {
    /// Everything that hangs on a player, a card or an effect at work and may not outlive them, with the name of the place it stands in.
    /// There is no `..` and no `_` for a whole field or task here: a new one does not compile before somebody has said what it hangs on.
    /// What needs no line, field by field:
    /// - An `Obj` is one life of a card, so whoever asks for one that is over finds nothing (`State::get`): `Mod::on` and `bound`, `Passing`, `Ctx::slots`, `this` and `card`. Only where a
    ///   card is taken for granted does it stand here.
    /// - The player in a `Cause` says who did something, and that stays true when they have left. Who asks for them as a player goes through `State::whom`.
    /// - `Fired::Breach` and `Static::CantAttackSide` name a side as a target. The area of one who is out is empty, and nobody can attack them (`attack_targets`).
    /// - `Stead::saves` can name a side only in an effect of that same side, which is gone with it; `Saved` is cleared by rules management (`manage`).
    pub fn ties(&self) -> Vec<(&'static str, Tie)> {
        use Tie::*;
        let mut out: Vec<(&'static str, Tie)> = vec![];
        let Core {
            // Where cards lie, and what somebody knows of a hand and goes on knowing.
            cards, objs: _, seats: _, areas: _, limbo, sides: _,
            // `active` may be out while the others finish what they have begun in that turn (OQ-14).
            order: _, active: _, turn: _, step: _, started: _,
            stack, ctxs, waiting, generation: _, ids: _, mods, passes, guards,
            // What has happened in this turn has happened, whoever has left since. `battles`: one without its attacker or target ends by itself.
            used: _, deeds: _, battles: _, snaps: _, saved: _, inner: _, hits: _, blow: _, ex_paid: _, felled: _,
            beaten, standing, ask, answer: _, rng: _, outcome: _,
        } = self;
        out.extend(cards.iter().filter(|c| c.zone != Zone::Gone).map(|c| ("a card", Player(c.owner))));
        out.extend(limbo.iter().map(|&c| ("a card at work", Card(cards[c].obj))));
        for x in ctxs { out.extend([("an effect", Player(x.player)), ("an effect", Player(x.by))]); out.extend(x.chosen.map(|p| ("a chosen player", Player(p)))); out.extend(x.hit.map(|s| ("the side that was hit", Side(s)))) }
        let waits = |w: &Waiting| [Some(("a waiting effect", Player(w.player))), w.hit.map(|s| ("the side that was hit", Side(s)))].into_iter().flatten();
        out.extend(waiting.iter().flat_map(waits));
        out.extend(mods.iter().map(|m| ("an effect on a card", Player(m.by))));
        out.extend(passes.iter().map(|m| ("damage passed on", Player(m.by))));
        for g in guards { out.extend([("a guarded area", Player(g.by)), ("a guarded area", Side(g.side))]) }
        out.extend(standing.iter().map(|m| ("an effect for the turn", Player(m.by))));
        for b in beaten { out.extend([("a defeat", Side(b.0)), ("a defeat", Player(b.1))]) }
        if let Some(a) = ask {
            out.push(("a question", Player(a.player)));
            for o in a.options.iter().chain(&a.picked) { match o { Opt::Card(o) => out.push(("an option", Card(*o))), Opt::Player(p) => out.push(("an option", Player(*p))), Opt::Yes | Opt::No | Opt::Num(_) | Opt::Mode(_) | Opt::Effect(_) | Opt::Hidden(_) => {} } }
            out.extend(a.hidden.iter().map(|&o| ("a hidden option", Card(o))));
        }
        for t in stack {
            if let Task::Played { seen: l, .. } = t { out.extend(l.iter().flat_map(waits)) }
            let mut tie = |x| out.push(("a task", x));
            match t {
                Task::Direction | Task::StartingHands | Task::PlaceShields | Task::Bases | Task::Step(_) | Task::Battle(_) | Task::HitBack => {}
                Task::ChooseFirst(p) | Task::HandLimit(p) | Task::DrawOne(p) | Task::Agreed(p) => tie(Player(*p)),
                Task::Redraw(l) => l.iter().for_each(|&p| tie(Player(p))),
                Task::Begin(s) => tie(Side(*s)),
                Task::RedrawTeam(l, _) | Task::AskBlock(l) => l.iter().for_each(|&s| tie(Side(s))),
                Task::Actions { side, passed } => { tie(Side(*side)); passed.iter().for_each(|&s| tie(Side(s))) }
                Task::Blocked(o) | Task::Finish { card: o, .. } | Task::CardDone { card: o, .. } | Task::AfterCommand(o) => tie(Card(*o)),
                Task::Pay { player, .. } | Task::Arrive { player, .. } | Task::Price { player, .. } | Task::DiscardFor { player, .. } | Task::DestroyFor { player, .. } => tie(Player(*player)),
                Task::Played { player, .. } => tie(Player(*player)),
                Task::Part { ctx, .. } | Task::Op { ctx, .. } | Task::End { ctx } | Task::Forget { ctx, .. } => tie(Effect(*ctx)),
                Task::AnyMay { ctx, players, .. } => { tie(Effect(*ctx)); players.iter().for_each(|&p| tie(Player(p))) }
                Task::EachDo { ctx, players, once, .. } => { tie(Effect(*ctx)); players.iter().for_each(|&p| tie(Player(p))); once.fall.iter().for_each(|d| tie(Card(d.obj))) }
                Task::EachChoose { ctx, players, by, .. } => { tie(Effect(*ctx)); players.iter().chain(by).for_each(|&p| tie(Player(p))) }
                // Numbers in `waiting`, which is asked for again after somebody has left.
                Task::Order(l) => l.iter().for_each(|&i| tie(waiting.get(i).map_or(Effect(u32::MAX), |w| Player(w.player)))),
                Task::Resolve(w) | Task::Develop(w) => waits(w).for_each(|w| tie(w.1)),
                Task::ToBottom { groups, .. } => groups.iter().for_each(|g| tie(Player(g.0))),
                Task::Deal { hits, ctx } => { hits.iter().for_each(|h| tie(Card(h.card))); if let Some(x) = ctx { tie(Effect(*x)) } }
                Task::Event { cards, .. } => cards.iter().for_each(|d| tie(Card(d.obj))),
                Task::Defeat { sides, .. } => sides.iter().for_each(|l| { tie(Side(l.side)); if let Some(p) = l.by { tie(Player(p)) } }),
            }
        }
        out
    }
}

impl State {
    /// A table without cards. `defs` must hold the EX Base and EX Resource at the given places.
    pub fn empty(cfg: Config, mut defs: Vec<CardDef>, ex: (usize, usize), seats: usize, seed: u64) -> State {
        let sides: Vec<Vec<Player>> = if cfg.mode == Mode::Team { vec![vec![0, 1], vec![2, 3]] } else { (0..seats).map(|p| vec![p]).collect() };
        let core = Core {
            cards: vec![], objs: Numbers::default(), seats: vec![Seat { told: vec![vec![]; seats], ..Seat::default() }; seats], areas: vec![Area::default(); sides.len()], limbo: vec![],
            order: (0..sides.len()).collect(), sides, active: 0, turn: 0, step: Step::Setup, started: false, stack: vec![], ctxs: vec![],
            waiting: vec![], generation: 0, ids: 0, mods: vec![], passes: vec![], guards: vec![], used: vec![], deeds: vec![], battles: vec![], snaps: vec![], saved: vec![], inner: vec![], hits: vec![], beaten: vec![], blow: Blow::default(), ex_paid: vec![], felled: vec![], standing: vec![],
            ask: None, answer: None, rng: Rng::new(seed), outcome: None,
        };
        let units: Vec<CardDef> = defs.iter().filter_map(CardDef::as_unit).collect();
        defs.extend(units);
        State::with(Game { defs: Arc::new(defs), cfg: Arc::new(cfg), ex, core })
    }
    /// Covers `Core`: everything that changes. The card texts, the configuration and the log are not in it; see `texts`.
    pub fn hash(&self) -> u64 {
        let mut h = Mixer(0);
        // The order of trash and removal area means nothing (4-7-2, 4-9-2).
        if self.seats.iter().all(|s| s.trash.is_sorted_by_key(|&c| self.cards[c].obj) && s.removal.is_sorted_by_key(|&c| self.cards[c].obj)) {
            self.core.hash(&mut h);
        } else {
            let mut core = self.core.clone();
            let cards = core.cards.clone();
            for s in &mut core.seats { s.trash.sort_by_key(|&c| cards[c].obj); s.removal.sort_by_key(|&c| cards[c].obj) }
            core.hash(&mut h);
        }
        h.finish()
    }

    /// A fingerprint of the card texts this game is played with.
    pub fn texts(&self) -> u64 { let mut h = Mixer(2); self.defs.hash(&mut h); h.finish() }

    // ---- who is who
    pub fn def(&self, c: Cid) -> &CardDef { &self.defs[self.cards[c].def] }
    pub fn side(&self, p: Player) -> SideId { self.sides.iter().position(|s| s.contains(&p)).unwrap() }
    pub fn leader(&self, s: SideId) -> Player { self.sides[s][0] }
    pub fn mask(&self, s: SideId) -> Mask { self.sides[s].iter().map(|p| 1 << p).sum() }
    /// Sides in turn order from the given one.
    pub fn from_side(&self, s: SideId) -> Vec<SideId> {
        let i = self.order.iter().position(|&x| x == s).unwrap_or(0);
        self.order[i..].iter().chain(&self.order[..i]).copied().collect()
    }
    /// Players in the order in which simultaneous duties are done: active side first (1-3-4, 12-2-4).
    pub fn players(&self) -> Vec<Player> { self.from_side(self.active).iter().flat_map(|&s| self.sides[s].clone()).collect() }
    pub fn next_side(&self, s: SideId) -> SideId { *self.from_side(s).get(1).unwrap_or(&s) }
    pub fn enemies(&self, p: Player) -> Vec<Player> { let me = self.side(p); self.players().into_iter().filter(|&q| self.side(q) != me).collect() }
    /// A player's Lv. (2-9-4).
    pub fn level(&self, p: Player) -> i32 { self.seats[p].resources.len() as i32 }

    // ---- objects and zones
    pub fn get(&self, o: Obj) -> Option<Cid> { let c = *self.objs.get(o.0 as usize)?; (self.cards[c].obj == o).then_some(c) }
    /// Only if it is still a card on the field.
    pub fn on_field(&self, o: Obj) -> Option<Cid> { self.get(o).filter(|&c| self.cards[c].zone.field()) }
    pub fn obj(&self, c: Cid) -> Obj { self.cards[c].obj }
    pub fn new_obj(&mut self, c: Cid) -> Obj { let o = self.objs.next(c); self.cards[c].obj = o; o }
    pub fn list(&mut self, p: Player, z: Zone) -> &mut Vec<Cid> {
        let s = self.side(p);
        match z {
            Zone::Deck => &mut self.core.seats[p].deck, Zone::ResourceDeck => &mut self.core.seats[p].resource_deck,
            Zone::Resources => &mut self.core.seats[p].resources, Zone::Battle => &mut self.core.seats[p].battle,
            Zone::Removal => &mut self.core.seats[p].removal, Zone::Hand => &mut self.core.seats[p].hand, Zone::Trash => &mut self.core.seats[p].trash,
            Zone::Outside => &mut self.core.seats[p].outside, Zone::Gone => &mut self.core.seats[p].gone,
            Zone::Base => &mut self.core.areas[s].base, Zone::Shields => &mut self.core.areas[s].shields, Zone::Limbo => &mut self.core.limbo,
        }
    }
    /// Makes a card out of nothing: deck cards at setup, tokens from outside the game.
    pub fn create(&mut self, def: usize, owner: Player, zone: Zone) -> Cid {
        assert!(self.defs[def].status == Status::Implemented, "{} is not implemented", self.defs[def].number);
        let c = self.cards.len();
        let turn = self.turn;
        self.cards.push(Card { def, owner, obj: Obj(0), zone, rested: false, damage: 0, pilot: None, unit: None, entered: turn, came: zone, known: 0 });
        self.new_obj(c);
        self.list(owner, zone).push(c);
        c
    }
    /// Lays a token outside the game before it begins.
    pub fn prepare(&mut self, def: usize, owner: Player) {
        assert!(self.cards.iter().all(|k| matches!(k.zone, Zone::Deck | Zone::ResourceDeck | Zone::Outside)), "the game has begun");
        let (c, turn) = (self.cards.len(), self.turn);
        let obj = self.objs.aside(c);
        self.cards.push(Card { def, owner, obj, zone: Zone::Outside, rested: false, damage: 0, pilot: None, unit: None, entered: turn, came: Zone::Outside, known: 0 });
        self.list(owner, Zone::Outside).push(c);
    }
    /// A token with which the game begins (6-2-3, 6-2-4): one of the copies its player has prepared, or a new one if the list has none.
    /// The log says that it comes from outside, since everybody can count what is left there (5-17-4-2).
    pub(crate) fn opening(&mut self, def: usize, owner: Player, zone: Zone) {
        match self.seats[owner].outside.iter().position(|&c| self.cards[c].def == def) {
            Some(i) => {
                let c = self.list(owner, Zone::Outside).remove(i);
                (self.cards[c].zone, self.cards[c].came) = (zone, zone);
                self.new_obj(c);
                self.list(owner, zone).push(c);
            }
            None => { self.create(def, owner, zone); }
        }
        self.log.push(Ev::Move { player: owner, cards: vec![(def, ALL)], from: Zone::Outside, to: zone });
    }
    /// Who can see the face of a card lying there.
    pub fn sees(&self, zone: Zone, c: Cid) -> Mask {
        match zone {
            z if z.public() => ALL,
            // Cards being looked at (OQ-8).
            Zone::Deck => self.cards[c].known,
            // A teammate's hand is open to the team (OQ-16). What others know of it is in `Seat::told`.
            Zone::Hand => self.mask(self.side(self.cards[c].owner)),
            Zone::Outside if self.cfg.rules.new(Switch::TokenBoxInformation) => 1 << self.cards[c].owner,
            _ => 0,
        }
    }
    pub fn with_pilots(&self, cards: &[Cid]) -> Vec<Cid> { cards.iter().flat_map(|&c| [Some(c), self.cards[c].pilot]).flatten().collect() }

    /// Puts back what is printed on a card.
    fn front(&mut self, c: Cid) { let n = &self.def(c).number; let d = self.defs.iter().position(|d| d.number == *n && !d.changed).unwrap(); self.cards[c].def = d }
    /// Moves cards as one event. Every card gets a new object number and loses everything that was on it.
    /// Cards put on top or at the bottom of a pile end up in the given order, the first one highest.
    pub fn shift(&mut self, cards: &[Cid], to: Zone, bottom: bool) -> Vec<Obj> {
        if cards.is_empty() { return vec![] }
        // A Pilot that goes with its Unit is named by the state of that one (`crew`); one that goes alone has its own.
        let snaps: Vec<Option<Snap>> = cards.iter().map(|&c| (matches!(self.cards[c].zone, Zone::Battle | Zone::Base) && self.cards[c].unit.is_none_or(|u| !cards.contains(&u))).then(|| self.snap(c))).collect();
        let first = self.snaps.len();
        self.snaps.extend(snaps.into_iter().flatten());
        let mut out = vec![];
        let mut placed: Vec<(Cid, Player, Zone, Zone, Mask)> = vec![];
        for &c in cards {
            let (def, owner, from) = (self.cards[c].def, self.cards[c].owner, self.cards[c].zone);
            // A Pilot card that was a Unit is a Pilot card again.
            let def = if self.defs[def].changed && !to.field() { self.front(c); self.cards[c].def } else { def };
            // A card shown from the hand is known on its way (`Op::Reveal`).
            let seen = self.sees(from, c) | if from == Zone::Hand { self.cards[c].known } else { 0 };
            // A Pilot leaves its Unit, not a list.
            match self.cards[c].unit { None => self.list(owner, from).retain(|&x| x != c), Some(u) => if self.cards[u].pilot == Some(c) { self.cards[u].pilot = None } }
            // A token that leaves the field leaves the game (5-17-2-5); so does a used EX Resource.
            let to = if self.def(c).token && !to.field() && to != Zone::Gone { Zone::Outside } else { to };
            let turn = self.turn;
            let card = &mut self.cards[c];
            if from != Zone::Limbo { card.came = from }
            (card.zone, card.rested, card.damage, card.pilot, card.unit, card.entered, card.known) = (to, false, 0, None, None, turn, 0);
            if from == Zone::Hand { self.forget(owner, def, to.public() || seen == ALL) }
            if to == Zone::Hand { for v in 0..self.seats.len() { if seen >> v & 1 == 1 { self.tell_hand(owner, v, def) } } }
            let old = self.obj(c);
            out.push(self.new_obj(c));
            let new = self.obj(c);
            for s in &mut self.snaps[first..] { if s.pilot == Some(old) { s.pilot = Some(new) } }
            placed.push((c, owner, from, to, seen | self.sees(to, c)));
        }
        let mut groups: Vec<(Player, Zone, Vec<Cid>)> = vec![];
        for &(c, owner, _, to, _) in &placed {
            match groups.iter_mut().find(|g| g.0 == owner && g.1 == to) { Some(g) => g.2.push(c), None => groups.push((owner, to, vec![c])) }
        }
        for (owner, to, group) in groups {
            let pile = self.list(owner, to);
            if !bottom && matches!(to, Zone::Deck | Zone::ResourceDeck | Zone::Shields) { pile.splice(0..0, group); } else { pile.extend(group) }
        }
        // One line for each owner, place left and place reached.
        for p in 0..self.seats.len() {
            let mut lines: Vec<(Zone, Zone, Vec<(usize, Mask)>)> = vec![];
            for &(c, _, from, to, seen) in placed.iter().filter(|x| x.1 == p) {
                let card = (self.cards[c].def, seen);
                match lines.iter_mut().find(|l| l.0 == from && l.1 == to) { Some(l) => l.2.push(card), None => lines.push((from, to, vec![card])) }
            }
            for (from, to, cards) in lines { self.log.push(Ev::Move { player: p, cards, from, to }) }
        }
        out
    }
    /// The marks on cards that somebody was looking at or was shown go, except on these. Of a hand everybody remembers what they saw.
    /// All marks on the deck of `p` go, also if two effects had put them there. That cannot be: marks are there only while `look` asks its question, and nothing else begins before the answer.
    pub(crate) fn unlook(&mut self, p: Player, keep: &[Obj]) {
        for c in 0..self.cards.len() {
            let k = &self.cards[c];
            if k.owner != p || k.known == 0 || keep.contains(&k.obj) { continue }
            let (known, def, hand) = (std::mem::take(&mut self.cards[c].known), self.cards[c].def, self.cards[c].zone == Zone::Hand);
            if hand { for v in 0..self.seats.len() { if known >> v & 1 == 1 { self.tell_hand(p, v, def) } } }
        }
    }
    /// Viewer `v` learns that a card of this name is in the hand of `p`. Whoever sees that hand anyway needs no note.
    pub fn tell_hand(&mut self, p: Player, v: Player, def: usize) {
        if self.side(p) == self.side(v) { return }
        let l = &mut self.seats[p].told[v];
        let i = l.partition_point(|&d| d <= def);
        l.insert(i, def);
    }
    /// What others still know of a hand after a card has left it. In the open: one card of that name fewer.
    /// Unseen: it may have been any of them, so one of every name.
    fn forget(&mut self, p: Player, def: usize, seen: bool) {
        for l in &mut self.seats[p].told {
            let mut last = None;
            l.retain(|&d| { let drop = last != Some(d) && (!seen || d == def); last = Some(d); !drop });
        }
    }
    fn snap(&self, c: Cid) -> Snap {
        let card = &self.cards[c];
        let keywords = Keyword::ALL.into_iter().map(|k| (k, self.keyword(c, k))).filter(|k| k.1 > 0).collect();
        Snap { obj: self.obj(c), def: card.def, lv: self.def(c).lv.unwrap_or(0), ap: self.ap(c), hp: self.hp_left(c), damage: card.damage, rested: card.rested, linked: self.linked(c), pilot: card.pilot.map(|p| self.obj(p)), keywords, lent: self.lends(c, &|_| true), came: card.came, cause: None, crew: card.pilot.map(|p| (self.obj(p), self.cards[p].def)) }
    }
    /// A card as it does something now, or as it was when it left the field for what it does. For `deeds`; a test may add one there.
    pub fn doer(&self, o: Obj) -> Doer {
        match (self.on_field(o), self.last(o)) {
            (Some(c), _) => Doer { card: o, def: self.cards[c].def, paired: self.cards[c].pilot.is_some(), lent: self.lends(c, &|_| true) },
            (None, Some(s)) => Doer { card: o, def: s.def, paired: s.pilot.is_some(), lent: s.lent.clone() },
            _ => Doer { card: o, def: self.cards[self.objs[o.0 as usize]].def, paired: false, lent: vec![] },
        }
    }
    pub fn last(&self, o: Obj) -> Option<&Snap> { self.snaps.iter().rev().find(|s| s.obj == o) }
    /// Which card (definition) an object is, or was when it left the field: that is what everybody saw. The same card can lie face down by now,
    /// or have another face (`CardDef::changed`), so whatever names a card for the players asks here and not where the card lies.
    pub(crate) fn face(&self, o: Obj) -> usize {
        let left = || self.snaps.iter().rev().find_map(|s| if s.obj == o { Some(s.def) } else { s.crew.filter(|c| c.0 == o).map(|c| c.1) });
        self.get(o).map(|c| self.cards[c].def).or_else(left).unwrap_or_else(|| self.cards[self.objs[o.0 as usize]].def)
    }
    /// The Lv. of a card where it lies now, or the one it had on the field if it has left (OQ-11).
    pub(crate) fn lv(&self, o: Obj) -> Option<i32> { match self.get(o) { Some(c) => Some(self.lv_of(c)), None => self.last(o).map(|s| s.lv) } }

    // ---- computed values
    pub fn pilot_of(&self, c: Cid) -> Option<&CardDef> { self.cards[c].pilot.map(|p| self.def(p)) }
    fn pilot_fits(&self, pilot: Cid, filters: &[Filter]) -> bool {
        let Some((names, traits, ..)) = self.def(pilot).as_pilot() else { return false };
        filters.iter().all(|f| match f {
            Filter::Trait(t) => t.iter().any(|t| traits.contains(t)),
            Filter::Name(n) => names.contains(n),
            Filter::NameHas(n) => names.iter().any(|x| x.contains(n.as_str())),
            Filter::Colour(k) => self.def(pilot).colour == Some(*k),
            Filter::LvMax(n) => self.def(pilot).lv.unwrap_or(0) <= *n, Filter::LvMin(n) => self.def(pilot).lv.unwrap_or(0) >= *n,
            Filter::Not(f) => !self.pilot_fits(pilot, std::slice::from_ref(f)),
            Filter::Is(_) | Filter::Terrain(_) | Filter::CostMax(_) | Filter::HpMax(_) | Filter::HpMin(_) | Filter::ApMax(_) | Filter::ApMin(_) | Filter::Rested | Filter::Active | Filter::Damaged | Filter::Token | Filter::Other
            | Filter::Battling | Filter::BattlingYours | Filter::BattlingThis | Filter::BattlingA(..) | Filter::Paired | Filter::Linked | Filter::PairedCommand | Filter::PilotIs(_) | Filter::PilotOn(_) | Filter::Has(_)
            | Filter::AnyKeyword | Filter::HasOn(_) | Filter::LinksTo(_) | Filter::LvMaxThis | Filter::LvUpTo(_) | Filter::ApUpTo(_) | Filter::OneOf(_) | Filter::AllOf(_) | Filter::HighestLv(_) | Filter::LowestLv(_)
            | Filter::LowestLvOfAll(_) | Filter::LowestHp(_) | Filter::MostUnits | Filter::Attacked => unreachable!("a quality no Pilot is asked for: the loader refuses it"),
        })
    }
    /// A Unit whose Pilot meets its link condition (3-2-6-2).
    pub fn linked(&self, c: Cid) -> bool {
        self.pilot_of(c).is_some_and(|p| self.def(c).links_with(p, self.cfg.rules.new(Switch::LinkPartialName)))
    }
    pub fn needs_met(&self, c: Cid, a: &Ability) -> bool {
        a.needs.iter().all(|n| match n {
            Need::Paired(f) => self.cards[c].pilot.is_some_and(|p| self.pilot_fits(p, f)),
            Need::Linked => self.linked(c),
            Need::Attacking => self.battles.iter().any(|b| b.attacker == self.obj(c)),
        })
    }
    /// Whether an effect on the field is there at all: its During Pair or During Link, and the condition of a constant effect.
    pub fn works(&self, c: Cid, a: &Ability) -> bool {
        self.needs_met(c, a) && a.cond.as_ref().is_none_or(|k| { let o = self.obj(c); self.holds(&Ctx::new(self.cards[c].owner, o, o, Source::Ability), k) })
    }
    /// The cards a constant effect of `x` applies to.
    fn reach(&self, x: Cid, what: &What) -> Vec<Cid> {
        match what { What::This => vec![x], What::All(sel) => self.field().into_iter().filter(|&c| self.fits(c, sel, self.cards[x].owner, Some(self.obj(x)))).collect(), _ => vec![] }
    }
    /// Every effect on the field with the card that has it: printed, from the Pilot below, given for a time, and given by other
    /// effects, which may give effects in turn. Cards in the order of `field`, the effects of one card in this order.
    pub fn board(&self) -> Vec<(Cid, Key, &Ability)> { self.laid().list.iter().map(|e| (e.card, e.key, self.text(e))).collect() }
    /// The text of an effect on the field.
    pub(crate) fn text(&self, e: &Effect) -> &Ability {
        fn inner(s: &Static) -> &Ability { if let Static::Has(a) = s { a } else { unreachable!("only `lay` makes these") } }
        let mut a = match e.root { Root::Def(d, i) => &self.defs[d].abilities[i], Root::Mod(i) => inner(&self.mods[i].what) };
        for &i in &e.path { let When::Always(_, s) = &a.on else { unreachable!("only `lay` makes these") }; a = inner(&s[i]) }
        a
    }
    /// Works out the board; `laid` keeps it.
    pub(crate) fn lay(&self, field: &[Cid]) -> Vec<Effect> {
        let mut all: Vec<Effect> = Vec::with_capacity(32);
        for &c in field {
            let (d, o) = (self.cards[c].def, self.obj(c));
            all.extend(self.defs[d].abilities.iter().enumerate().filter(|(_, a)| a.from.is_none() && a.on != When::Burst).map(|(i, a)| Effect::new(c, Key::Printed(o, i), Root::Def(d, i), vec![], a)));
            if let Some(p) = self.cards[c].pilot {
                // Text below the Pilot's name goes to the Unit (3-3-9-2); text that names another place does not work from the battle area.
                let (d, o) = (self.cards[p].def, self.obj(p));
                all.extend(self.defs[d].abilities.iter().enumerate().filter(|(_, a)| a.below && a.from.is_none()).map(|(i, a)| Effect::new(c, Key::Printed(o, i), Root::Def(d, i), vec![], a)));
            }
            all.extend(self.mods.iter().enumerate().filter(|(_, m)| m.on == o).filter_map(|(i, m)| if let Static::Has(a) = &m.what { Some(Effect::new(c, Key::Given(m.id), Root::Mod(i), vec![], a)) } else { None }));
        }
        let own = all.len();
        let mut i = 0;
        while let Some(e) = all.get(i) {
            i += 1;
            let When::Always(what, s) = &self.text(e).on else { continue };
            if !s.iter().any(|s| matches!(s, Static::Has(_))) || !self.runs(e) { continue }
            let (x, key, root, path) = (e.card, e.key, e.root, e.path.clone());
            for c in self.reach(x, what) {
                for (j, s) in s.iter().enumerate() { if let Static::Has(a) = s { all.push(Effect::new(c, key.inner(self.obj(x), j), root, [&path[..], &[j]].concat(), a)) } }
            }
        }
        if all.len() > own { all.sort_by_key(|e| field.iter().position(|&c| c == e.card)) }
        all
    }
    /// Every constant and timed effect that applies to a card on the field.
    pub fn statics(&self, c: Cid) -> Vec<Static> { self.applied(c, ALL_VALUES).iter().map(|x| x.0.clone()).collect() }
    /// Those up to a rank, each with the player whose effect it is. A condition reads only values of a lower rank than what it
    /// governs, and the loader sees to that. So working out one value never asks for the same value again.
    pub(crate) fn applied(&self, c: Cid, rank: u8) -> Cow<'_, [(Static, Player)]> { self.values(c, rank).map_or_else(|| Cow::Owned(self.work_out(c, rank)), |l| Cow::Borrowed(&l[..])) }
    /// The same worked out; `values` keeps it.
    pub(crate) fn work_out(&self, c: Cid, rank: u8) -> Vec<(Static, Player)> {
        let (o, owner) = (self.obj(c), self.cards[c].owner);
        let wanted = |s: &Static| s.rank() <= rank && !matches!(s, Static::Has(_));
        let mut out: Vec<(Static, Player)> = self.def(c).keywords.iter().map(|&(k, n)| (Static::Kw(k, n), owner)).filter(|s| wanted(&s.0)).collect();
        out.extend(self.mods.iter().filter(|m| m.on == o && wanted(&m.what) && !matches!(m.what, Static::MustBeAttackedBy(_))).map(|m| (m.what.clone(), m.by)));
        for e in self.laid().list.iter().filter(|e| e.always) {
            let (x, a) = (e.card, self.text(e));
            let When::Always(what, s) = &a.on else { continue };
            // One that works once per turn is read by `single` alone.
            if a.once || !s.iter().any(wanted) { continue }
            let hit = match what { What::This => x == c, What::All(sel) => self.fits(c, sel, self.cards[x].owner, Some(self.obj(x))), _ => false };
            if hit && self.runs(e) {
                let by = Ctx::new(self.cards[x].owner, self.obj(x), self.obj(x), Source::Ability);
                out.extend(s.iter().filter(|s| wanted(s)).filter_map(|s| self.fixed(&by, s)).map(|s| (s, by.player)));
            }
        }
        out
    }
    /// The constant effects that apply to a card once per turn and have not been used in this one.
    pub(crate) fn single(&self, c: Cid) -> Vec<(Obj, Key, Vec<Static>)> {
        self.laid().list.iter().filter(|e| e.always).filter_map(|e| {
            let (x, a) = (e.card, self.text(e));
            let When::Always(what, s) = &a.on else { return None };
            let (o, owner) = (self.obj(x), self.cards[x].owner);
            if !a.once || self.used.contains(&(o, e.key)) || !self.runs(e) { return None }
            let hit = match what { What::This => x == c, What::All(sel) => self.fits(c, sel, owner, Some(o)), _ => false };
            let by = Ctx::new(owner, o, o, Source::Ability);
            hit.then(|| (o, e.key, s.iter().filter_map(|s| self.fixed(&by, s)).collect()))
        }).collect()
    }
    /// A constant or timed effect with its numbers worked out, as the card or the instruction that gives it sees them; `None` if it comes to nothing.
    pub(crate) fn fixed(&self, x: &Ctx, s: &Static) -> Option<Static> {
        Some(match s {
            Static::ApBy(k, n) => match k * self.number(x, n).max(0) { 0 => return None, n => Static::Ap(n) },
            Static::KwBy(k, n) => match self.number(x, n) { n if n > 0 => Static::Kw(*k, n), _ => return None },
            // Whoever has the words does not know the Unit that gives them, so what is said about that one is settled here (Q536).
            Static::NoBattleDamageFrom(l) => Static::NoBattleDamageFrom(self.settle(x, l)),
            Static::NoEffectDamageFrom(l) => Static::NoEffectDamageFrom(self.settle(x, l)),
            Static::Reduce(n, Damage::EnemyBattle(l)) => Static::Reduce(*n, Damage::EnemyBattle(self.settle(x, l))),
            Static::CantAttackHit => Static::CantAttackSide(x.hit?),
            s => s.clone(),
        })
    }
    /// Filters whose border is a number, or the Lv. of the effect's own Unit, with that number put in.
    pub(crate) fn settle(&self, x: &Ctx, l: &[Filter]) -> Vec<Filter> {
        l.iter().map(|f| match f {
            Filter::LvUpTo(n) => Filter::LvMax(self.number(x, n)), Filter::ApUpTo(n) => Filter::ApMax(self.number(x, n)),
            Filter::LvMaxThis => Filter::LvMax(self.lv(x.this).unwrap_or(-1)),
            Filter::OneOf(l) => Filter::OneOf(self.settle(x, l)), Filter::AllOf(l) => Filter::AllOf(self.settle(x, l)),
            Filter::Not(f) => Filter::Not(Box::new(self.settle(x, std::slice::from_ref(f)).remove(0))),
            f => f.clone(),
        }).collect()
    }
    /// The same for a selector of an instruction, which may speak of a card chosen before.
    pub(crate) fn settled(&self, x: &Ctx, sel: &Sel) -> Sel { Sel(sel.0, sel.1, self.settle(x, &sel.2)) }
    /// All effects of a card on the field.
    pub fn abilities(&self, c: Cid) -> Vec<(Key, Ability)> { self.laid().list.iter().filter(|e| e.card == c).map(|e| (e.key, self.text(e).clone())).collect() }
    /// Units and Bases of everybody still in the game.
    pub fn field(&self) -> Vec<Cid> {
        let mut all = Vec::with_capacity(16);
        for &s in &self.order { for &p in &self.sides[s] { all.extend(&self.seats[p].battle) } all.extend(&self.areas[s].base) }
        all
    }
    /// AP. The changes are added up before a negative result counts as zero (1-3-6).
    pub fn ap(&self, c: Cid) -> i32 {
        let pilot = self.pilot_of(c).and_then(|p| p.as_pilot()).map_or(0, |p| p.2);
        let all = self.applied(c, AP);
        // Read with every other change, so it covers what an enemy effect took away before it was there (SO-7).
        let safe = all.iter().any(|s| s.0 == Static::ApNotReducedByEnemies);
        let mine = self.side(self.cards[c].owner);
        let sum: i32 = all.iter().map(|(s, by)| if let Static::Ap(n) = s { if *n < 0 && safe && self.side(*by) != mine { 0 } else { *n } } else { 0 }).sum();
        (self.def(c).ap + pilot + sum).max(0)
    }
    pub fn hp(&self, c: Cid) -> i32 {
        let pilot = self.pilot_of(c).and_then(|p| p.as_pilot()).map_or(0, |p| p.3);
        let sum: i32 = self.applied(c, HP).iter().map(|s| if let Static::Hp(n) = s.0 { n } else { 0 }).sum();
        self.def(c).hp + pilot + sum
    }
    pub fn hp_left(&self, c: Cid) -> i32 { self.hp(c) - self.cards[c].damage }
    /// The number behind a keyword: sums for Repair, Breach and Support, at most 1 for the others, 0 without it.
    pub fn keyword(&self, c: Cid, k: Keyword) -> i32 { keyword(self.applied(c, k.rank()).iter().map(|x| &x.0), k) }
    pub fn has(&self, c: Cid, s: &Static) -> bool { self.applied(c, ALL_VALUES).iter().any(|x| x.0 == *s) }

    /// Whether a card meets a selector, read from the player whose effect it is. `this` is the effect's own card, also after it has left.
    pub(crate) fn fits_side(&self, side: Side, c: Cid, by: Player) -> bool {
        let owner = self.cards[c].owner;
        match side {
            Side::Your => owner == by, Side::Friendly => self.side(owner) == self.side(by), Side::Enemy => self.side(owner) != self.side(by), Side::Any => true, Side::Others => owner != by,
        }
    }
    pub fn fits(&self, c: Cid, sel: &Sel, by: Player, this: Option<Obj>) -> bool {
        let side = self.fits_side(sel.0, c, by);
        let zone = self.cards[c].zone;
        let place = match sel.1 {
            At::Battle => zone == Zone::Battle && self.cards[c].unit.is_none(), At::Pilots => zone == Zone::Battle && self.cards[c].unit.is_some(), At::Base => zone == Zone::Base, At::Resources => zone == Zone::Resources,
            At::Field => zone.field() && self.cards[c].unit.is_none(), At::Trash => zone == Zone::Trash, At::Hand => zone == Zone::Hand,
            At::Battled => false,
        };
        side && place && sel.2.iter().all(|f| self.passes(c, f, by, this))
    }
    /// Whom a card is battling; a Unit attacking a player is battling too (5-22-1). While an effect has two others battle inside an attack, the attack goes on (OQ-23).
    fn foes(&self, o: Obj) -> impl Iterator<Item = Target> + '_ {
        self.battles.iter().filter_map(move |b| if b.target == Target::Unit(o) { Some(Target::Unit(b.attacker)) } else if b.attacker == o { Some(b.target) } else { None })
    }
    /// The Units among them.
    pub(crate) fn foe_units(&self, o: Obj) -> impl Iterator<Item = Cid> + '_ { self.foes(o).filter_map(|t| if let Target::Unit(o) = t { self.on_field(o) } else { None }) }
    pub fn passes(&self, c: Cid, f: &Filter, by: Player, this: Option<Obj>) -> bool {
        let (d, card) = (self.def(c), &self.cards[c]);
        match f {
            Filter::Is(_) | Filter::Colour(_) | Filter::Name(_) | Filter::NameHas(_) | Filter::Terrain(_) | Filter::CostMax(_) | Filter::LinksTo(_) | Filter::Token => printed(d, f),
            Filter::Trait(t) => t.iter().any(|t| d.bears(t)) || !self.lends(c, &|n| t.iter().any(|t| t == n)).is_empty(),
            Filter::LvMax(n) => self.lv_of(c) <= *n, Filter::LvMin(n) => self.lv_of(c) >= *n,
            Filter::HpMax(n) => self.hp_left(c) <= *n, Filter::ApMax(n) => self.ap(c) <= *n,
            Filter::Rested => card.rested, Filter::Active => !card.rested, Filter::Damaged => card.damage > 0,
            Filter::Other => this != Some(card.obj),
            Filter::Battling => self.foes(card.obj).next().is_some(),
            Filter::BattlingYours => self.foe_units(card.obj).any(|x| self.cards[x].owner == by),
            Filter::Paired => card.pilot.is_some(), Filter::Linked => self.linked(c),
            Filter::PairedCommand => self.pilot_of(c).is_some_and(|p| p.kind == Kind::Command),
            Filter::Has(k) => self.keyword(c, *k) > 0,
            Filter::ApMin(n) => self.ap(c) >= *n, Filter::HpMin(n) => self.hp_left(c) >= *n,
            // A Pilot does not change the Lv. of its Unit (Q148).
            Filter::LvMaxThis => this.and_then(|o| self.lv(o)).is_some_and(|n| self.lv_of(c) <= n),
            Filter::OneOf(l) => l.iter().any(|f| self.passes(c, f, by, this)),
            Filter::AllOf(l) => l.iter().all(|f| self.passes(c, f, by, this)),
            Filter::Not(f) => !self.passes(c, f, by, this),
            Filter::PilotIs(l) => card.pilot.is_some_and(|p| self.pilot_fits(p, l)),
            Filter::BattlingThis => self.foe_units(card.obj).any(|x| Some(self.obj(x)) == this),
            Filter::BattlingA(side, l) => self.foe_units(card.obj).any(|x| self.fits(x, &Sel(*side, At::Battle, l.clone()), by, this)),
            Filter::LowestLvOfAll(l) => self.beside(c, l, by, this).into_iter().all(|u| self.def(u).lv.unwrap_or(0) >= d.lv.unwrap_or(0)),
            Filter::HighestLv(l) => self.beside(c, l, by, this).into_iter().all(|u| self.def(u).lv.unwrap_or(0) <= d.lv.unwrap_or(0)),
            Filter::LowestHp(l) => self.beside(c, l, by, this).into_iter().all(|u| self.hp_left(u) >= self.hp_left(c)),
            Filter::HasOn(on) => card.zone.field() && self.laid().list.iter().filter(|e| e.card == c).map(|e| self.text(e)).any(|a| matches!(&a.on, When::On(o, Subject::This) if o == on) && self.needs_met(c, a)),
            Filter::AnyKeyword => d.has_development() || Keyword::ALL.into_iter().any(|k| self.keyword(c, k) > 0),
            Filter::PilotOn(l) => card.unit.is_some_and(|u| l.iter().all(|f| self.passes(u, f, by, this))),
            Filter::LvUpTo(n) => self.lv_of(c) <= self.number(&self.asks(by, this), n),
            Filter::ApUpTo(n) => self.ap(c) <= self.number(&self.asks(by, this), n),
            Filter::MostUnits => { let n = self.seats[card.owner].battle.len(); self.enemies(by).into_iter().all(|q| self.seats[q].battle.len() <= n) }
            Filter::Attacked => self.battles.iter().any(|b| !b.by_effect && b.target == Target::Unit(card.obj)),
            Filter::LowestLv(l) => self.seats[self.cards[c].owner].battle.iter().filter(|&&u| l.iter().all(|f| self.passes(u, f, by, this))).all(|&u| self.def(u).lv.unwrap_or(0) >= d.lv.unwrap_or(0)),
        }
    }
    /// The same for a card an effect speaks of whether it is still on the field or not. What can change there is read from its last state if it has
    /// left (OQ-11), for where it lies now it may have another Lv. or no Pilot. What only the field can answer is no longer true of it.
    pub(crate) fn passed(&self, o: Obj, f: &Filter, by: Player, this: Option<Obj>) -> bool {
        let Some(s) = self.last(o).filter(|_| self.on_field(o).is_none()) else { return self.passes(self.objs[o.0 as usize], f, by, this) };
        let d = &self.defs[s.def];
        match f {
            Filter::Is(_) | Filter::Colour(_) | Filter::Name(_) | Filter::NameHas(_) | Filter::Terrain(_) | Filter::CostMax(_) | Filter::LinksTo(_) | Filter::Token => printed(d, f),
            Filter::Trait(t) => t.iter().any(|t| d.bears(t) || s.lent.contains(t)),
            Filter::LvMax(n) => s.lv <= *n, Filter::LvMin(n) => s.lv >= *n, Filter::LvMaxThis => this.and_then(|o| self.lv(o)).is_some_and(|n| s.lv <= n),
            Filter::ApMax(n) => s.ap <= *n, Filter::ApMin(n) => s.ap >= *n, Filter::HpMax(n) => s.hp <= *n, Filter::HpMin(n) => s.hp >= *n,
            Filter::LvUpTo(n) => s.lv <= self.number(&self.asks(by, this), n), Filter::ApUpTo(n) => s.ap <= self.number(&self.asks(by, this), n),
            Filter::Rested => s.rested, Filter::Active => !s.rested, Filter::Damaged => s.damage > 0, Filter::Other => this != Some(o),
            Filter::Paired => s.pilot.is_some(), Filter::Linked => s.linked,
            Filter::PairedCommand => s.pilot.is_some_and(|p| self.def(self.objs[p.0 as usize]).kind == Kind::Command),
            Filter::PilotIs(l) => s.pilot.is_some_and(|p| self.pilot_fits(self.objs[p.0 as usize], l)),
            Filter::Has(k) => s.keyword(*k) > 0, Filter::AnyKeyword => d.has_development() || !s.keywords.is_empty(),
            Filter::OneOf(l) => l.iter().any(|f| self.passed(o, f, by, this)), Filter::AllOf(l) => l.iter().all(|f| self.passed(o, f, by, this)), Filter::Not(f) => !self.passed(o, f, by, this),
            Filter::Battling | Filter::BattlingYours | Filter::BattlingThis | Filter::BattlingA(..) | Filter::Attacked | Filter::HasOn(_) | Filter::PilotOn(_) | Filter::MostUnits
                | Filter::LowestLv(_) | Filter::LowestLvOfAll(_) | Filter::HighestLv(_) | Filter::LowestHp(_) => false,
        }
    }
    fn asks(&self, by: Player, this: Option<Obj>) -> Ctx { let o = this.unwrap_or(Obj(u32::MAX)); Ctx::new(by, o, o, Source::Ability) }
    /// What a card in the hand or the trash says there about its Lv. and cost.
    pub(crate) fn prices(&self, c: Cid) -> Vec<&Static> {
        let (d, place) = (self.def(c), match self.cards[c].zone { Zone::Hand => At::Hand, Zone::Trash => At::Trash, _ => return vec![] });
        let x = Ctx::new(self.cards[c].owner, self.obj(c), self.obj(c), Source::Ability);
        d.abilities.iter().filter(|a| a.from == Some(place) && a.cond.as_ref().is_none_or(|k| self.holds(&x, k)))
            .flat_map(|a| if let When::Always(_, s) = &a.on { &s[..] } else { &[] }).filter(|s| s.prices()).collect()
    }
    fn times(&self, c: Cid, k: i32, n: &Num) -> i32 { k * self.number(&Ctx::new(self.cards[c].owner, self.obj(c), self.obj(c), Source::Ability), n).max(0) }
    /// The Lv. of a card where it lies now.
    pub fn lv_of(&self, c: Cid) -> i32 {
        let d = self.def(c);
        let change: i32 = if d.abilities.iter().all(|a| a.from.is_none()) { 0 } else { self.prices(c).into_iter().map(|s| match s { Static::Lv(n) => *n, Static::LvBy(k, n) => self.times(c, *k, n), _ => 0 }).sum() };
        (d.lv.unwrap_or(0) + change).max(0)
    }
    /// Lv. and cost with which a card is played or deployed from where it lies, as a Pilot under that Unit.
    pub fn price_of(&self, c: Cid, on: Option<Cid>) -> (i32, i32) {
        let (d, l) = (self.def(c), self.prices(c));
        let under = |f: &[Filter]| on.is_some_and(|u| f.iter().all(|f| self.passes(u, f, self.cards[c].owner, None)));
        let as_if = l.iter().find_map(|s| match s { Static::PlayAs(n) => Some(*n), Static::CostOnIs(f, n) if under(f) => Some(*n), _ => None });
        if let Some(n) = as_if { return (if l.iter().any(|s| matches!(s, Static::PlayAs(_))) { n } else { self.lv_of(c) }, n) }
        let change: i32 = l.iter().map(|s| match s { Static::Cost(n) => *n, Static::CostBy(k, n) => self.times(c, *k, n), Static::CostOn(f, n) if under(f) => *n, _ => 0 }).sum();
        (self.lv_of(c), (d.cost.unwrap_or(0) + change).max(0))
    }
    /// Whether something of this kind has happened in this turn, as the player sees it.
    pub(crate) fn has_happened(&self, x: &Ctx, d: &Deed) -> bool {
        let (p, s) = (x.player, self.side(x.player));
        let fits = |o: &Doer, l: &[Filter]| l.iter().all(|f| self.fitted(o, f, x));
        if let Deed::Paid(n, l) = d { return self.deeds.iter().map(|e| match e { Done::Paid(q, o, k) if *q == p && fits(o, l) => *k, _ => 0 }).sum::<i32>() >= *n }
        self.deeds.iter().any(|e| match (d, e) {
            (Deed::EnemyDiscarded, Done::Discarded(by, side)) => *by == p && *side != s,
            (Deed::Command(l), Done::Command(by, o)) => *by == p && fits(o, l),
            (Deed::Lost(l), Done::Lost(by, o, whose)) => *by == p && *whose == p && fits(o, l),
            (Deed::Beat(l), Done::Beat(by, o, side)) => self.side(*by) == s && *side != s && fits(o, l),
            (Deed::Drew, Done::Drew(by)) | (Deed::ReadiedResource, Done::Readied(by)) => *by == p,
            (Deed::EnemyAttacked, Done::Attacked(side)) => *side != s,
            (Deed::Deployed(l), Done::Deployed(by, o)) => *by == p && fits(o, l),
            _ => false,
        })
    }
    /// A filter on a card as it was when it did something: what is printed on it, whether it had a Pilot, and the traits it had been given.
    fn fitted(&self, o: &Doer, f: &Filter, x: &Ctx) -> bool {
        let d = &self.defs[o.def];
        match f {
            Filter::Paired => o.paired, Filter::Other => o.card != x.this,
            Filter::Trait(t) => t.iter().any(|t| d.bears(t) || o.lent.contains(t)),
            Filter::Not(f) => !self.fitted(o, f, x),
            Filter::OneOf(l) => l.iter().any(|f| self.fitted(o, f, x)), Filter::AllOf(l) => l.iter().all(|f| self.fitted(o, f, x)),
            Filter::LvMax(n) => d.lv.unwrap_or(0) <= *n, Filter::LvMin(n) => d.lv.unwrap_or(0) >= *n,
            // The loader lets no other quality through.
            f => printed(d, f),
        }
    }
    /// The Units on the same side of the table, seen from a player, that fit.
    fn beside(&self, c: Cid, l: &[Filter], by: Player, this: Option<Obj>) -> Vec<Cid> {
        let own = |c: Cid| self.side(self.cards[c].owner) == self.side(by);
        self.field().into_iter().filter(|&u| self.cards[u].zone == Zone::Battle && own(u) == own(c) && l.iter().all(|f| self.passes(u, f, by, this))).collect()
    }
    /// The traits among those wanted that constant effects give this Unit. Such an effect asks for no traits itself (check.rs), so this ends.
    fn lends(&self, c: Cid, want: &dyn Fn(&str) -> bool) -> Vec<String> {
        let mut out: Vec<String> = vec![];
        if self.cards[c].zone != Zone::Battle || self.cards[c].unit.is_some() { return out }
        for &(x, d, i) in self.givers() {
            let a = &self.defs[d].abilities[i];
            let When::Always(w, s) = &a.on else { continue };
            for n in s.iter().filter_map(|s| if let Static::Trait(n) = s { Some(n) } else { None }) {
                if want(n) && !out.contains(n) && self.needs_met(x, a) && self.reach(x, w).contains(&c) { out.push(n.clone()) }
            }
        }
        out
    }
    /// Works out `givers`.
    pub(crate) fn trait_givers(&self) -> Vec<(Cid, usize, usize)> {
        let gives = |a: &Ability| matches!(&a.on, When::Always(_, s) if s.iter().any(|s| matches!(s, Static::Trait(_))));
        let of = |c: Cid, x: Cid| { let d = self.cards[c].def; self.defs[d].abilities.iter().enumerate().filter(move |(_, a)| gives(a) && (c == x || a.below)).map(move |(i, _)| (x, d, i)) };
        self.field().into_iter().flat_map(|x| of(x, x).chain(self.cards[x].pilot.into_iter().flat_map(move |p| of(p, x)))).collect()
    }
    /// Cards that meet a selector, in the order of players and zones.
    pub fn find(&self, sel: &Sel, by: Player, this: Option<Obj>) -> Vec<Cid> {
        let mut all: Vec<Cid> = vec![];
        let mut order = self.players();
        let mine = self.side(by);
        order.sort_by_key(|&p| (p != by, self.side(p) != mine));
        for &p in &order {
            let s = &self.seats[p];
            match sel.1 {
                At::Battle => all.extend(&s.battle), At::Resources => all.extend(&s.resources), At::Trash => all.extend(&s.trash), At::Hand => all.extend(&s.hand),
                At::Pilots => all.extend(s.battle.iter().filter_map(|&u| self.cards[u].pilot)),
                At::Base | At::Battled => {} At::Field => { all.extend(&s.battle); all.extend(&s.resources) }
            }
        }
        if matches!(sel.1, At::Base | At::Field) { for &s in &self.order { all.extend(&self.areas[s].base) } }
        all.retain(|&c| self.fits(c, sel, by, this));
        all
    }
}

/// The filters that ask only for what is printed on a card.
fn printed(d: &CardDef, f: &Filter) -> bool {
    match f {
        Filter::Is(k) => d.kind == *k, Filter::Colour(k) => d.colour == Some(*k),
        Filter::Name(n) => d.names.contains(n), Filter::NameHas(n) => d.names.iter().any(|x| x.contains(n.as_str())),
        Filter::Terrain(t) => d.terrain.contains(t), Filter::CostMax(n) => d.cost.unwrap_or(0) <= *n,
        Filter::LinksTo(n) => d.link.contains(&Link::Name(n.clone())), Filter::Token => d.token,
        Filter::Trait(_) | Filter::LvMax(_) | Filter::LvMin(_) | Filter::LvUpTo(_) | Filter::LvMaxThis | Filter::HpMax(_) | Filter::HpMin(_) | Filter::ApMax(_) | Filter::ApMin(_) | Filter::ApUpTo(_) | Filter::Rested | Filter::Active
        | Filter::Damaged | Filter::Other | Filter::Battling | Filter::BattlingYours | Filter::BattlingThis | Filter::BattlingA(..) | Filter::Paired | Filter::Linked | Filter::PairedCommand | Filter::PilotIs(_)
        | Filter::PilotOn(_) | Filter::Has(_) | Filter::AnyKeyword | Filter::HasOn(_) | Filter::OneOf(_) | Filter::AllOf(_) | Filter::Not(_) | Filter::HighestLv(_) | Filter::LowestLv(_) | Filter::LowestLvOfAll(_)
        | Filter::LowestHp(_) | Filter::MostUnits | Filter::Attacked => unreachable!("not printed on a card: answered before, or refused by the loader"),
    }
}
pub fn keyword<'a>(statics: impl Iterator<Item = &'a Static>, k: Keyword) -> i32 {
    let sum: i32 = statics.map(|s| match s { Static::Kw(x, n) if *x == k => (*n).max(1), _ => 0 }).sum();
    if matches!(k, Keyword::Repair | Keyword::Breach | Keyword::Support) { sum } else { sum.min(1) }
}
