//! The real cards. Printed values come from cards/spec/cards.csv, which is reviewed; what a text does comes from the packet files
//! in cards/sets/, written by hand. Both are read from disk when a program starts, so a change of card data needs no compiler.
//! A mistake costs the card its entry and nothing else: it stays unimplemented, and whoever asks for it is told file, line and reason.
use crate::cards::*;
use crate::rules::{csv, Deck};
use crate::state::Rng;
use ron::value::RawValue;
use serde::de::{Deserializer, MapAccess, Visitor};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::Path;

/// One file of cards/sets/ and the cards it answers for (cards/sets/packets.csv).
#[derive(Clone, Debug, Default)]
pub struct Packet {
    pub name: String,
    /// The cards with an effect, in the order of the table. Those without one need no entry.
    pub cards: Vec<String>,
    /// Those that cannot be written yet, with the block they wait for.
    pub waits: BTreeMap<String, String>,
    pub finished: Vec<String>,
    /// Each with file, line and card.
    pub mistakes: Vec<String>,
}
#[derive(Clone, Debug)]
pub struct Sets {
    /// Every card of the table; `CardDb::get` gives out the finished ones only.
    pub db: CardDb,
    pub packets: Vec<Packet>,
    /// Mistakes that belong to no packet: files without one, packets without a file.
    pub strays: Vec<String>,
}

/// A row of the table, by column.
type Row = BTreeMap<String, String>;
/// Columns a later text may print differently.
const PRINTED: [&str; 12] = ["name", "colour", "lv", "cost", "ap", "hp", "traits", "zone", "link", "pilot_name", "keywords", "also_names"];

/// One text of a card. Most cards have only one, in force on every day and in every region.
#[derive(Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
struct Text { /// Names the text gives the card beside the printed one (2-2-4).
    also_named: Vec<String>, keywords: Vec<(Keyword, i32)>, abilities: Vec<Ability>, valid: (Option<Date>, Option<Date>),
    #[serde(deserialize_with = "regions")] regions: Vec<String>, question: String, printed: BTreeMap<String, String> }

/// The entries of a packet file, each still unread, so that a mistake in one does not hide the others. A map of the standard library
/// would drop the first of two entries for one card without a word.
struct Entries<'a>(Vec<(String, &'a RawValue)>);
impl<'de: 'a, 'a> Deserialize<'de> for Entries<'a> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct Pairs;
        impl<'de> Visitor<'de> for Pairs {
            type Value = Entries<'de>;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result { f.write_str("card numbers with their texts, in braces") }
            fn visit_map<A: MapAccess<'de>>(self, mut m: A) -> Result<Entries<'de>, A::Error> { let mut out = vec![]; while let Some(e) = m.next_entry()? { out.push(e) } Ok(Entries(out)) }
        }
        d.deserialize_map(Pairs)
    }
}

