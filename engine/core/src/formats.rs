//! Formats: which cards, decks and rules hold on a day, in a region, at an event. Every day comes from history/facts.csv; the tables here
//! only say what a row means. What the facts leave open is refused, or told by `Allowed::unknown`, under the id of its row; what they
//! only infer is used and named by `Allowed::inferred`.
use crate::cards::*;
use crate::engine::new_game;
use crate::rules::*;
use crate::state::{Player, State};
use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

/// The day on which the history was read (AS_OF in tools/check_history.py).
const READ_ON: &str = "2026-12-24";

/// A row of history/facts.csv.
#[derive(Clone, Debug)]
pub struct Fact { pub id: String, pub kind: String, pub region: String, pub announced: Date, pub effective: Date, pub statement: String, pub confidence: String }
impl Fact {
    fn told(&self) -> String { format!("{}: {}", self.id, self.statement) }
    fn of(&self, region: &str) -> bool { self.region == "all" || self.region.split("; ").any(|r| r == region) }
}
pub fn facts() -> &'static [Fact] {
    static FACTS: OnceLock<Vec<Fact>> = OnceLock::new();
    FACTS.get_or_init(|| {
        let mut rows = csv(include_str!("../history/facts.csv")).into_iter();
        let head = rows.next().unwrap();
        let at = |c: &str| head.iter().position(|h| h == c).unwrap_or_else(|| panic!("facts.csv has no column {c}"));
        let at = ["id", "kind", "region", "announced_on", "effective_on", "statement", "confidence"].map(at);
        rows.map(|r| { let [id, kind, region, announced, effective, statement, confidence] = at.map(|i| r[i].clone()); Fact { id, kind, region, announced, effective, statement, confidence } }).collect()
    })
}
fn find(id: &str) -> Option<&'static Fact> { facts().iter().find(|f| f.id == id) }
fn fact(id: &str) -> &'static Fact { find(id).unwrap_or_else(|| panic!("facts.csv has no row {id}")) }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Format {
    Constructed,
    /// The events of May to July 2025 with cards of Edition Beta.
    BetaConstructed,
    /// With a sideboard; see `Match`.
    BestOfThree,
    /// Boosters alone, or with one starter; a Deck Build Box stands for the starter and the boosters (fmt-release-sc01).
    Sealed { starter: bool },
    /// The last player in the game wins, or the first who defeats another.
    BattleRoyale { last_standing: bool },
    TeamBattle,
    /// Three duels of two teams; `Allowed::check_team` for the decks, a game for each duel.
    ThreeOnThree,
}
impl Format {
    pub const NAMES: [(&'static str, Format); 9] = [("constructed", Format::Constructed), ("beta", Format::BetaConstructed), ("bo3", Format::BestOfThree),
        ("sealed", Format::Sealed { starter: false }), ("sealed-starter", Format::Sealed { starter: true }), ("royale-last", Format::BattleRoyale { last_standing: true }),
        ("royale-winner", Format::BattleRoyale { last_standing: false }), ("team", Format::TeamBattle), ("3on3", Format::ThreeOnThree)];
    pub fn parse(name: &str) -> Result<Format, String> {
        Format::NAMES.iter().find(|n| n.0 == name).map(|n| n.1).ok_or_else(|| format!("no format \"{name}\"; there are {}", Format::NAMES.map(|n| n.0).join(", ")))
    }
}
/// How high an event stands. The floor rules make new cards wait a week at some levels.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Level { Store, NewtypeChallenge, Official, Championship }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Event {
    pub level: Level,
    /// A regional of season 1 in July 2026 in en, which is Constructed: it was set before the list of that month and kept the one before.
    pub before_july_list: bool,
}

