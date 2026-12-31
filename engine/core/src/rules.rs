//! Rules switches, the configuration of a game, deck check. Formats by day and region are in formats.rs.
use crate::cards::*;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

macro_rules! switches { ($($v:ident = $n:literal),* $(,)?) => {
    /// One per row of rules/switches.csv.
    #[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
    pub enum Switch { $($v),* }
    impl Switch {
        pub const ALL: &'static [Switch] = &[$(Switch::$v),*];
        pub fn name(self) -> &'static str { match self { $(Switch::$v => $n),* } }
    }
} }
switches! {
    LinkPartialName = "link_partial_name", PilotPlaceText = "pilot_place_text", PairedCommandEffect = "paired_command_effect",
    DestroyedResource = "destroyed_resource", TokenLimit = "token_limit", TokenBoxInformation = "token_box_information",
    EffectBattle = "effect_battle", EffectBattleTwoChosen = "effect_battle_two_chosen", ChooseAsMany = "choose_as_many",
    TriggerDuringBursts = "trigger_during_bursts", CommandTargetsByPortion = "command_targets_by_portion",
    TargetPublicOnly = "target_public_only", MultiplayerRules = "multiplayer_rules", TeamUnitLimit = "team_unit_limit",
    PilotOwnUnitsOnly = "pilot_own_units_only", RoyaleBlockerScope = "royale_blocker_scope", TeamRedraw = "team_redraw",
    TeamShieldOrder = "team_shield_order", ColourPurple = "colour_purple", KwSuppression = "kw_suppression", KwDevelopment = "kw_development",
}

/// The rules in force: a version, and which switches are at their new behaviour.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Rules { pub version: String, bits: u32 }
impl Rules {
    pub const CURRENT: &'static str = "1.10.0";
    /// Every published version (history/facts.csv, rows cr-*); 1.1.1 is en only, 1.4.1 jp only.
    pub const VERSIONS: [&'static str; 13] = ["1.0", "1.1.0", "1.1.1", "1.2.0", "1.3.0", "1.4.0", "1.4.1", "1.5.0", "1.6.0", "1.7.0", "1.8.0", "1.9.0", "1.10.0"];
    pub fn new(&self, s: Switch) -> bool { self.bits >> s as u32 & 1 == 1 }
    pub fn old(&self, s: Switch) -> bool { !self.new(s) }
    pub fn with(mut self, s: Switch, new: bool) -> Self { self.bits = self.bits & !(1 << s as u32) | (new as u32) << s as u32; self }
    /// Reads rules/switches.csv: a switch is new from its version on; one dated by a page follows the date.
    /// A version that was never published is an error, not an old or a new one.
    pub fn at(version: &str, date: &str) -> Result<Rules, String> {
        if !Rules::VERSIONS.contains(&version) { return Err(format!("no rules version \"{version}\"")) }
        if !is_date(date) { return Err(format!("\"{date}\" is not a date like 2026-12-24")) }
        let num = |v: &str| v.split('.').map(|x| x.parse::<u32>().unwrap()).collect::<Vec<_>>();
        let rows = csv(include_str!("../rules/switches.csv"));
        let mut r = Rules { version: version.into(), bits: 0 };
        for s in Switch::ALL {
            let row = rows.iter().find(|r| r[0] == s.name()).unwrap_or_else(|| panic!("{} is not in switches.csv", s.name()));
            let new = match row[2].strip_prefix("page ") { Some(day) => date >= day, None => num(version) >= num(&row[2]) };
            r = r.with(*s, new);
        }
        Ok(r)
    }
}
/// How many days a month has.
pub(crate) fn month_length(year: u32, month: u32) -> u32 {
    match month { 2 => 28 + (year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)) as u32, 4 | 6 | 9 | 11 => 30, _ => 31 }
}
/// Four, two and two digits, and a day that the calendar has. Such text sorts by time.
pub fn is_date(d: &str) -> bool {
    let b = d.as_bytes();
    let n = |r: std::ops::Range<usize>| d.get(r).and_then(|x| x.parse::<u32>().ok()).unwrap_or(0);
    b.len() == 10 && b.iter().enumerate().all(|(i, c)| if i == 4 || i == 7 { *c == b'-' } else { c.is_ascii_digit() }) && (1..=12).contains(&n(5..7)) && (1..=month_length(n(0..4), n(5..7))).contains(&n(8..10))
}