impl Sets {
    /// Reads the folder `cards` of this repo: spec/cards.csv, sets/packets.csv and the packet files. An error means that one of the
    /// first two is wrong; mistakes in packet files are kept in `packets`.
    pub fn read(cards: &Path) -> Result<Sets, String> {
        let text = |p: &Path| std::fs::read_to_string(p).map_err(|e| format!("{}: {e}", p.display()));
        let (table, packets) = (text(&cards.join("spec/cards.csv"))?, text(&cards.join("sets/packets.csv"))?);
        let (mut files, mut strays) = (vec![], vec![]);
        for f in std::fs::read_dir(cards.join("sets")).map_err(|e| e.to_string())? {
            let path = f.map_err(|e| e.to_string())?.path();
            let name = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
            // Cards of later sets that a few test cases need. Only the test programs read them.
            if path.extension().is_none_or(|x| x != "ron") || name == "guests" { continue }
            match text(&path) { Ok(t) => files.push((name, t)), Err(e) => strays.push(e) }
        }
        files.sort();
        let mut out = Sets::build(&table, &packets, &files)?;
        strays.extend(out.packets.iter().filter(|p| !files.iter().any(|f| f.0 == p.name)).map(|p| format!("cards/sets/{}.ron: no such file", p.name)));
        out.strays.extend(strays);
        Ok(out)
    }
    /// The same from texts: the table, packets.csv, and the packet files by name.
    pub fn build(table: &str, packets: &str, files: &[(String, String)]) -> Result<Sets, String> {
        let table = rows(table).map_err(|e| format!("cards/spec/cards.csv: {e}"))?;
        let packets = plan(packets, &table).map_err(|e| format!("cards/sets/packets.csv: {e}"))?;
        let mut out = Sets { db: CardDb::new("EXB-001", "EXR-001"), packets, strays: vec![] };
        let mut why: BTreeMap<String, String> = BTreeMap::new();
        for (name, text) in files {
            let file = format!("cards/sets/{name}.ron");
            let Some(p) = out.packets.iter_mut().find(|p| p.name == *name) else { out.strays.push(format!("{file}: cards/sets/packets.csv has no such packet")); continue };
            let list = match ron_options().from_str::<Entries>(text) {
                Ok(l) => l.0,
                Err(e) => {
                    let e = format!("{file}:{}:{}: {}", e.span.start.line, e.span.start.col, e.code);
                    for n in &p.cards { why.insert(n.clone(), e.clone()); }
                    p.mistakes.push(e);
                    continue;
                }
            };
            for (n, raw) in &list {
                let at = raw.get_ron().as_ptr() as usize - text.as_ptr() as usize;
                let line = |rest: &str| 1 + text[..at + raw.get_ron().len() - rest.len()].matches('\n').count();
                let first = line(raw.get_ron().trim_start());
                let read = if !table.contains_key(n) { Err((first, "is not in cards/spec/cards.csv".into())) }
                    else if table[n]["has_effect"] != "yes" { Err((first, "has no effect, so it needs no entry".into())) }
                    else if !p.cards.contains(n) { Err((first, "belongs to another packet, see cards/sets/packets.csv".into())) }
                    else if list.iter().filter(|e| e.0 == *n).count() > 1 { Err((first, "has more than one entry".into())) }
                    else {
                        ron_options().from_str::<Vec<Text>>(raw.get_ron()).map_err(|e| (line(raw.get_ron()) + e.span.start.line - 1, e.code.to_string()))
                            .and_then(|t| defs(n, t, &table).map_err(|e| (first, e)))
                    };
                match read {
                    Ok(texts) => { for c in texts { out.db.insert(c).expect("checked in defs") } p.finished.push(n.clone()) }
                    Err((line, e)) => {
                        let e = format!("{file}:{line}: {n}: {}", e.strip_prefix(&format!("{n}: ")).unwrap_or(&e));
                        if p.cards.contains(n) { why.insert(n.clone(), e.clone()); }
                        if !p.mistakes.contains(&e) { p.mistakes.push(e) }
                    }
                }
            }
            for n in p.waits.keys().filter(|n| p.finished.contains(n)) { p.mistakes.push(format!("cards/sets/packets.csv: {n} is finished and still among the waiting cards")) }
        }
        for (n, r) in &table {
            if out.db.has(n) { continue }
            out.db.insert(printed(r)?).map_err(|e| format!("cards/spec/cards.csv: {e}"))?;
            if let Some(e) = why.get(n) { out.db.because(n, e) }
        }
        Ok(out)
    }
    /// One packet file alone, wherever it lies; its name says which packet it is. Nothing if there is no such packet.
    pub fn one(cards: &Path, file: &Path) -> Result<Option<Sets>, String> {
        let text = |p: &Path| std::fs::read_to_string(p).map_err(|e| format!("{}: {e}", p.display()));
        let name = file.file_stem().unwrap_or_default().to_string_lossy().into_owned();
        let mut out = Sets::build(&text(&cards.join("spec/cards.csv"))?, &text(&cards.join("sets/packets.csv"))?, &[])?;
        out.packets.retain(|p| p.name == name);
        if out.packets.is_empty() { return Ok(None) }
        out = Sets::build(&text(&cards.join("spec/cards.csv"))?, &text(&cards.join("sets/packets.csv"))?, &[(name.clone(), text(file)?)])?;
        out.packets.retain(|p| p.name == name);
        Ok(Some(out))
    }
    /// The state of the packets: a line of numbers for each, its unfinished cards, and every mistake with its line.
    pub fn report(&self) -> String {
        let mut out = String::new();
        for p in &self.packets {
            let open: Vec<String> = p.cards.iter().filter(|n| !p.finished.contains(n)).map(|n| p.waits.get(n).map_or(n.clone(), |b| format!("{n} (waits for block {b})"))).collect();
            out += &format!("{}: {} cards, {} finished, {} unfinished, {} of them waiting for a block, {} mistakes\n", p.name, p.cards.len(), p.finished.len(), open.len(), open.iter().filter(|o| o.contains('(')).count(), p.mistakes.len());
            if !open.is_empty() { out += &format!("  unfinished: {}\n", open.join(", ")) }
            for m in &p.mistakes { out += &format!("  MISTAKE {m}\n") }
        }
        for m in &self.strays { out += &format!("MISTAKE {m}\n") }
        out
    }
    /// Every mistake in the packet files.
    pub fn mistakes(&self) -> Vec<String> { self.strays.iter().chain(self.packets.iter().flat_map(|p| &p.mistakes)).cloned().collect() }
    /// For games that count: the cards, only if there is no mistake in any file.
    pub fn faultless(self) -> Result<CardDb, String> { let m = self.mistakes(); if m.is_empty() { Ok(self.db) } else { Err(m.join("\n")) } }
}