/// Which levels wait, by the document that says so. Its day is the row's announced_on; it holds until the next one of its region.
const WAITS: [(&str, &[Level]); 8] = [
    ("legal-7day-en", &[Level::Championship]), ("legal-7day-en-floor", &[Level::NewtypeChallenge, Level::Championship]),
    ("legal-7day-jp-2025", &[Level::NewtypeChallenge, Level::Championship]), ("legal-7day-jp-2026", &[Level::NewtypeChallenge, Level::Official, Level::Championship]),
    ("legal-7day-asia-2025", &[Level::Championship]), ("legal-7day-asia", &[Level::NewtypeChallenge, Level::Official, Level::Championship]), ("legal-7day-zh-tw", &[Level::NewtypeChallenge, Level::Official, Level::Championship]),
    ("legal-7day-th", &[Level::NewtypeChallenge, Level::Official, Level::Championship]),
];
/// Versions of such a document that nobody saw: the row, the last day on which the one before was seen, the day of the one after.
const UNSEEN: (&str, &str, &str) = ("tr-bcg-jp-mid", "2026-05-04", "2026-11-13");
/// In-force days that no row knows: the first day on which the version may have been in force, and the first on which it was seen.
const SEEN: [(&str, &str, &str); 2] = [("crdate-1.4.1-jp", "2026-01-01", "2026-01-19"), ("crdate-1.7.0-jp", "2026-05-22", "2026-06-28")];

/// What a row of a banned and restricted list says.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Means { AtMost(&'static str, usize), Pair(&'static str, &'static str), OneWithoutEffect }
const LIST: [(&str, Means); 8] = [
    ("list-2026-04-st02-016", Means::AtMost("ST02-016", 2)), ("list-2026-07-gd01-020", Means::AtMost("GD01-020", 0)),
    ("list-2026-07-pair-a", Means::Pair("GD01-008", "GD05-015")), ("list-2026-07-pair-b", Means::Pair("ST01-010", "ST05-010")),
    ("list-2026-07-vanilla", Means::OneWithoutEffect), ("list-2026-07-vanilla-later", Means::OneWithoutEffect),
    ("list-2026-09-vanilla", Means::OneWithoutEffect), ("list-2026-09-vanilla-day", Means::OneWithoutEffect),
];
pub fn means(id: &str) -> Option<Means> {
    if id == "list-gd06" { return Some(Means::OneWithoutEffect) }
    LIST.iter().find(|(row, _)| id.strip_prefix(row).and_then(|r| r.strip_prefix('-')).is_some_and(|r| Config::REGIONS.contains(&r))).map(|l| l.1)
}
/// The class of Units of which a deck may hold one number only.
pub fn without_effect(c: &CardDef) -> bool {
    c.kind == Kind::Unit && !c.token && (c.lv, c.cost, c.ap, c.hp) == (Some(2), Some(1), 2, 2) && c.keywords.is_empty() && c.abilities.is_empty()
}
/// The same day of the next week.
pub fn week_after(day: &str) -> Date {
    let n = |r: std::ops::Range<usize>| day[r].parse::<u32>().unwrap();
    let (mut y, mut m, mut d) = (n(0..4), n(5..7), n(8..10) + 7);
    let length = month_length(y, m);
    if d > length { (m, d) = (m + 1, d - length) }
    if m > 12 { (y, m) = (y + 1, 1) }
    format!("{y}-{m:02}-{d:02}")
}
fn section(region: &str) -> &'static str { if region == "jp" { "jp" } else { "en" } }
fn version(f: &Fact) -> &str { f.id.split('-').nth(1).unwrap() }
/// The rows of versions that may have been in force on this day already, while nobody knows whether they were.
fn doubtful(day: &str, region: &str) -> Vec<&'static Fact> { SEEN.iter().filter(|s| s.1 <= day && day < s.2).map(|s| fact(s.0)).filter(|f| f.region == section(region)).collect() }
/// The rules of a day, the facts that say so, and what is not known about them.
pub fn in_force(day: &str, region: &str) -> Result<(Rules, Vec<&'static Fact>, Vec<String>), String> {
    let mut used = vec![];
    let seen = |f: &Fact| SEEN.iter().find(|s| s.0 == f.id);
    let rows = || facts().iter().filter(move |f| f.id.starts_with("crdate-") && f.region == section(region));
    let first = |f: &'static Fact| seen(f).map_or(f.effective.as_str(), |s| s.2);
    let f = rows().filter(|f| !first(f).is_empty() && first(f) <= day).max_by_key(|f| first(f)).ok_or_else(|| format!("no rules are known to have been in force on {day}"))?;
    used.push(f);
    let mut open: Vec<String> = doubtful(day, region).into_iter().map(Fact::told).collect();
    if !["en", "jp"].contains(&region) { open.push(format!("{region}: no in-force day of any rules version is recorded; those of en are used (crdate-asia)")) }
    // Of one version it is known that both sections have the same text.
    if region == "asia-en" { used.push(fact("cr-asia-same")) }
    Ok((Rules::at(version(f), day)?, used, open))
}

