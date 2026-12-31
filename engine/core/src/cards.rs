//! Card definitions and the effect language. A card is data; the core interprets it (effects.rs).
use serde::{de::Error as _, Deserialize, Deserializer, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::hash::{Hash, Hasher};

/// Dates are ISO text ("2026-12-24"), which sorts correctly.
pub type Date = String;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Kind { Unit, Pilot, Command, Base, Resource }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Colour { Blue, Green, Red, White, Purple }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Keyword { Repair, Breach, Support, Blocker, FirstStrike, HighManeuver, Suppression }

/// Seen from the player whose effect it is.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Side { Your, Friendly, Enemy, Any, /// Everybody but the player, a teammate included.
    Others }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Who {
    You,
    /// Every enemy player, not one of them (12-2-6).
    Enemy,
    Each,
    /// The players of the side whose card the event hit; only under `Destroys`.
    Hit,
    /// The one picked with `ChoosePlayer`.
    Chosen,
    /// The player whose card has destroyed this one; that player and you, the active one first (12-2-4).
    Killer, YouAndKiller,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum At {
    /// Units in the battle area.
    Battle,
    /// Pilots under Units.
    Pilots,
    Base, Resources, Field, Trash, Hand,
    /// The Base, or without one the top Shield, that this Unit is battling (OQ-28). Only for `Choose`.
    Battled,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Filter {
    Is(Kind), Colour(Colour), Trait(Vec<String>), Name(String), NameHas(String), Terrain(String),
    LvMax(i32), LvMin(i32), CostMax(i32), HpMax(i32), ApMax(i32), Rested, Active, Damaged, Token, Other,
    /// Attacker or target of a battle that is going on; the second form wants one of your Units on the other side.
    Battling, BattlingYours,
    Paired, Linked, PairedCommand, Has(Keyword),
    ApMin(i32), HpMin(i32),
    /// Its Lv. is not above that of this Unit.
    LvMaxThis,
    /// At least one of these.
    OneOf(Vec<Filter>),
    /// Among the Units of its player that fit these none has a lower Lv.
    LowestLv(Vec<Filter>),
    /// Everything but this; every one of these, for use inside `OneOf`.
    Not(Box<Filter>), AllOf(Vec<Filter>),
    /// Its Pilot fits, a Command card used as one too.
    PilotIs(Vec<Filter>),
    /// It battles this Unit; it battles a Unit of that side that fits.
    BattlingThis, BattlingA(Side, Vec<Filter>),
    /// Its Lv. or its AP is not above the number.
    LvUpTo(Num), ApUpTo(Num),
    /// No enemy player has more Units than the player it belongs to.
    MostUnits,
    /// It is the target of an attack that is going on.
    Attacked,
    /// Its link condition asks for a Pilot of that name.
    LinksTo(String),
    /// Among all Units on its side of the table that fit these none has a higher Lv.; none has less HP left. Several may share it (Q206).
    HighestLv(Vec<Filter>), LowestHp(Vec<Filter>),
    /// The lowest Lv. among all Units on that side of the table that fit; `LowestLv` looks at each player alone.
    LowestLvOfAll(Vec<Filter>),
    /// It has an effect with this mark (only [Destroyed]: no card asks for another one) right now: printed on it or its Pilot, or given; not while a During Pair or During Link fails (Q222).
    HasOn(On),
    /// It has a keyword effect, whichever it is (Q271).
    AnyKeyword,
    /// A Pilot whose Unit fits.
    PilotOn(Vec<Filter>),
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Sel(pub Side, pub At, pub Vec<Filter>);

/// The cards an instruction acts on.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum What {
    /// The card on the field whose effect this is.
    This,
    /// The card itself wherever it is now: Command or Burst card at work, destroyed card in the trash, card in hand.
    Card,
    /// Chosen earlier in the same effect.
    It(String),
    /// The Pilot of this Unit, also where it went together with the Unit.
    ThisPilot,
    All(Sel),
    /// Two things as one, so that what happens to them is one event.
    Both(Box<What>, Box<What>),
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Num {
    N(i32),
    /// The number chosen with `ChooseNumber`; under `On(Paid, You)` how much was paid just now.
    Chosen,
    Count(What, Vec<Filter>),
    Sub(Box<Num>, Box<Num>),
    /// How many times the number goes into it, without a rest; how many different card names are among the cards that fit.
    Div(Box<Num>, i32), Names(What, Vec<Filter>),
    ThisAp,
    /// How many players that is.
    Players(Who),
    /// The Shields these players have left, a team's counted once. A Base is none.
    Shields(Who),
    /// Of one card, chosen or `This`; the last value on the field when it has left (OQ-11).
    Lv(What), Ap(What), Damage(What),
    Plus(Box<Num>, Box<Num>),
    /// How many cards this effect has drawn before.
    Drawn,
}

/// Which damage a card receives, seen from the card.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Damage {
    /// From an enemy, in battle or by an effect.
    Enemy, EnemyEffect,
    /// In battle with an enemy Unit that fits.
    EnemyBattle(Vec<Filter>),
    AnyBattle,
    /// The next damage of any kind, and then no more. For a timed effect.
    Next,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Cond {
    AtLeast(Num, i32), AtMost(Num, i32), YourLvMin(i32),
    /// This Unit battles an enemy Unit that fits.
    Fights(Vec<Filter>),
    /// Read from the last state on the field when the Unit has left (13-2-8-2-1).
    ThisHadPilot,
    /// It is the turn of the player whose effect it is, or of their team.
    YourTurn,
    /// It is the turn of an enemy.
    EnemyTurn,
    /// One of these players has at least so many cards in hand (OQ-33).
    HandAtLeast(Who, i32),
    /// Every one of these.
    All(Vec<Cond>),
    /// It holds for at least one of these players; "you" inside is that player.
    Someone(Who, Box<Cond>),
    Not(Box<Cond>),
    /// It has happened in this turn.
    ThisTurn(Deed),
    /// The card was destroyed like this, by a card of that side that fits.
    KilledBy(How, Side, Vec<Filter>),
    /// Under `Instead(BeRestedByUnit, ..)`: the effect that rests is one of a Unit of that side that fits.
    RestedBy(Side, Vec<Filter>),
    /// An EX Resource was used to pay for this Command.
    PaidEx,
    /// This Unit was deployed from the trash. Its Pilot was paired with it in this turn.
    FromTrash, PairedThisTurn,
    /// What was chosen under that name in this effect has been destroyed since.
    Destroyed(String),
}

/// Something that has happened in this turn. Filters ask for what is printed on the card, for a Pilot at that moment, and `Other`.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Deed {
    /// An enemy has discarded because of an effect of yours.
    EnemyDiscarded,
    /// You have activated a Command that fits.
    Command(Vec<Filter>),
    /// An effect of a card of yours that fits has destroyed a Unit of yours.
    Lost(Vec<Filter>),
    /// A friendly Unit that fits has destroyed an enemy Unit with battle damage.
    Beat(Vec<Filter>),
    /// You have paid at least so many Resources in all for effects of Units of yours that fit.
    Paid(i32, Vec<Filter>),
    /// You have drawn with an effect; an enemy Unit has attacked; you have set a Resource of yours active with an effect.
    Drew, EnemyAttacked, ReadiedResource,
    /// A card of yours that fits has been deployed, this one too.
    Deployed(Vec<Filter>),
}

/// Something that applies to a card for as long as its source lasts.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Static {
    Ap(i32), Hp(i32), Kw(Keyword, i32), ReduceDamage(i32),
    CantRecover, CantAttackPlayer, CantAttackWhenDeployed,
    /// From enemy Units that fit.
    NoBattleDamageFrom(Vec<Filter>),
    ApNotReducedByEnemies,
    /// No damage from effects of enemies; no damage from the command effects of enemies (SO-12). Battle damage is something else.
    NoEnemyEffectDamage, NoEnemyCommandDamage,
    CantBeChosenByEnemyCommand,
    /// Destruction by damage is something else (Q287).
    CantBeDestroyedByEnemyEffects,
    MayAttackWhenDeployed,
    /// Active enemy Units that fit may be chosen as the target too.
    MayAttackActive(Vec<Filter>),
    CantAttack,
    /// Nothing sets it active during the start phase of its player's turn.
    StaysRested,
    /// The card may be played from the trash.
    PlayFromTrash,
    /// The cost of this card in the hand changes by so much. Its Lv. does not (Q123).
    Cost(i32),
    Has(Box<Ability>),
    /// Damage of that kind to it is smaller by so much.
    Reduce(i32, Damage),
    /// None from effects of enemy Units that fit; none from enemy effects that would leave no more than so much, after every reduction (Q416).
    NoEffectDamageFrom(Vec<Filter>), NoEnemyEffectDamageUpTo(i32),
    /// AP changes by the first for each of the second; the keyword as often as the number says. A timed one is worked out when it is given.
    ApBy(i32, Num), KwBy(Keyword, Num),
    /// It cannot use its <Blocker>, also one it gains later (Q420).
    CantBlock,
    /// Enemy Units that fit cannot choose it as their attack target.
    CantBeAttackedBy(Vec<Filter>),
    /// On the turn it is deployed it may attack rested enemy Units, and nothing else (Q355).
    MayAttackUnitsWhenDeployed,
    /// Effects of players who are enemies of the one whose effect this is do not set it active.
    CantBeReadiedByEnemies,
    /// It cannot attack the player or team whose card the event hit. The engine keeps it as the second word, with the number of the side.
    CantAttackHit, CantAttackSide(usize),
    /// Of the card itself in the hand or the trash, as `Cost`: its Lv. changes by so much; Lv. or cost by the first for each of the second.
    Lv(i32), LvBy(i32, Num), CostBy(i32, Num),
    /// In the hand: it is played as if its Lv. and cost were this.
    PlayAs(i32),
    /// In the hand of a Pilot: under a Unit that fits the cost changes by so much; Lv. and cost are this.
    CostOn(Vec<Filter>, i32), CostOnIs(Vec<Filter>, i32),
    /// Damage that cards of yours that fit deal to enemy Units is so much more, in battle and by effects (Q503, Q504).
    MoreDamage(Vec<Filter>, i32),
    /// Enemy Units that fit have to choose it when they attack, if they can. Given for a time it goes before a constant one (Q289).
    MustBeAttackedBy(Vec<Filter>),
    /// The Shields of its side receive no battle damage from enemy Units that fit.
    GuardShields(Vec<Filter>),
    /// Nothing sets it active; no Pilot can be paired with it.
    CantReady, CantBePaired,
    /// Units that fit are deployed rested, whoever deploys them.
    ArriveRested(Vec<Filter>),
    /// The same for Units of its enemies alone.
    EnemiesArriveRested(Vec<Filter>),
    /// It has this trait as well.
    Trait(String),
}

impl Static {
    /// Words about playing the card itself, from an effect that names the place where it lies.
    pub fn prices(&self) -> bool { matches!(self, Static::Cost(_) | Static::CostBy(..) | Static::Lv(_) | Static::LvBy(..) | Static::PlayAs(_) | Static::CostOn(..) | Static::CostOnIs(..)) }
    /// Words about damage it receives. An `Always` with nothing else may work once per turn.
    pub fn wards(&self) -> bool {
        matches!(self, Static::ReduceDamage(_) | Static::Reduce(..) | Static::NoBattleDamageFrom(_) | Static::NoEffectDamageFrom(_) | Static::NoEnemyEffectDamage | Static::NoEnemyCommandDamage | Static::NoEnemyEffectDamageUpTo(_))
    }
    /// Values are worked out in this order: which effects it has, the other keywords, HP, Repair, High-Maneuver, AP, Breach and Blocker, Suppression, everything else.
    /// The condition of a constant effect may read values that come earlier than what it gives, never the same or later ones: all of its own Unit,
    /// of others only keywords. So nothing can feed itself.
    pub fn rank(&self) -> u8 { match self { Static::Has(_) => 0, Static::Kw(k, _) | Static::KwBy(k, _) => k.rank(), Static::Hp(_) => HP, Static::Ap(_) | Static::ApBy(..) | Static::ApNotReducedByEnemies => AP, _ => ALL_VALUES } }
}
/// Which effects a Unit has comes first (rank 0): an effect that gives another asks for no value at all, so `HasOn` never runs in a circle (GD03-037).
pub const KEYWORDS: u8 = 1;
pub const HP: u8 = 2;
pub const AP: u8 = 5;
pub const ALL_VALUES: u8 = 8;
impl Keyword {
    pub const ALL: [Keyword; 7] = [Keyword::Repair, Keyword::Breach, Keyword::Support, Keyword::Blocker, Keyword::FirstStrike, Keyword::HighManeuver, Keyword::Suppression];
}
/// <Repair> comes after HP, because a card has it by the HP that is left (GD03-061), and before AP, which may hang on it (GD01-096).
/// <Breach> and <Blocker> come after AP, because cards give them by AP (GD01-054, GD02-076). So no AP may hang on them. <High-Maneuver>
/// is given by <Repair> (GD06-083) and gives AP (GD02-090), <Suppression> is given by a <Blocker> in play (EB01-049).
impl Keyword { pub fn rank(self) -> u8 { match self { Keyword::Repair => 3, Keyword::HighManeuver => 4, Keyword::Breach | Keyword::Blocker => 6, Keyword::Suppression => 7, _ => KEYWORDS } } }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Until {
    Turn, Battle,
    /// Until the next start phase of the Unit's player is over; for `StaysRested` alone.
    NextStart,
}

/// What the player may do with up to so many of the cards looked at that fit: show them and take them into the hand, or deploy them.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Take {
    Nothing, Hand(Vec<Filter>, u8), Deploy(Vec<Filter>, u8),
    /// Show so many that fit and put them back on top; pair one with this Unit.
    Top(Vec<Filter>, u8), Pair(Vec<Filter>),
    /// Into the hand exactly as many as the number says, or none.
    Just(Vec<Filter>, Num),
}
/// Where the others go.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Back {
    /// To the bottom, in an order the player likes, or in one nobody knows.
    AnyOrder, Random,
    /// One card: top or bottom, as the player likes. Two or more: one to the top, the others to the bottom, several of them at random.
    TopOrBottom, OneOnTop,
    /// One card: top or trash, as the player likes. Two or more: one to the top, the others into the trash.
    TopOrTrash,
    /// One into the hand, which nobody else sees, the others into the trash.
    HandOrTrash,
    /// After a card was shown and taken into the hand: the others into the trash.
    Trash,
    /// Three or more: one to the top, the others to the bottom in an order the player likes. So it is where a card says nothing about their order (4-1-6, SO-15).
    OneOnTopAnyOrder,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Op {
    Draw(Num), Discard(Num), /// The same, only cards that fit.
    DiscardOf(Num, Vec<Filter>), DiscardRandom(Who, Num), Shuffle, Mill(Who, Num), Peek(Who),
    /// slot, candidates, least, most. The only place where an effect chooses (OQ-1). Two choices into one slot add up,
    /// but `Times` forgets the choices made in it before each repetition.
    Choose(String, Sel, u8, u8),
    /// Each of the players chooses that many of the cards; `Side::Your` is then the choosing player.
    EachChoose(String, Who, Sel, u8),
    /// A number from 1 to the given one.
    ChooseNumber(i32),
    Damage(What, Num), DamagePlayer(Who, Num), Recover(What, Num),
    Rest(What), Ready(What), Destroy(What), Exile(What), ToHand(What), ToDeckBottom(What),
    /// Into the owner's deck, which is shuffled then; so nobody is asked for an order.
    ShuffleIn(What),
    Give(What, Vec<Static>, Until),
    ShieldsToHand(Num), DestroyShields(Who, Num),
    Deploy(What), DeployRested(What),
    /// Pay the cost of the card and put it into play. Its Lv. is not asked for. Without enough Resources nothing happens.
    DeployPaying(What),
    /// Number of the token, how many, whether rested.
    DeployTokens(String, Num, bool), PlaceExResources(Num), PlaceResources(Num), PlaceRested(Num),
    /// Look at so many cards from the top, take some, put the others back.
    Look(u8, Take, Back),
    /// The short form for `Hand` and `AnyOrder`.
    LookTake(u8, Vec<Filter>, u8),
    /// Puts a Pilot card under a Unit of yours without one, without payment (Q125).
    Pair(What, What),
    /// A battle of the damage step alone; the first is the attacker.
    Battle(What, What),
    ActivateMain(What),
    /// Battle damage meant for the first Unit goes to the second.
    PassDamage(What, What, Until),
    /// Base and Shields of your side receive no damage from enemy Units that fit, neither in battle nor by their effects (Q151).
    GuardArea(Vec<Filter>, Until),
    Modes(Vec<Vec<Op>>), May(Vec<Op>), Times(Num, Vec<Op>),
    /// At the head of the effect this is the condition of all of it: while it is false the effect cannot be activated (10-2-1).
    If(Cond, Vec<Op>),
    /// One or the other. Never a condition of the whole: what matters is whether the half that applies can be done (10-1-9-1-1).
    IfElse(Cond, Vec<Op>, Vec<Op>),
    /// Each of these players in turn may do it, until one does. "You" inside means that player.
    AnyMay(Who, Vec<Op>),
    /// Pick one such player for whom all of these hold ("you" is that player); `Who::Chosen` from then on.
    ChoosePlayer(Who, Vec<Cond>),
    /// Each of these players carries it out, the active one first. "You" inside means that player.
    Each(Who, Vec<Op>),
    /// So many cards of each of these players, chosen by the player whose effect it is. If one of them has too few, none at all (SO-40).
    ChooseEach(String, Who, Sel, u8),
    /// The [Action] effect, as `ActivateMain`.
    ActivateAction(What),
    /// Pay so many Resources.
    Pay(u8),
    ToDeckTop(What),
    /// Damage to the first card of a shield area: the Base, else the first Shield. So many cards of it destroyed, the Base first (Q356, Q405).
    DamageArea(Who, Num), DestroyArea(Who, Num),
    /// Enemy effects deal so much less damage to the Base and Shields of one's side, <Breach> too.
    ReduceArea(i32, Until),
    /// Choose so many of the cards named by an earlier step.
    ChooseFrom(String, String, Vec<Filter>, u8),
    /// At least one and at most as many as the number says (1-3-5).
    ChooseUpTo(String, Sel, Num),
    /// Exactly as many as the number says, all in one choice.
    ChooseJust(String, Sel, Num),
    /// The owners of cards chosen before that have been destroyed carry it out. "You" inside means that player (Q542).
    Owners(What, Vec<Op>),
    /// From the [Burst] of a Pilot card: it is put into play as a Unit with this AP and HP and none of its effects, until it leaves the field (Q389, Q390).
    DeployAsUnit(i32, i32),
    /// A token of the same kind; `true`: rested.
    DeployCopy(What, bool),
    /// The attack of the enemy Unit in the running battle goes to this Unit instead (SO-16).
    Retarget(What),
    /// One token of each number, all at once, and whether they are rested. The EX Base. EX Resources that arrive rested.
    DeployTokenList(Vec<String>, bool), DeployExBase, PlaceExRested(Num),
    /// Shows a chosen card from the hand to all, before it goes where nobody could tell which one it was.
    Reveal(What),
    /// The keywords printed on the first card, for the second one until the end of the turn.
    CopyKeywords(What, What),
    /// An effect that waits for an event for the rest of the turn, whatever becomes of its card.
    ForTurn(Box<Ability>),
}