/// A random legal deck of finished cards in one or two colours, for random play; it depends on the cards and the state of `rng` alone.
/// Nothing if no two colours have enough cards.
pub fn random_deck(db: &CardDb, date: &str, region: &str, rng: &mut Rng) -> Option<Deck> {
    let all = db.finished(date, region);
    let of = |k: [Colour; 2]| all.iter().filter(|c| !c.token && c.kind != Kind::Resource && c.colour.is_some_and(|x| k.contains(&x))).copied().collect::<Vec<_>>();
    let five = [Colour::Blue, Colour::Green, Colour::Red, Colour::White, Colour::Purple];
    let mut pools: Vec<Vec<&CardDef>> = (0..5).flat_map(|i| (i..5).map(move |j| [five[i], five[j]])).map(of).filter(|p| p.len() * 4 >= 50).collect();
    if pools.is_empty() { return None }
    let mut pool = pools.swap_remove(rng.below(pools.len()));
    rng.shuffle(&mut pool);
    // Behind each of the Units that come first a card it links with, if there is one, so that linking is no rare event.
    let mut i = 0;
    while i < 8 {
        if let Some(j) = (i + 1..pool.len()).find(|&j| pool[i].links_with(pool[j], true)) { let pilot = pool.remove(j); i += 1; pool.insert(i, pilot) }
        i += 1;
    }
    // Eight cards four times, the others as often as chance will have it; then more copies of the first until there are fifty.
    let mut copies: Vec<usize> = (0..pool.len()).map(|i| if i < 8 { 4 } else { 1 + rng.below(4) }).collect();
    while copies.iter().sum::<usize>() < 50 { let k = copies.iter().position(|k| *k < 4).unwrap(); copies[k] += 1 }
    let mut main: Vec<String> = pool.iter().zip(&copies).flat_map(|(c, k)| vec![c.number.clone(); *k]).collect();
    main.truncate(50);
    let resources: Vec<&CardDef> = all.iter().filter(|c| !c.token && c.kind == Kind::Resource).copied().collect();
    let tokens: std::collections::BTreeSet<String> = pool.iter().filter(|c| main.contains(&c.number)).flat_map(|c| db.tokens_of(c, date, region).0).collect();
    Some(Deck { main, resources: (0..10).map(|_| resources[rng.below(resources.len())].number.clone()).collect(), tokens: tokens.into_iter().flat_map(|t| [t.clone(), t]).collect(), side: vec![] })
}