/// What a format allows on a day, in a region, at an event.
#[derive(Clone, Debug)]
pub struct Allowed {
    /// For `new_game`; `start` checks the cards as well.
    pub config: Config,
    pub format: Format,
    pub event: Event,
    /// Boosters that each player opens.
    pub packs: Option<u32>,
    /// The rows of the banned and restricted list that hold.
    pub list: Vec<&'static Fact>,
    used: Vec<&'static Fact>,
    open: Vec<String>,
    /// Cards with an erratum of which nobody knows whether it holds in this region.
    errata: Vec<(String, &'static Fact)>,
}
/// The document that makes new cards wait at an event of this level, if there is one. An error if none was seen that would tell: a row, or
/// what is missing.
fn wait(day: &str, region: &str, level: Level) -> Result<Option<&'static Fact>, String> {
    if level == Level::Store { return Ok(None) }
    let of = WAITS.iter().map(|w| (fact(w.0), w.1)).filter(|(f, _)| f.region == region && f.announced.as_str() <= day).max_by_key(|(f, _)| &f.announced);
    match of {
        Some((f, levels)) if levels.contains(&level) => Ok(Some(f)),
        Some(_) if level != Level::NewtypeChallenge => Ok(None),
        Some((f, _)) => Err(if region == "en" { "tr-en-1.0".into() } else { f.id.clone() }),
        None => Err(format!("no floor rules for {region} from before this day were seen")),
    }
}
impl Allowed {
    /// An error gives every reason, each with the id of a fact where there is one.
    pub fn on(day: &str, region: &str, format: Format, event: Event) -> Result<Allowed, Vec<String>> {
        if !is_date(day) { return Err(vec![format!("\"{day}\" is not a date like 2026-12-24")]) }
        match region {
            "cn" => return Err(["list-cn", "err-cn", "cr-cn-history"].map(|f| fact(f).told()).to_vec()),
            "kr" => return Err(vec![fact("region-korea").told()]),
            r if !Config::REGIONS.contains(&r) => return Err(vec![format!("no region \"{region}\"")]),
            _ => {}
        }
        let one = |e: String| vec![e];
        let july = fact("list-2026-07-gd01-020-en").effective.as_str();
        if event.before_july_list && !(format == Format::Constructed && region == "en" && event.level == Level::Championship && day >= july && day[..7] == july[..7]) {
            return Err(one("list-2026-07-en-season: only regionals of season 1 in en, in Constructed, from the day of the list to the end of July 2026".into()));
        }
        let (mut used, mut open) = (vec![], vec![]);
        let set = |code: &str| fact(&format!("set-{code}-{region}")).effective.as_str();
        // What the format is called in the rows, and the row that has it in en if that is not named after the region.
        let (name, en) = match format {
            Format::BestOfThree => ("fmt-bo3", ""), Format::Sealed { .. } => ("fmt-sealed", ""), Format::BattleRoyale { .. } => ("fmt-royale", ""),
            Format::TeamBattle => ("fmt-team", "fmt-team-v1"), Format::ThreeOnThree => ("fmt-3on3", "fmt-3on3"), _ => ("", ""),
        };
        match format {
            Format::Constructed => {
                if day < set("st01") { return Err(one(format!("{} The first set came out on {}.", fact("fmt-constructed-start").told(), set("st01")))) }
                if day < set("gd01") { open.push(fact("fmt-constructed-start").told()) }
            }
            Format::BetaConstructed => {
                if region != "en" || &day[..7] < fact("fmt-beta-fri").effective.as_str() || &day[..7] > "2025-07" { return Err(one("fmt-beta-fri, fmt-beta-wknd: events in en from May to July 2025, no others are known".into())) }
                used.push(fact("pool-beta-numbers"));
                open.push(fact("pool-beta-text").told());
            }
            _ => {
                let row = [format!("{name}-{region}"), if region == "en" { en.into() } else { String::new() }, format!("{name}-other")];
                let f = row.iter().find_map(|id| find(id)).unwrap_or_else(|| panic!("facts.csv says nothing about {name} in {region}"));
                if f.confidence == "unknown" { return Err(one(f.told())) }
                if day < f.announced.as_str() { return Err(one(format!("{}: its page is of {}, and no general rules are known of the time before", f.id, f.announced))) }
            }
        }
        if format == Format::TeamBattle && event.level == Level::NewtypeChallenge {
            // Two on two at that level has rules of its own, ten Shields among them, and the engine has only those of the ordinary page.
            let rows = || facts().iter().filter(|f| f.id.starts_with("fmt-newtype-team-") && f.of(region));
            return Err(one(match rows().filter(|f| f.announced.as_str() <= day).max_by_key(|f| &f.announced) {
                Some(f) if f.confidence == "unknown" => f.told(),
                Some(f) => format!("{} This cannot be played here yet.", f.told()),
                None => { let f = rows().min_by_key(|f| &f.announced).unwrap(); format!("{}: its page is of {}, and nothing is known of such an event before", f.id, f.announced) }
            }));
        }
        if format == Format::BestOfThree {
            let seen = match region {
                "en" => format!("; the first events known to use it come in {} (fmt-bo3-use)", fact("fmt-bo3-use").effective),
                "jp" => format!("; a sheet for one event is of {} (fmt-bo3-expo)", fact("fmt-bo3-expo").announced),
                _ => String::new(),
            };
            open.push(format!("{name}-{region}: no page says from which day best of three is in use, only when its rules were published{seen}"));
        }
        if format == Format::TeamBattle && region == "jp" { open.push("deck-team-jp, list-team-jp: the day on which these two conditions began is not known".into()) }
        if day > READ_ON { open.push(format!("the history was read on {READ_ON}; what was announced later is not in it")) }

        let (mut rules, by, doubt) = in_force(day, region).map_err(one)?;
        if format == Format::TeamBattle && day >= fact("fmt-team-v2").announced.as_str() { rules = rules.with(Switch::TeamUnitLimit, true) }
        let sealed = matches!(format, Format::Sealed { .. });
        let mut list: Vec<&'static Fact> = vec![];
        if !sealed && format != Format::BetaConstructed {
            used.extend(["fmt-constructed", "rot-none", "list-unban", "legal-beta-now"].map(fact));
            if fact("pool-promos").of(region) { used.push(fact("pool-promos")) } else { open.push(fact("pool-promos-asia").told()) }
            open.push(fact("pool-promo-dates").told());
            for f in facts().iter().filter(|f| ["ban", "restrict", "suspend"].contains(&f.kind.as_str()) && f.id != "list-cn" && f.of(region)) {
                let first = if f.id == "list-gd06" { set("gd06") } else { f.effective.as_str() };
                if first.is_empty() || first > day || event.before_july_list && first >= july || f.id == "list-team-jp" { continue }
                if means(&f.id).is_none() { return Err(one(format!("{}: the program does not know what this row of the list means", f.id))) }
                list.push(f);
            }
        }
        match wait(day, region, event.level) {
            Ok(None) => used.push(fact("legal-release-day")),
            Ok(Some(_)) => {}
            Err(e) => open.push(format!("{} Whether a new card has to wait a week at this event is not known.", find(&e).map_or(e + ".", Fact::told))),
        }
        if region == "jp" && event.level != Level::Store && UNSEEN.1 <= day && day < UNSEEN.2 { open.push(fact(UNSEEN.0).told()) }
        used.extend(&list);
        used.extend(by);
        open.extend(doubt);
        let mode = match format { Format::TeamBattle => Mode::Team, Format::BattleRoyale { last_standing: true } => Mode::RoyaleLastStanding, Format::BattleRoyale { .. } => Mode::RoyaleWinnerTakesAll, _ => Mode::Duel };
        let shape = match format { Format::BestOfThree => Shape::Sideboard, Format::Sealed { starter: false } => Shape::Sealed30, Format::Sealed { .. } => Shape::Sealed50, _ => Shape::Constructed };
        let config = Config { rules, date: day.into(), region: region.into(), mode, shape, chooser: None };
        let errata = facts().iter().filter(|f| f.kind == "erratum" && f.confidence == "unknown" && f.of(region)).filter_map(|f| {
            let id: Vec<&str> = f.id.split('-').collect();
            let out = find(&format!("set-{}-{region}", id[1])).is_none_or(|s| !s.effective.is_empty() && s.effective.as_str() <= day);
            out.then(|| (format!("{}-{}", id[1], id[2]).to_uppercase(), f))
        }).collect();
        Ok(Allowed { config, format, event, packs: sealed.then_some(if region == "en" { 4 } else { 8 }), list, used, open, errata })
    }
    /// The facts this answer rests on that the history only infers.
    pub fn inferred(&self) -> Vec<&'static str> { self.used.iter().filter(|f| f.confidence == "inferred").map(|f| f.id.as_str()).collect() }
    /// What is not known about this answer. A line about one card says so; `unknown_with` leaves it out for decks without the card.
    pub fn unknown(&self) -> Vec<String> { self.open.iter().cloned().chain(self.errata.iter().map(|(n, f)| format!("{}: only for a deck with {n}. {}", f.id, f.statement))).collect() }
    pub fn unknown_with(&self, decks: &[&Deck]) -> Vec<String> {
        let held = copies(decks);
        self.open.iter().cloned().chain(self.errata.iter().filter(|(n, _)| held.contains_key(n.as_str())).map(|(_, f)| f.told())).collect()
    }
    pub fn report(&self) -> String {
        let c = &self.config;
        let ids = |l: Vec<&str>| if l.is_empty() { "none".into() } else { l.join(" ") };
        let mut out = format!("{:?}, {}, {}, {:?} event: rules {}, {:?}, {:?} deck\n", self.format, c.region, c.date, self.event.level, c.rules.version, c.mode, c.shape);
        if let Some(k) = self.packs { out += &format!("boosters for each player: {k}\n") }
        out += &format!("new cards wait a week: {}\n", self.waits().map_or("not known", |w| if w { "yes" } else { "no" }));
        out += &format!("list: {}\ninferred: {}\n", ids(self.list.iter().map(|f| f.id.as_str()).collect()), ids(self.inferred()));
        for u in self.unknown() { out += &format!("not known: {u}\n") }
        out
    }