/// A small reader for the specification's tables: quotes, doubled quotes, no line breaks inside a cell.
pub fn csv(text: &str) -> Vec<Vec<String>> {
    text.lines().map(|line| {
        let (mut row, mut cell, mut quoted, mut it) = (vec![], String::new(), false, line.chars().peekable());
        while let Some(c) = it.next() {
            match c {
                '"' if quoted && it.peek() == Some(&'"') => { cell.push('"'); it.next(); }
                '"' => quoted = !quoted,
                ',' if !quoted => row.push(std::mem::take(&mut cell)),
                c => cell.push(c),
            }
        }
        row.push(cell);
        row
    }).collect()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Mode { Duel, RoyaleLastStanding, RoyaleWinnerTakesAll, Team }
impl Mode { pub fn royale(self) -> bool { matches!(self, Mode::RoyaleLastStanding | Mode::RoyaleWinnerTakesAll) } }

/// What a deck has to be like: 50 cards with limits on colours and copies, the same with a sideboard, or 30 or 50 cards without limits.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Shape { #[default] Constructed, Sideboard, Sealed30, Sealed50 }

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Config {
    pub rules: Rules, pub date: Date, pub region: String, pub mode: Mode,
    #[serde(default)] pub shape: Shape,
    /// Who decides which player or team goes first; drawn if nobody is named. In a team it is the leader.
    #[serde(default)] pub chooser: Option<usize>,
}
/// A set of players fits into 32 bits.
pub const MAX_SEATS: usize = 32;
impl Config {
    pub const REGIONS: [&'static str; 5] = ["en", "jp", "asia-en", "zh-tw", "th"];
    pub fn current(mode: Mode) -> Self {
        let date = "2026-12-24";
        Config { rules: Rules::at(Rules::CURRENT, date).unwrap(), date: date.into(), region: "en".into(), mode, shape: Shape::default(), chooser: None }
    }
    pub fn at(version: &str, date: &str, mode: Mode) -> Result<Self, String> {
        Ok(Config { rules: Rules::at(version, date)?, date: date.into(), region: "en".into(), mode, shape: Shape::default(), chooser: None })
    }
    /// A configuration may come from a file: its version, date, region and switches must be known.
    pub fn check(&self) -> Result<(), String> {
        Rules::at(&self.rules.version, &self.date)?;
        if self.rules.bits >> Switch::ALL.len() != 0 { return Err("unknown rules switches".into()) }
        if !Config::REGIONS.contains(&self.region.as_str()) { return Err(format!("no region \"{}\"", self.region)) }
        Ok(())
    }
    pub fn check_seats(&self, seats: usize) -> Result<(), String> {
        let ok = match self.mode { Mode::Duel => seats == 2, Mode::Team => seats == 4, _ => (3..=MAX_SEATS).contains(&seats) };
        if !ok { return Err(format!("{:?} cannot be played with {seats} players", self.mode)) }
        if self.chooser.is_some_and(|p| p >= seats || self.mode == Mode::Team && p % 2 == 1) { return Err(format!("seat {} cannot choose who goes first", self.chooser.unwrap() + 1)) }
        // Before chapter 12 the official pages alone allow such games, from the day they went up.
        let page = if self.region == "jp" { "2025-07-04" } else { "2025-07-11" };
        if self.mode != Mode::Duel && self.rules.old(Switch::MultiplayerRules) && self.date.as_str() < page {
            return Err(format!("no rules for {:?} on {}", self.mode, self.date));
        }
        Ok(())
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Deck { pub main: Vec<String>, pub resources: Vec<String>, #[serde(default)] pub tokens: Vec<String>, /** Sideboard; it takes no part in a game. */ #[serde(default)] pub side: Vec<String> }

/// Whether the rules in force know everything the card needs (features added by a later version are refused).
pub fn check_features(c: &CardDef, rules: &Rules) -> Result<(), String> {
    let need = |s: Switch, on: bool, what: &str| if on && rules.old(s) {
        Err(format!("{}: {what} is not known to rules {} ({})", c.number, rules.version, s.name()))
    } else { Ok(()) };
    need(Switch::ColourPurple, c.colour == Some(Colour::Purple), "the colour purple")?;
    need(Switch::KwSuppression, c.mentions().contains(&Keyword::Suppression), "the keyword Suppression")?;
    need(Switch::KwDevelopment, c.has_development(), "the keyword Development")?;
    need(Switch::EffectBattle, c.battles().0, "a battle begun by a Unit's effect")?;
    need(Switch::EffectBattleTwoChosen, c.battles().1, "a battle between two chosen Units")
}

/// Every reason to refuse the deck; empty means it is accepted. It names cards of the deck, so show it to the deck's owner only.
pub fn check_deck(db: &CardDb, cfg: &Config, d: &Deck) -> Vec<String> {
    let mut bad = vec![];
    let size = if cfg.shape == Shape::Sealed30 { 30 } else { 50 };
    if d.main.len() != size { bad.push(format!("deck: {} cards instead of {size}", d.main.len())) }
    match (cfg.shape, d.side.len()) {
        (_, 0) | (Shape::Sideboard, 10) => {}
        (Shape::Sideboard, k) => bad.push(format!("sideboard: {k} cards instead of 10")),
        (_, k) => bad.push(format!("sideboard: {k} cards, none is allowed")),
    }
    if d.resources.len() != 10 { bad.push(format!("resource deck: {} cards instead of 10", d.resources.len())) }
    let get = |n: &str, bad: &mut Vec<String>| match db.get(n, &cfg.date, &cfg.region) {
        Err(e) => { bad.push(e.to_string()); None }
        Ok(c) => { if let Err(e) = check_features(c, &cfg.rules) { bad.push(e) } Some(c) }
    };
    let (mut colours, mut copies, mut seen) = (BTreeSet::new(), BTreeMap::new(), BTreeSet::new());
    for n in d.main.iter().chain(&d.side) {
        let number = n.split('#').next().unwrap();
        *copies.entry(number).or_insert(0) += 1;
        if !seen.insert(number) { continue }
        let Some(c) = get(n, &mut bad) else { continue };
        if c.token || c.kind == Kind::Resource { bad.push(format!("{number}: does not belong in a deck")) }
        colours.extend(c.colour);
        let (tokens, wrong) = db.tokens_of(c, &cfg.date, &cfg.region);
        bad.extend(wrong);
        for t in tokens { if let Ok(c) = db.get(&t, &cfg.date, &cfg.region) { bad.extend(check_features(c, &cfg.rules).err()) } }
    }
    if matches!(cfg.shape, Shape::Constructed | Shape::Sideboard) {
        if colours.len() > 2 { bad.push(format!("deck: {} colours, at most 2", colours.len())) }
        for (n, k) in copies { if k > 4 { bad.push(format!("{n}: {k} copies, at most 4")) } }
    }
    for n in d.resources.iter().collect::<BTreeSet<_>>() {
        if let Some(c) = get(n, &mut bad) { if c.token || c.kind != Kind::Resource { bad.push(format!("{n}: does not belong in a resource deck")) } }
    }
    // As in the main deck, printings of one number count together (5-17-4-1).
    let mut tokens = BTreeMap::new();
    for t in &d.tokens { *tokens.entry(t.split('#').next().unwrap()).or_insert(0) += 1 }
    for t in d.tokens.iter().collect::<BTreeSet<_>>() {
        if let Some(c) = get(t, &mut bad) { if !c.token { bad.push(format!("{t}: is not a token")) } }
    }
    for (t, k) in tokens { if k > 6 && cfg.rules.new(Switch::TokenLimit) { bad.push(format!("{t}: {k} tokens prepared, at most 6")) } }
    bad
}