fn rows(text: &str) -> Result<BTreeMap<String, Row>, String> {
    let mut lines = csv(text).into_iter();
    let head = lines.next().unwrap_or_default();
    if let Some(c) = PRINTED.iter().chain(&["number", "type", "has_effect"]).find(|c| !head.iter().any(|h| h == *c)) { return Err(format!("no column {c}")) }
    let mut out = BTreeMap::new();
    for r in lines {
        if r.len() != head.len() { return Err(format!("{}: {} columns instead of {}", r[0], r.len(), head.len())) }
        let n = r[0].clone();
        let row: Row = head.iter().cloned().zip(r).collect();
        printed(&row)?;
        if out.insert(n.clone(), row).is_some() { return Err(format!("{n} is there twice")) }
    }
    Ok(out)
}
/// packets.csv: the packet, its cards as numbers or `first:last`, and those that wait, as `number/block`.
fn plan(text: &str, table: &BTreeMap<String, Row>) -> Result<Vec<Packet>, String> {
    let mut out: Vec<Packet> = vec![];
    for r in csv(text).into_iter().skip(1) {
        let [name, cards, waits] = r.as_slice() else { return Err(format!("{}: not three columns", r[0])) };
        let mut p = Packet { name: name.clone(), ..Packet::default() };
        for range in cards.split_whitespace() {
            let (a, b) = range.split_once(':').unwrap_or((range, range));
            if !table.contains_key(a) || !table.contains_key(b) || a > b || a.split('-').next() != b.split('-').next() { return Err(format!("{name}: {range} is no range of cards")) }
            p.cards.extend(table.range(a.to_string()..=b.to_string()).filter(|(_, r)| r["has_effect"] == "yes").map(|(n, _)| n.clone()));
        }
        for w in waits.split_whitespace() {
            let Some((n, block)) = w.split_once('/').filter(|(n, _)| p.cards.iter().any(|c| c == n)) else { return Err(format!("{name}: {w} is not a card of the packet with a block")) };
            p.waits.insert(n.into(), block.into());
        }
        out.push(p);
    }
    for (n, _) in table.iter().filter(|(_, r)| r["has_effect"] == "yes") {
        let k = out.iter().map(|p| p.cards.iter().filter(|c| *c == n).count()).sum::<usize>();
        if k != 1 { return Err(format!("{n} belongs to {k} packets")) }
    }
    Ok(out)
}