    fn wait(&self) -> Result<Option<&'static Fact>, String> { wait(&self.config.date, &self.config.region, self.event.level) }
    /// Whether a card with a new number has to wait a week after its release; nothing if that is not known.
    pub fn waits(&self) -> Option<bool> { self.wait().ok().map(|w| w.is_some()) }
    /// Whether the set of this card is out, or the card in the pool of the format.
    pub fn released(&self, number: &str) -> Result<(), String> { self.release(number).map(|_| ()) }
    fn release(&self, number: &str) -> Result<&'static str, String> {
        if self.format == Format::BetaConstructed {
            if include_str!("../history/edition_beta.csv").lines().any(|l| l == number) { return Ok("") }
            return Err(format!("{number}: not in Edition Beta (pool-beta-numbers); the numbers of the demo decks, which may be used too, are not recorded"));
        }
        let row = format!("set-{}-{}", number.split('-').next().unwrap().to_lowercase(), self.config.region);
        let f = find(&row).ok_or_else(|| format!("{number}: no release day is recorded for its set"))?;
        if f.effective.is_empty() { return Err(format!("{number}: {}", f.told())) }
        if f.effective > self.config.date { return Err(format!("{number}: released on {} ({row})", f.effective)) }
        Ok(&f.effective)
    }
    fn in_first_week(&self, number: &str, since: &str) -> Option<String> {
        if since.is_empty() { return None }
        let free = week_after(since);
        if self.config.date >= free { return None }
        match self.wait() {
            Ok(None) => None,
            Ok(Some(f)) => Some(format!("{number}: new since {since}, usable at this event from {free} ({})", f.id)),
            Err(e) => Some(format!("{number}: new since {since}, and whether this event has a waiting period then is not known ({e})")),
        }
    }
    /// The cards of a deck, or of a whole team, against the list. `starter` adds the word about a starter deck as it was sold: it breaks the list by itself.
    fn on_list(&self, db: &CardDb, decks: &[&Deck], starter: bool) -> Vec<String> {
        let sold = |word: &'static str| if starter { word } else { "" };
        let copies = copies(decks);
        let class: Vec<&str> = copies.keys().copied().filter(|n| db.get(n, &self.config.date, &self.config.region).is_ok_and(without_effect)).collect();
        let (mut bad, mut told) = (vec![], false);
        for f in &self.list {
            match means(&f.id).unwrap() {
                Means::AtMost(n, most) => {
                    let k = copies.get(n).copied().unwrap_or(0);
                    if k > most && most == 0 { bad.push(format!("{n}: banned ({})", f.id)) }
                    else if k > most { bad.push(format!("{n}: {k} copies, at most {most} ({}){}", f.id, sold("; an unmodified ST02 starter deck may be played (list-2026-04-starters)"))) }
                }
                Means::Pair(a, b) => if copies.contains_key(a) && copies.contains_key(b) {
                    bad.push(format!("{a} and {b}: a banned pair ({})", f.id));
                },
                Means::OneWithoutEffect => if class.len() > 1 && !std::mem::replace(&mut told, true) {
                    bad.push(format!("{}: a banned pair, both Units of Lv.2, cost 1, AP 2 and HP 2 without an effect ({}){}", class.join(" and "), f.id,
                        if class == ["ST05-004", "ST05-009"] { sold("; an unmodified ST05 starter deck may be played (list-2026-07-starters)") } else { "" }));
                },
            }
        }
        bad
    }
    /// Every reason to refuse the deck of one player; empty means it is accepted. It names cards of the deck, so show it to the deck's owner only.
    pub fn check(&self, db: &CardDb, d: &Deck) -> Vec<String> {
        let mut bad = check_deck(db, &self.config, d);
        // What only one of two versions refuses hangs on a day that nobody knows.
        for f in doubtful(&self.config.date, &self.config.region) {
            let then = check_deck(db, &Config { rules: Rules::at(version(f), &self.config.date).unwrap(), ..self.config.clone() }, d);
            let hangs = |e: &String| format!("{e}; whether rules {} were in force by then is not known ({})", version(f), f.id);
            // What both refuse differs in the number of the version at most.
            let plain = |e: &String| [self.config.rules.version.as_str(), version(f)].iter().fold(e.clone(), |e, v| e.replace(&format!("rules {v}"), "rules"));
            let (now, later): (Vec<_>, Vec<_>) = (bad.iter().map(plain).collect(), then.iter().map(plain).collect());
            let new: Vec<String> = then.iter().filter(|e| !now.contains(&plain(e))).map(hangs).collect();
            for e in bad.iter_mut().filter(|e| !later.contains(&plain(e))) { *e = hangs(e) }
            bad.extend(new);
        }
        for n in copies(&[d]).keys() { match self.release(n) { Err(e) => bad.push(e), Ok(since) => bad.extend(self.in_first_week(n, since)) } }
        bad.extend(self.on_list(db, &[d], true));
        bad
    }
    /// Sealed: the cards of the deck against those that were opened.
    pub fn check_pool(&self, d: &Deck, opened: &[String]) -> Vec<String> {
        let pool = Deck { main: opened.to_vec(), ..Deck::default() };
        let pool = copies(&[&pool]);
        copies(&[d]).into_iter().filter_map(|(n, k)| { let has = pool.get(n).copied().unwrap_or(0); (k > has).then(|| format!("{n}: {k} copies in the deck, {has} opened")) }).collect()
    }
    /// What the decks of one team have to be like together: two in Team Battle, three in 3on3. Each deck needs `check` besides.
    pub fn check_team(&self, db: &CardDb, decks: &[Deck]) -> Vec<String> {
        let size = match self.format { Format::TeamBattle => 2, Format::ThreeOnThree => 3, _ => return vec![format!("{:?} has no teams", self.format)] };
        if decks.len() != size { return vec![format!("team: {} decks, this format has {size} decks", decks.len())] }
        let five = [Colour::Blue, Colour::Green, Colour::Red, Colour::White, Colour::Purple];
        let colours: Vec<BTreeSet<Colour>> = decks.iter().map(|d| copies(&[d]).keys().filter_map(|n| db.get(n, &self.config.date, &self.config.region).ok()?.colour).collect()).collect();
        let names = |s: &dyn Fn(Colour) -> bool| five.into_iter().filter(|c| s(*c)).map(|c| format!("{c:?}").to_lowercase()).collect::<Vec<_>>();
        let mut bad = vec![];
        if size == 3 {
            let none = names(&|c| !colours.iter().any(|s| s.contains(&c)));
            if !none.is_empty() { bad.push(format!("team: no {} (deck-3on3)", none.join(", "))) }
            for (i, j) in [(0, 1), (0, 2), (1, 2)] {
                if colours[i] == colours[j] { bad.push(format!("deck {} and deck {} have the same colours, {} (deck-3on3)", i + 1, j + 1, names(&|c| colours[i].contains(&c)).join(" and "))) }
            }
        } else if self.config.region == "jp" {
            let both = names(&|c| colours.iter().all(|s| s.contains(&c)));
            if !both.is_empty() { bad.push(format!("both decks have {} (deck-team-jp)", both.join(", "))) }
            let own: Vec<String> = decks.iter().flat_map(|d| self.on_list(db, &[d], false)).collect();
            bad.extend(self.on_list(db, &decks.iter().collect::<Vec<_>>(), false).into_iter().filter(|e| !own.contains(e)).map(|e| e + ", and the list counts for the team (list-team-jp)"));
        }
        bad
    }
    /// A game of this format, if every deck may be played in it. In Team Battle the first two decks are one team. `chooser` decides who goes
    /// first; without one it is drawn.
    pub fn start(&self, db: &CardDb, decks: &[Deck], seed: u64, chooser: Option<Player>) -> Result<State, Vec<String>> {
        let mut bad: Vec<String> = decks.iter().enumerate().flat_map(|(p, d)| self.check(db, d).into_iter().map(move |e| format!("P{}: {e}", p + 1))).collect();
        if self.format == Format::TeamBattle {
            for (i, team) in decks.chunks(2).enumerate() { bad.extend(self.check_team(db, team).into_iter().map(|e| format!("P{} and P{}: {e}", 2 * i + 1, 2 * i + 2))) }
        }
        if !bad.is_empty() { return Err(bad) }
        new_game(db, Config { chooser, ..self.config.clone() }, decks, seed)
    }
}
/// How often each number is in these decks, sideboards included. Printings of one number count together.
fn copies<'a>(decks: &[&'a Deck]) -> BTreeMap<&'a str, usize> {
    let mut out = BTreeMap::new();
    for n in decks.iter().flat_map(|d| d.main.iter().chain(&d.side)) { *out.entry(n.split('#').next().unwrap()).or_insert(0) += 1 }
    out
}

