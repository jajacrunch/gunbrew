//! The invented FIX- cards of rules/fixtures.csv. Printed values come from the table, effects from cards/fixtures.ron.
use crate::cards::*;
use crate::rules::{csv, Deck};
use crate::state::Rng;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::sync::OnceLock;

#[derive(Deserialize, Default, Clone)]
#[serde(default, deny_unknown_fields)]
struct Extra { names: Vec<String>, terrain: Vec<String>, pilot: Option<PilotPart>, keywords: Vec<(Keyword, i32)>, abilities: Vec<Ability> }

/// The two files as read. They are part of the program and never change, so a process reads them once.
struct Files { rows: BTreeMap<String, Vec<String>>, extra: BTreeMap<String, Extra> }
pub struct Fixtures { files: &'static Files, /// What `random_deck` chooses from.
    pool: OnceLock<Vec<String>> }
impl Default for Fixtures { fn default() -> Self { Self::new() } }
impl Fixtures {
    pub fn new() -> Self {
        static FILES: OnceLock<Files> = OnceLock::new();
        let files = FILES.get_or_init(|| Files {
            rows: csv(include_str!("../rules/fixtures.csv")).into_iter().skip(1).map(|r| (r[0].clone(), r)).collect(),
            extra: ron_options().from_str(include_str!("../cards/fixtures.ron")).expect("cards/fixtures.ron"),
        });
        Fixtures { files, pool: OnceLock::new() }
    }
    pub fn numbers(&self) -> Vec<String> { self.files.rows.keys().filter(|k| !k.ends_with("xy")).cloned().collect() }
    /// `FIX-U25`, `FIX-B05` and keyword suffixes such as `FIX-UATK+FirstStrike` or `FIX-U33+Breach2` are made to measure.
    pub fn card(&self, number: &str) -> Result<CardDef, String> {
        let mut parts = number.split('+');
        let base = parts.next().unwrap();
        let mut c = match self.files.rows.get(base) { Some(r) => self.from_row(r)?, None => self.pattern(base)? };
        c.number = number.into();
        for k in parts {
            let name = k.trim_end_matches(|x: char| x.is_ascii_digit());
            let kw = match name {
                "Repair" => Keyword::Repair, "Breach" => Keyword::Breach, "Support" => Keyword::Support, "Blocker" => Keyword::Blocker,
                "FirstStrike" => Keyword::FirstStrike, "HighManeuver" => Keyword::HighManeuver, "Suppression" => Keyword::Suppression,
                _ => return Err(format!("{number}: unknown keyword {k}")),
            };
            c.keywords.push((kw, k[name.len()..].parse().unwrap_or(0)));
        }
        Ok(c)
    }
    fn pattern(&self, n: &str) -> Result<CardDef, String> {
        let bytes = n.strip_prefix("FIX-").unwrap_or("").as_bytes();
        let row = match bytes { [b'U', a, b] if a.is_ascii_digit() && b.is_ascii_digit() => "FIX-Uxy", [b'B', a, b] if a.is_ascii_digit() && b.is_ascii_digit() => "FIX-Bxy", _ => return Err(format!("{n}: unknown card")) };
        let mut r = self.files.rows[row].clone();
        (r[5], r[6], r[9]) = ((bytes[1] - b'0').to_string(), (bytes[2] - b'0').to_string(), "none".into());
        r[0] = n.into();
        self.from_row(&r)
    }
    fn from_row(&self, r: &[String]) -> Result<CardDef, String> {
        let (kind, token) = match r[1].as_str() {
            "Unit" => (Kind::Unit, false), "Pilot" => (Kind::Pilot, false), "Command" => (Kind::Command, false), "Base" => (Kind::Base, false), "Resource" => (Kind::Resource, false),
            "Unit token" => (Kind::Unit, true), "EX Base token" => (Kind::Base, true), "EX Resource token" => (Kind::Resource, true),
            t => return Err(format!("{}: unknown card type {t}", r[0])),
        };
        let mut c = CardDef::new(&r[0], kind);
        c.token = token;
        c.colour = match r[2].as_str() { "blue" => Some(Colour::Blue), "green" => Some(Colour::Green), "red" => Some(Colour::Red), "white" => Some(Colour::White), "purple" => Some(Colour::Purple), _ => None };
        let n = |s: &str| s.trim_start_matches('+').parse().unwrap_or(0);
        let traits = |s: &str| s.split('(').skip(1).filter_map(|x| x.split(')').next()).map(String::from).collect::<Vec<_>>();
        (c.lv, c.cost, c.ap, c.hp, c.traits) = (Some(n(&r[3])), Some(n(&r[4])), n(&r[5]), n(&r[6]), traits(&r[7]));
        c.link = match r[8].strip_prefix('[') { Some(x) => vec![Link::Name(x.trim_end_matches(']').into())], None => traits(&r[8]).into_iter().map(Link::Trait).collect() };
        let extra = self.files.extra.get(&r[0]).cloned();
        // A text without an entry stays unimplemented, and no deck with it is accepted.
        if extra.is_some() || r[9].starts_with("none") { c.status = Status::Implemented }
        let x = extra.unwrap_or_default();
        if !x.names.is_empty() { c.names = x.names }
        if x.pilot.is_some() { (c.ap, c.hp, c.traits) = (0, 0, vec![]) }
        (c.terrain, c.pilot, c.keywords, c.abilities) = (x.terrain, x.pilot, x.keywords, x.abilities);
        Ok(c)
    }
    /// A database of every fixture and the given made-to-measure cards.
    pub fn db(&self, more: &[&str]) -> CardDb {
        let mut db = CardDb::new("FIX-EXB", "FIX-EXR");
        for n in self.numbers().iter().map(|s| s.as_str()).chain(more.iter().copied()) {
            if !db.has(n) { db.insert(self.card(n).unwrap()).unwrap() }
        }
        db
    }
    /// A random legal deck of fixtures, for random play.
    pub fn random_deck(&self, rng: &mut Rng) -> Deck {
        // Two colours at most, whatever colour a new fixture has.
        let fits = |n: &String| { let c = self.card(n).unwrap(); !c.token && c.kind != Kind::Resource && matches!(c.colour, None | Some(Colour::Blue | Colour::Purple)) };
        let mut pool = self.pool.get_or_init(|| self.numbers().into_iter().chain(EXTRA.map(String::from)).filter(fits).collect()).clone();
        rng.shuffle(&mut pool);
        let mut main = vec![];
        for n in pool { let k = 1 + rng.below(4); for _ in 0..k { if main.len() < 50 { main.push(n.clone()) } } }
        Deck { main, resources: vec!["FIX-RES".into(); 10], tokens: vec!["FIX-TOK".into(); 2], side: vec![] }
    }
}
/// Made-to-measure cards for random play.
pub const EXTRA: [&str; 11] = ["FIX-U22", "FIX-U33", "FIX-U25+Blocker", "FIX-U33+Breach2", "FIX-U22+FirstStrike", "FIX-U22+Suppression", "FIX-U25+Repair2", "FIX-U22+Support1", "FIX-U33+HighManeuver", "FIX-B05", "FIX-B25"];