/// What is printed on a card. A card with an effect is not implemented yet.
fn printed(r: &Row) -> Result<CardDef, String> {
    let bad = |column: &str| format!("{}: {column} \"{}\" cannot be read", r["number"], r[column]);
    let (kind, token) = match r["type"].as_str() {
        "Unit" => (Kind::Unit, false), "Pilot" => (Kind::Pilot, false), "Command" => (Kind::Command, false), "Base" => (Kind::Base, false), "Resource" => (Kind::Resource, false),
        "Unit token" => (Kind::Unit, true), "Base token" => (Kind::Base, true), "EX Base token" => (Kind::Base, true), "EX Resource token" => (Kind::Resource, true), _ => return Err(bad("type")),
    };
    let mut c = CardDef::new(&r["number"], kind);
    (c.token, c.names) = (token, vec![r["name"].clone()]);
    c.status = match r["has_effect"].as_str() { "no" => Status::Implemented, "yes" => Status::Unimplemented, _ => return Err(bad("has_effect")) };
    c.colour = match r["colour"].as_str() { "blue" => Some(Colour::Blue), "green" => Some(Colour::Green), "red" => Some(Colour::Red), "white" => Some(Colour::White), "purple" => Some(Colour::Purple), "" => None, _ => return Err(bad("colour")) };
    let number = |column: &str| match r[column].as_str() { "" => Ok(None), s => s.strip_prefix('+').unwrap_or(s).parse::<i32>().map(Some).map_err(|_| bad(column)) };
    let traits: Vec<String> = r["traits"].split('(').skip(1).filter_map(|x| x.split(')').next()).map(String::from).collect();
    if traits.iter().map(|t| format!("({t})")).collect::<Vec<_>>().join(" ") != r["traits"] { return Err(bad("traits")) }
    (c.lv, c.cost, c.traits) = (number("lv")?, number("cost")?, traits);
    c.terrain = r["zone"].split_whitespace().map(String::from).collect();
    c.link = r["link"].split("; ").filter(|x| !x.is_empty()).map(|x| {
        let inner = |a: &str, b: &str| x.strip_prefix(a).and_then(|x| x.strip_suffix(b)).map(String::from);
        inner("[", "]").map(Link::Name).or_else(|| inner("(", ") trait").map(Link::Trait)).ok_or_else(|| bad("link"))
    }).collect::<Result<_, _>>()?;
    let (ap, hp) = (number("ap")?, number("hp")?);
    let part = !r["pilot_name"].is_empty();
    if (matches!(kind, Kind::Unit | Kind::Pilot) || part) && (ap.is_none() || hp.is_none()) { return Err(format!("{}: no AP or no HP", r["number"])) }
    let (ap, hp) = (ap.unwrap_or(0), hp.unwrap_or(0));
    // The traits of a Command with a Pilot part belong to that part (3-4-6-1).
    if part { c.pilot = Some(PilotPart { name: r["pilot_name"].clone(), traits: std::mem::take(&mut c.traits), ap, hp }) } else { (c.ap, c.hp) = (ap, hp) }
    Ok(c)
}

/// The texts of one entry, complete and accepted by the loader.
fn defs(n: &str, texts: Vec<Text>, table: &BTreeMap<String, Row>) -> Result<Vec<CardDef>, String> {
    if texts.is_empty() { return Err("an entry without a text".into()) }
    let mut all = CardDb::default();
    texts.into_iter().map(|t| {
        let mut row = table[n].clone();
        for (k, v) in t.printed {
            if !PRINTED.contains(&k.as_str()) { return Err(format!("no column \"{k}\" that a text could print differently")) }
            row.insert(k, v);
        }
        if t.keywords.is_empty() && t.abilities.is_empty() { return Err("a text that does nothing".into()) }
        let mut c = printed(&row)?;
        (c.status, c.keywords, c.abilities, c.valid, c.regions, c.question) = (Status::Implemented, t.keywords, t.abilities, t.valid, t.regions, t.question);
        for n in t.also_named {
            if n.trim() != n || n.is_empty() || c.names.contains(&n) { return Err(format!("\"{n}\" is no second name: it is empty, has blanks around it or is there already")) }
            c.names.push(n);
        }
        c.check()?;
        if let Some(t) = c.tokens().iter().find(|t| table.get(*t).is_none_or(|r| !["Unit token", "Base token"].contains(&r["type"].as_str()))) { return Err(format!("deploys {t}, which is not a Unit token or Base token of the table")) }
        words(&c, &row, table)?;
        all.insert(c.clone()).map_err(|e| e.to_string())?;
        Ok(c)
    }).collect()
}

const KEYWORDS: [(&str, Keyword); 7] = [("Repair", Keyword::Repair), ("Breach", Keyword::Breach), ("Support", Keyword::Support), ("Blocker", Keyword::Blocker),
    ("First Strike", Keyword::FirstStrike), ("High-Maneuver", Keyword::HighManeuver), ("Suppression", Keyword::Suppression)];