/// A best of three: two wins take it, the loser of a game chooses who begins the next one (fmt-bo3-first), and between games cards of the
/// main deck and the sideboard change places. The next match begins with the decks of `new` again.
#[derive(Clone, Debug)]
pub struct Match { allowed: Allowed, decks: [Deck; 2], results: Vec<Option<Player>>, chooser: Option<Player> }
impl Match {
    pub fn new(allowed: Allowed, db: &CardDb, decks: [Deck; 2]) -> Result<Match, Vec<String>> {
        if allowed.format != Format::BestOfThree { return Err(vec![format!("{:?} is not a best of three", allowed.format)]) }
        let bad: Vec<String> = decks.iter().enumerate().flat_map(|(p, d)| allowed.check(db, d).into_iter().map(move |e| format!("P{}: {e}", p + 1))).collect();
        if bad.is_empty() { Ok(Match { allowed, decks, results: vec![], chooser: None }) } else { Err(bad) }
    }
    /// The deck a player goes on with: the same cards, as many in the main deck as before.
    pub fn change(&mut self, p: Player, d: Deck) -> Result<(), String> {
        let sorted = |l: &[&Vec<String>]| { let mut l: Vec<String> = l.iter().flat_map(|l| l.iter().cloned()).collect(); l.sort(); l };
        let old = &self.decks[p];
        if self.results.is_empty() { return Err("no card changes places before the first game".into()) }
        if sorted(&[&old.main, &old.side]) != sorted(&[&d.main, &d.side]) || sorted(&[&old.resources]) != sorted(&[&d.resources]) { return Err("not the cards the match began with".into()) }
        if d.main.len() != old.main.len() { return Err(format!("{} cards in the main deck instead of {}", d.main.len(), old.main.len())) }
        self.decks[p] = d;
        Ok(())
    }
    /// The result of the game that was played; nothing for a draw, after which no rule says who chooses.
    pub fn record(&mut self, winner: Option<Player>) { self.results.push(winner); self.chooser = winner.map(|w| 1 - w) }
    /// Who chooses after a draw, as whoever runs the match has decided. After a win it is the loser: `start` refuses anybody else, until the loser is named.
    pub fn chooser(&mut self, p: Player) { self.chooser = Some(p) }
    pub fn winner(&self) -> Option<Player> { (0..2).find(|p| self.results.iter().filter(|r| **r == Some(*p)).count() == 2) }
    pub fn start(&self, db: &CardDb, seed: u64) -> Result<State, Vec<String>> {
        if self.winner().is_some() || self.results.len() == 3 { return Err(vec!["the match is over".into()]) }
        if !self.results.is_empty() && self.chooser.is_none() { return Err(vec!["fmt-bo3-first: nothing is said about who chooses after a draw; name somebody".into()]) }
        if let (Some(Some(w)), Some(p)) = (self.results.last(), self.chooser) {
            if p == *w { return Err(vec![format!("fmt-bo3-first: P{} has lost the last game and chooses, not P{}; somebody is named only after a draw", 2 - w, p + 1)]) }
        }
        self.allowed.start(db, &self.decks, seed, self.chooser)
    }
}