impl Op {
    /// The lists of instructions inside this one that belong to the same effect.
    pub(crate) fn inner(&self) -> Vec<&[Op]> {
        match self {
            Op::Modes(m) => m.iter().map(|l| l.as_slice()).collect(),
            Op::May(l) | Op::Times(_, l) | Op::If(_, l) | Op::AnyMay(_, l) | Op::Each(_, l) | Op::Owners(_, l) => vec![l],
            Op::IfElse(_, a, b) => vec![a, b],
            _ => vec![],
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Part {
    Do(Vec<Op>), Then(Vec<Op>), IfYouDo(Vec<Op>),
    /// If the part before was not done.
    IfNot(Vec<Op>),
}
impl Part {
    pub fn ops(&self) -> &[Op] { match self { Part::Do(o) | Part::Then(o) | Part::IfYouDo(o) | Part::IfNot(o) => o } }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum On {
    Deployed, Attacks, AttacksPlayer, Blocks, Destroyed, DestroyedByDamage, DestroyedByEffect, Paired, Linked, Damaged, Recovered, RestedByEffect,
    SetActive, SetActiveByEffect, TurnEffectEnded, ReturnedToHand,
    /// An effect of an enemy dealt damage to it; one gave it less AP than it had.
    DamagedByEnemyEffect, ApReducedByEnemy,
    /// Damage of any effect, one's own too; damage of an enemy, in battle or by an effect; rested by an effect of an enemy.
    DamagedByEffect, DamagedByEnemy, RestedByEnemyEffect,
    // These happen to a player, so their subject is `You`.
    TurnStart, TurnEnd, ExUsed, ResourcePlaced, ExPlaced, Shuffled, DrewByEffect,
    /// An attack on it was declared; it attacks a Unit.
    Attacked, AttacksUnit,
    /// You paid Resources for an effect of a Unit.
    Paid,
    /// It received battle damage; <Breach> is none (Q547).
    DamagedInBattle,
}
impl On {
    pub fn of_player(self) -> bool { matches!(self, On::TurnStart | On::TurnEnd | On::ExUsed | On::ResourcePlaced | On::ExPlaced | On::Shuffled | On::DrewByEffect | On::Paid) }
    /// What only a Unit can do.
    pub fn of_unit(self) -> bool { matches!(self, On::Attacks | On::AttacksPlayer | On::Blocks | On::Paired | On::Linked | On::ApReducedByEnemy | On::Attacked | On::AttacksUnit) }
}

/// How something was destroyed.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum How { Battle, EffectDamage, /// Battle damage or damage of an effect.
    Damage, /// An effect that says "destroy".
    Effect, Any }
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Prey { Unit, Base, Shield }

/// Whom an event must be about.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Subject { This, You, /// You or your teammate, for a payment (GD04-129, SO-128).
    Us, /// An enemy player.
    Foe, Card(Side, Vec<Filter>) }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Would {
    BeDestroyed, Lose,
    /// By the effect of a Unit, as its cost too (Q417).
    BeRestedByUnit,
    /// The same, only by the effect of a Unit of the player who has the substitute (Q425).
    BeRestedByYourUnit,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum When {
    Main, Action, MainAction, Burst, ActivateMain, ActivateAction,
    On(On, Subject),
    /// A destruction that names the destroyer: who, how, whose cards of which kind, and what else must fit.
    Destroys { by: Subject, how: How, whose: Side, what: Vec<Prey>, #[serde(default)] with: Vec<Filter> },
    /// The <Support> of this Unit has raised the AP of a Unit that fits.
    Supports(Vec<Filter>),
    /// Battle damage: who dealt it and who received it, destroyed or not. `It("event")` is the one that received it, or if that is `This` the one that dealt it.
    Deals { by: Subject, to: Subject },
    /// You activate the [Main] or [Action] of a Command that fits, from the hand or in another way (Q376, Q397); `true`: played with an EX Resource.
    /// Heard at the activation, resolved after the Command. `It("event")` is the card.
    Plays(Vec<Filter>, bool),
    Always(What, Vec<Static>),
    /// In the hand: it may be played by destroying a Unit of one's own that fits, as if its Lv. and cost were 0.
    PlayBy(Vec<Filter>),
    /// Instead of the event, carry out the text. The flag marks "you may".
    Instead(Would, Subject, bool),
    /// On a Command: what follows once its effect is over and it lies in the trash (Q409).
    AfterCommand,
    /// In the hand: one may discard a card that fits and then play it as if its Lv. and cost were so much.
    PlayAsFor(Vec<Filter>, i32),
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Need {
    Paired(Vec<Filter>), Linked,
    /// While this Unit is attacking: the attacker of a battle, one begun by an effect too (5-22-3).
    Attacking,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Cost {
    Resources(u8), RestThis, DiscardThis, DestroyThis,
    /// A card from the hand that fits.
    Discard(Vec<Filter>),
    /// So many cards of that side that fit are destroyed; the second form wants cards without a name in common.
    Destroy(u8, Side, Vec<Filter>), DestroyUnlike(u8, Side, Vec<Filter>),
    /// So many cards from your trash that fit, removed from the game. So many active Units of that side that fit, rested.
    Exile(u8, Vec<Filter>), Rest(u8, Side, Vec<Filter>),
    /// This Unit goes under its owner's deck, and its Pilot too.
    BottomThis,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Ability {
    pub on: When,
    #[serde(default)] pub once: bool,
    #[serde(default)] pub needs: Vec<Need>,
    /// Text that names the place where it works (hand or trash).
    #[serde(default)] pub from: Option<At>,
    /// On a Pilot: below the name, so the paired Unit gains it.
    #[serde(default)] pub below: bool,
    #[serde(default)] pub cost: Vec<Cost>,
    #[serde(default)] pub development: u8,
    /// A constant effect applies only while this holds. Other effects open with `If`.
    #[serde(default)] pub cond: Option<Cond>,
    #[serde(default)] pub text: Vec<Part>,
}

impl Ability {
    /// Something the entry says although no game could tell it from the entry without it. That is a slip in the data, so the loader refuses it.
    /// What the engine does not carry out is refused in check.rs.
    fn slip(&self) -> Option<&'static str> {
        // The [Burst] is the Pilot card's own and never the Unit's (3-3-9-1).
        if self.below && self.on == When::Burst { return Some("a [Burst] stands above a Pilot's name, never below it") }
        // Before or after each of these the card is another one (4-1-5), so it happens to this one a single time.
        if self.once && matches!(self.on, When::On(On::Deployed | On::Destroyed | On::DestroyedByDamage | On::DestroyedByEffect | On::ReturnedToHand, Subject::This)) {
            return Some("once per turn on something that happens to a card only once");
        }
        // Battle damage reaches the shield area only through an attack on an enemy player (8-2-1, 8-5-2, 12-2-7, 12-3-12).
        match &self.on {
            When::Destroys { how: How::Battle, whose, what, .. } if *whose != Side::Enemy && !what.contains(&Prey::Unit) => Some("battle damage to a Base or Shield of one's own side: say Enemy"),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Link { Name(String), Trait(String) }

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PilotPart { pub name: String, pub traits: Vec<String>, pub ap: i32, pub hp: i32 }

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Status { Implemented, #[default] Unimplemented }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CardDef {
    /// Card number. Printings of one number share it; a deck list may write `NUMBER#printing`.
    pub number: String,
    pub kind: Kind,
    #[serde(default)] pub token: bool,
    /// Must be said outright; a definition without it is refused at deck check.
    #[serde(default)] pub status: Status,
    #[serde(default)] pub names: Vec<String>,
    #[serde(default)] pub colour: Option<Colour>,
    /// Must be said outright too, except for tokens and Resources, which have none.
    #[serde(default)] pub lv: Option<i32>,
    #[serde(default)] pub cost: Option<i32>,
    #[serde(default)] pub ap: i32,
    #[serde(default)] pub hp: i32,
    #[serde(default)] pub traits: Vec<String>,
    #[serde(default)] pub terrain: Vec<String>,
    /// Any one of them makes a Link Unit.
    #[serde(default)] pub link: Vec<Link>,
    #[serde(default)] pub pilot: Option<PilotPart>,
    #[serde(default)] pub keywords: Vec<(Keyword, i32)>,
    #[serde(default)] pub abilities: Vec<Ability>,
    /// First and last day on which this text is in force.
    #[serde(default)] pub valid: (Option<Date>, Option<Date>),
    /// The regions in which this text holds, if its prints do not say the same; empty: in every region.
    #[serde(default, deserialize_with = "regions", skip_serializing_if = "Vec::is_empty")] pub regions: Vec<String>,
    /// With `regions`: where cards/spec/OPEN.md says in what the prints differ, such as SO-4. A refusal names it.
    #[serde(default, skip_serializing_if = "String::is_empty")] pub question: String,
    /// A Pilot card that has become a Unit (`as_unit`), never one of a file.
    #[serde(skip)] pub changed: bool,
}

/// An empty list written out would look like a text for nowhere, and mean everywhere.
pub(crate) fn regions<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<String>, D::Error> {
    let l = Vec::<String>::deserialize(d)?;
    if l.is_empty() { Err(D::Error::custom("an empty list of regions; without the field a text holds in every region")) } else { Ok(l) }
}
/// Everything but `regions` and `question`: they say where a text holds and why, and nothing about what it does, and the region of a game stands in its configuration.
/// So a replay of a card keeps its fingerprint (`State::texts`) when the card gets a second text for another region.
impl Hash for CardDef {
    fn hash<H: Hasher>(&self, h: &mut H) {
        let CardDef { number, kind, token, status, names, colour, lv, cost, ap, hp, traits, terrain, link, pilot, keywords, abilities, valid, regions: _, question: _, changed } = self;
        (number, kind, token, status, names, colour, lv, cost, ap, hp).hash(h);
        (traits, terrain, link, pilot, keywords, abilities, valid, changed).hash(h);
    }
}

impl CardDef {
    pub fn new(number: &str, kind: Kind) -> Self {
        CardDef {
            number: number.into(), kind, token: false, status: Status::Unimplemented, names: vec![number.into()], colour: None, lv: None, cost: None,
            ap: 0, hp: 0, traits: vec![], terrain: vec![], link: vec![], pilot: None, keywords: vec![], abilities: vec![], valid: (None, None), regions: vec![], question: String::new(), changed: false,
        }
    }
    /// Names, traits, AP and HP of the card as a Pilot, if it can be one.
    pub fn as_pilot(&self) -> Option<(&[String], &[String], i32, i32)> {
        match (self.kind, &self.pilot) {
            (Kind::Pilot, _) => Some((&self.names, &self.traits, self.ap, self.hp)),
            (Kind::Command, Some(p)) => Some((std::slice::from_ref(&p.name), &p.traits, p.ap, p.hp)),
            _ => None,
        }
    }
    /// Whether this card, as a Pilot, meets a link condition of the Unit. From which day a part of the name is enough: OQ-6.
    pub fn links_with(&self, pilot: &CardDef, partial: bool) -> bool {
        let Some((names, traits, ..)) = pilot.as_pilot() else { return false };
        self.link.iter().any(|l| match l { Link::Trait(t) => traits.contains(t), Link::Name(n) => names.iter().any(|x| x == n || partial && x.contains(n.as_str())) })
    }
    pub fn command(&self) -> Option<&Ability> {
        self.abilities.iter().find(|a| matches!(a.on, When::Main | When::Action | When::MainAction))
    }
    /// Every instruction in its effects, those inside other instructions and inside given effects included.
    pub(crate) fn walk<'a>(&'a self, f: &mut dyn FnMut(&'a Op)) {
        fn ops<'a>(list: &'a [Op], f: &mut dyn FnMut(&'a Op)) {
            for o in list {
                f(o);
                o.inner().into_iter().for_each(|l| ops(l, f));
                if let Op::Give(_, s, _) = o { s.iter().for_each(|x| if let Static::Has(a) = x { ability(a, f) }) }
                if let Op::ForTurn(a) = o { ability(a, f) }
            }
        }
        fn ability<'a>(a: &'a Ability, f: &mut dyn FnMut(&'a Op)) {
            if let When::Always(_, s) = &a.on { s.iter().for_each(|x| if let Static::Has(a) = x { ability(a, f) }) }
            a.text.iter().for_each(|p| ops(p.ops(), f));
        }
        self.abilities.iter().for_each(|a| ability(a, f));
    }
    /// Whether an effect of this kind is printed on it or given by it.
    pub fn has(&self, f: &dyn Fn(&When) -> bool) -> bool {
        let given = |s: &Static| matches!(s, Static::Has(a) if f(&a.on));
        self.abilities.iter().any(|a| f(&a.on)) || self.statics().into_iter().any(given)
    }
    /// Every constant or timed effect it prints or gives.
    fn statics(&self) -> Vec<&Static> {
        fn open<'a>(s: &'a [Static], out: &mut Vec<&'a Static>) {
            for x in s { out.push(x); if let Static::Has(a) = x { if let When::Always(_, s) = &a.on { open(s, out) } } }
        }
        let mut out = vec![];
        for a in &self.abilities { if let When::Always(_, s) = &a.on { open(s, &mut out) } }
        let mut given = vec![];
        self.walk(&mut |o| if let Op::Give(_, s, _) = o { given.push(s) });
        for s in given { open(s, &mut out) }
        out
    }
    /// The effects with a text that its effects give to a card or set up for the turn.
    pub fn given(&self) -> Vec<&Ability> {
        let mut out: Vec<&Ability> = self.statics().into_iter().filter_map(|s| if let Static::Has(a) = s { Some(&**a) } else { None }).collect();
        self.walk(&mut |o| if let Op::ForTurn(a) = o { out.push(a) });
        out.retain(|a| !a.text.is_empty());
        out
    }
    /// The first slip (`Ability::slip`) in the effects it prints or gives.
    fn slip(&self) -> Option<&'static str> {
        let given = self.statics().into_iter().filter_map(|s| if let Static::Has(a) = s { Some(&**a) } else { None });
        self.abilities.iter().chain(given).find_map(Ability::slip)
    }
    /// What this Pilot card is as a Unit, if one of its effects can make it one.
    pub fn as_unit(&self) -> Option<CardDef> {
        let mut out = None;
        self.walk(&mut |o| if let Op::DeployAsUnit(ap, hp) = o { out = Some((*ap, *hp)) });
        out.map(|(ap, hp)| CardDef { kind: Kind::Unit, ap, hp, keywords: vec![], abilities: vec![], pilot: None, changed: true, ..self.clone() })
    }
    /// Numbers of the tokens its effects deploy.
    pub fn tokens(&self) -> BTreeSet<String> {
        let mut out = BTreeSet::new();
        self.walk(&mut |o| if let Op::DeployTokens(t, _, _) = o { out.insert(t.clone()); } else if let Op::DeployTokenList(l, _) = o { out.extend(l.iter().cloned()) });
        out
    }
    /// Keywords it prints or gives.
    pub fn mentions(&self) -> Vec<Keyword> {
        self.keywords.iter().map(|k| k.0).chain(self.statics().into_iter().filter_map(|s| if let Static::Kw(k, _) | Static::KwBy(k, _) = s { Some(*k) } else { None })).collect()
    }
    /// Battles its effects begin: (by this Unit, between two chosen Units).
    pub fn battles(&self) -> (bool, bool) {
        let mut out = (false, false);
        self.walk(&mut |o| if let Op::Battle(a, _) = o { if *a == What::This { out.0 = true } else { out.1 = true } });
        out
    }
    /// A trait printed on the card. Those beside the Pilot part of a Command belong to the card wherever it is (2-5-4, SO-10).
    pub fn bears(&self, t: &String) -> bool { self.traits.contains(t) || self.pilot.as_ref().is_some_and(|p| p.traits.contains(t)) }
    fn on(&self, date: &str) -> bool { self.valid.0.as_deref().is_none_or(|a| a <= date) && self.valid.1.as_deref().is_none_or(|b| date <= b) }
    fn within(&self, region: &str) -> bool { self.regions.is_empty() || self.regions.iter().any(|r| r == region) }
    pub fn has_development(&self) -> bool { self.abilities.iter().any(|a| a.development > 0) }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum CardError {
    Unknown(String), Bad(String),
    /// Number, day and region.
    NoTextOn(String, Date, String),
    /// Number and region: the prints of the card say different things, and both may lie in one deck there.
    WhichPrint(String, String, String),
    /// With the reason, if there is an entry that cannot be used.
    Unimplemented(String, Option<String>),
}
impl std::fmt::Display for CardError {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        match self {
            CardError::Unknown(n) => write!(f, "{n}: unknown card"),
            CardError::NoTextOn(n, d, r) => write!(f, "{n}: no text in force on {d} in {r}"),
            CardError::WhichPrint(n, r, q) => write!(f, "{n}: its English and its Japanese print do not say the same, {r} allows both in one deck, and a card number does not tell which one a copy is ({q})"),
            CardError::Unimplemented(n, None) => write!(f, "{n}: not implemented"),
            CardError::Unimplemented(n, Some(why)) => write!(f, "{n}: not implemented ({why})"),
            CardError::Bad(m) => write!(f, "{m}"),
        }
    }
}

/// All known card texts. Several texts of one number differ in their dates or in their regions.
#[derive(Clone, Debug, Default)]
pub struct CardDb { cards: BTreeMap<String, Vec<CardDef>>, reasons: BTreeMap<String, String>, pub ex_base: String, pub ex_resource: String }
impl CardDb {
    pub fn new(ex_base: &str, ex_resource: &str) -> Self { CardDb { cards: BTreeMap::new(), reasons: BTreeMap::new(), ex_base: ex_base.into(), ex_resource: ex_resource.into() } }
    pub fn insert(&mut self, c: CardDef) -> Result<(), CardError> {
        c.check().map_err(CardError::Bad)?;
        if let Some(why) = c.slip() { return Err(CardError::Bad(format!("{}: {why}", c.number))) }
        let texts = self.cards.entry(c.number.clone()).or_default();
        let before = |a: &Option<Date>, b: &Option<Date>| matches!((a, b), (Some(a), Some(b)) if a < b);
        let meet = |a: &[String], b: &[String]| a.is_empty() || b.is_empty() || a.iter().any(|r| b.contains(r));
        if texts.iter().any(|o| meet(&o.regions, &c.regions) && !before(&o.valid.1, &c.valid.0) && !before(&c.valid.1, &o.valid.0)) {
            return Err(CardError::Bad(format!("{}: two texts in force on one day in one region", c.number)));
        }
        texts.push(c);
        Ok(())
    }
    /// Reads a RON list of definitions. An unknown card type or field is an error.
    pub fn load(&mut self, text: &str) -> Result<(), CardError> {
        let list: Vec<CardDef> = ron_options().from_str(text).map_err(|e| CardError::Bad(e.to_string()))?;
        list.into_iter().try_for_each(|c| self.insert(c))
    }
    /// Everything another database holds, too. The EX Base and EX Resource stay those of this one.
    pub fn join(&mut self, other: &CardDb) -> Result<(), CardError> {
        for c in other.cards.values().flatten() { self.insert(c.clone())? }
        self.reasons.extend(other.reasons.clone());
        Ok(())
    }
    /// The tokens a card can bring about, and those their own effects can, to any depth; with what is wrong with them.
    pub fn tokens_of(&self, c: &CardDef, date: &str, region: &str) -> (BTreeSet<String>, Vec<String>) {
        let (mut all, mut bad, mut todo) = (BTreeSet::new(), vec![], vec![c]);
        while let Some(c) = todo.pop() {
            for t in c.tokens() {
                if !all.insert(t.clone()) { continue }
                match self.get(&t, date, region) {
                    Err(e) => bad.push(e.to_string()),
                    Ok(d) if !d.token || !matches!(d.kind, Kind::Unit | Kind::Base) || t == self.ex_base => bad.push(format!("{}: deploys {t}, which is not a Unit token or a Base token", c.number)),
                    Ok(d) => todo.push(d),
                }
            }
        }
        (all, bad)
    }
    /// Why a card is not implemented, for whoever asks for it.
    pub fn because(&mut self, number: &str, why: &str) { self.reasons.insert(number.into(), why.into()); }
    pub fn has(&self, number: &str) -> bool { self.cards.contains_key(number) }
    /// Every finished card of that day and region, by number.
    pub fn finished(&self, date: &str, region: &str) -> Vec<&CardDef> { self.cards.values().filter_map(|texts| texts.iter().find(|c| c.on(date) && c.within(region))).filter(|c| c.status == Status::Implemented).collect() }
    /// The text in force that day in that region, only if it is implemented. This is the only way a card enters a game.
    pub fn get(&self, number: &str, date: &str, region: &str) -> Result<&CardDef, CardError> {
        let number = number.split('#').next().unwrap();
        let texts = self.cards.get(number).ok_or_else(|| CardError::Unknown(number.into()))?;
        let c = texts.iter().find(|c| c.on(date) && c.within(region)).ok_or_else(|| {
            // Where one language alone is allowed (region-lang-en, region-lang-jp) the region tells which print it is, elsewhere (region-lang-asia) nothing does.
            match texts.iter().find(|c| c.on(date)) {
                Some(c) if !["en", "jp"].contains(&region) => CardError::WhichPrint(number.into(), region.into(), c.question.clone()),
                _ => CardError::NoTextOn(number.into(), date.into(), region.into()),
            }
        })?;
        if c.status != Status::Implemented { return Err(CardError::Unimplemented(number.into(), self.reasons.get(number).cloned())) }
        Ok(c)
    }
}
pub fn ron_options() -> ron::Options { ron::Options::default().with_default_extension(ron::extensions::Extensions::IMPLICIT_SOME) }