/// The words of a column: keywords with their numbers, and those in brackets.
type Words<'a> = (Vec<(Keyword, Option<i32>)>, Vec<&'a str>);
fn column(cell: &str) -> Result<Words<'_>, String> {
    let (mut keys, mut marks) = (vec![], vec![]);
    for w in cell.split(';').map(str::trim).filter(|w| !w.is_empty()) {
        if let Some(m) = w.strip_prefix('[').and_then(|w| w.strip_suffix(']')) { marks.push(m); continue }
        let name = w.trim_end_matches(|c: char| c.is_ascii_digit()).trim_end();
        let k = KEYWORDS.iter().find(|k| k.0 == name).ok_or_else(|| format!("the table has a word the loader does not know: {w}"))?.1;
        keys.push((k, w[name.len()..].trim().parse().ok()));
    }
    Ok((keys, marks))
}
/// The words in brackets that an effect stands for.
fn marks(a: &Ability) -> Vec<&'static str> {
    let mut out: Vec<&str> = match &a.on {
        When::Main => vec!["Main"], When::Action => vec!["Action"], When::MainAction => vec!["Main", "Action"], When::Burst => vec!["Burst"],
        When::ActivateMain => vec!["Activate Main"], When::ActivateAction => vec!["Activate Action"],
        When::On(on, Subject::This) => match on { On::Deployed => vec!["Deploy"], On::Attacks | On::AttacksPlayer => vec!["Attack"], On::Destroyed => vec!["Destroyed"], On::Paired => vec!["When Paired"], On::Linked => vec!["When Linked"], _ => vec![] },
        _ => vec![],
    };
    if a.once { out.push("Once per Turn") }
    // "When Paired" may ask for a kind of Pilot, which is no "During Pair".
    for n in &a.needs { match n { Need::Paired(_) if !out.contains(&"When Paired") => out.push("During Pair"), Need::Linked => out.push("During Link"), _ => {} } }
    // The words of an effect that this one gives to a card stand in the text as well.
    fn given<'a>(l: &'a [Static], out: &mut Vec<&'static str>) { for s in l { if let Static::Has(a) = s { out.extend(marks(a)) } } }
    fn ops(l: &[Op], out: &mut Vec<&'static str>) { for o in l { o.inner().into_iter().for_each(|l| ops(l, out)); if let Op::Give(_, s, _) = o { given(s, out) } } }
    if let When::Always(_, s) = &a.on { given(s, &mut out) }
    a.text.iter().for_each(|p| ops(p.ops(), &mut out));
    out
}
/// "[Deploy・Development 2]" is one word in the table: the event, and behind it what the entry has as `development: 2`. Gives back the events.
fn development<'a>(want: Vec<&'a str>, c: &CardDef, bad: &mut Vec<String>) -> Vec<&'a str> {
    let mut have: Vec<(&str, String)> = c.abilities.iter().filter(|a| a.development > 0).map(|a| (marks(a).first().copied().unwrap_or("?"), a.development.to_string())).collect();
    let events = want.into_iter().map(|w| {
        let Some((event, n)) = w.split_once("・Development ") else { return w };
        match have.iter().position(|h| h.0 == event && h.1 == n) { Some(i) => { have.remove(i); } None => bad.push(format!("the card has [{w}], the entry does not")) }
        event
    }).collect();
    bad.extend(have.iter().map(|(event, n)| format!("the entry has [{event}・Development {n}], the card does not")));
    events
}
/// Compares an entry with what the table says of the card's text, so that half a card is not taken for a whole one: the words in
/// brackets, the keywords it prints, and those its text names.
fn words(c: &CardDef, row: &Row, table: &BTreeMap<String, Row>) -> Result<(), String> {
    let ((own, want), (named, _)) = (column(&row["keywords"])?, column(&row["also_names"])?);
    let mut bad: Vec<String> = vec![];
    let want = development(want, c, &mut bad);
    let mut have: Vec<&str> = c.abilities.iter().flat_map(marks).collect();
    // <Support> is an [Activate Main] effect of its own.
    if own.iter().any(|k| k.0 == Keyword::Support) { have.push("Activate Main") }
    // What the effects say, in the words of the effect language.
    let text = format!("{:?}", c.abilities);
    // Marks that an effect only speaks of: it listens for a Command (GD04-066), asks whether one was activated in this turn (GD05-089) or activates one that
    // lies elsewhere (GD05-035); it asks which Units have an effect with that mark (GD03-037). A Command that activates its own [Main] from the Shields has to
    // have one, so that covers nothing.
    let other = text.replace("ActivateMain(Card)", "");
    let any = |l: &[&str]| l.iter().any(|x| other.contains(x));
    let speaks = |w: &str| match w {
        "Main" => any(&["Plays(", "ThisTurn(Command(", "ActivateMain("]), "Action" => any(&["Plays(", "ThisTurn(Command(", "ActivateAction("]),
        "Destroyed" => any(&["HasOn(Destroyed)"]),
        _ => false,
    };
    bad.extend(want.iter().filter(|w| !have.contains(w) && !speaks(w)).map(|w| format!("the card has [{w}], the entry does not")));
    let mut extra: Vec<&str> = have.into_iter().filter(|h| !want.contains(h)).collect();
    extra.sort();
    extra.dedup();
    bad.extend(extra.iter().map(|w| format!("the entry has [{w}], the card does not")));
    let show = |(k, n): (Keyword, Option<i32>)| { let name = KEYWORDS.iter().find(|x| x.1 == k).unwrap().0; n.map_or(format!("<{name}>"), |n| format!("<{name} {n}>")) };
    // What a Pilot prints below its name is a constant effect of the paired Unit (GD04-089).
    let below = c.abilities.iter().filter(|a| a.below && a.cond.is_none() && a.needs.is_empty()).flat_map(|a| match &a.on { When::Always(What::This, l) => l.as_slice(), _ => &[] });
    let below = below.filter_map(|s| match s { Static::Kw(k, n) if own.iter().any(|x| x.0 == *k) => Some((*k, *n)), _ => None });
    let printed: Vec<(Keyword, Option<i32>)> = c.keywords.iter().copied().chain(below).map(|(k, n)| (k, matches!(k, Keyword::Repair | Keyword::Breach | Keyword::Support).then_some(n))).collect();
    bad.extend(own.iter().filter(|k| !printed.contains(k)).map(|&k| format!("the card has {}, the list of keywords in the entry does not", show(k))));
    bad.extend(printed.iter().filter(|k| !own.contains(k)).map(|&k| format!("the list of keywords in the entry has {}, the card does not", show(k))));
    let says = |k: Keyword, n: Option<i32>| match n { Some(n) => text.contains(&format!("Kw({k:?}, {n})")) || n == 1 && text.contains(&format!("KwBy({k:?}, ")), None => text.contains(&format!("{k:?}")) };
    let token = |k: Keyword| c.tokens().iter().any(|t| table.get(t).is_some_and(|r| column(&r["keywords"]).is_ok_and(|w| w.0.iter().any(|x| x.0 == k))));
    // "When this Unit blocks" and "cannot block" speak of <Blocker> as well.
    let blocks = |k: Keyword| k == Keyword::Blocker && ["On(Blocks, ", "CantBlock"].iter().any(|w| text.contains(w));
    bad.extend(named.iter().filter(|&&(k, n)| !says(k, n) && !token(k) && !blocks(k)).map(|&k| format!("the text of the card names {}, the entry does not", show(k))));
    bad.extend(KEYWORDS.iter().filter(|(_, k)| says(*k, None) && !own.iter().chain(&named).any(|x| x.0 == *k)).map(|(n, _)| format!("an effect of the entry names <{n}>, the text of the card does not")));
    if bad.is_empty() { Ok(()) } else { Err(bad.join("; ")) }
}
