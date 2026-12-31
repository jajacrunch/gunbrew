use gundam::cards::{CardDb, CardDef, Kind};
use gundam::fixtures::{Fixtures, EXTRA};
use gundam::formats::{Allowed, Event, Format, Level};
use gundam::observe::Ev;
use gundam::replay::{random_game, Replay, Report, Secrecy};
use gundam::rules::{Config, Deck, Mode, Rules};
use gundam::sets::{random_deck, Sets};
use gundam::state::{Rng, Zone};
use std::collections::BTreeMap;
use std::path::Path;

mod fires;

/// The date of the games under older rules.
const DAY: &str = "2026-01-10";
/// For `hash`: the versions of the rules, each with a day on which it was in force; of 1.4.1 no day is known.
const DAYS: [(&str, &str); 13] = [("1.0", "2024-12-06"), ("1.0", "2025-07-15"), ("1.1.0", "2025-07-25"), ("1.1.1", "2025-08-22"), ("1.2.0", "2025-09-26"), ("1.3.0", "2025-10-24"), ("1.4.0", "2025-11-21"), ("1.5.0", "2026-01-30"),
    ("1.5.0", "2026-02-06"), ("1.6.0", "2026-04-24"), ("1.7.0", "2026-06-12"), ("1.8.0", "2026-07-10"), ("1.9.0", "2026-09-11")];
const USAGE: &str = "gundam fuzz [GAMES] [FIRST_SEED]   random games with fixture decks, invariants and replays checked; goes on after a failure
gundam fuzz --cards [GAMES] [FIRST_SEED]   the same with decks of the finished real cards
gundam fuzz --words [GAMES] [FIRST_SEED]   the same with decks full of cards about one word, <Repair> or a look at the deck for instance
gundam hash [--cards] [--steps] [GAMES] [FIRST_SEED]   random games on several days with all checks, and for each one number over every position, offer, action, view and
                                   log line; with --steps also what it was made of, step by step. The same lines before and after a change of the engine: nothing has changed
gundam replay FILE                 play a recorded game again and compare every state hash
gundam format NAME REGION DATE [LEVEL]   what a format allows: rules, list, waiting week, inferred and unknown facts
gundam fires ...                   one position for every effect in which it does something: `gundam fires` says how
gundam cards                       state of the real cards: what each packet file holds, unfinished cards, mistakes
gundam cards FILE                  the same for one packet file, or check a RON file of card definitions
The real cards are read from the folder cards/ of the current directory.";

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let num = |i: usize, d: u64| args.get(i).map_or(d, |a| a.parse().expect("a number"));
    let fx = Fixtures::new();
    let result = match args.first().map(|s| s.as_str()) {
        Some("fuzz") if args.get(1).is_some_and(|a| a == "--cards" || a == "--words") => fuzz(&fx, if args[1] == "--cards" { Decks::Cards } else { Decks::Words }, num(2, 1000), num(3, 0)),
        Some("fuzz") => fuzz(&fx, Decks::Fixtures, num(1, 1000), num(2, 0)),
        Some("hash") => {
            let (words, numbers): (Vec<&String>, Vec<&String>) = args[1..].iter().partition(|a| a.starts_with("--"));
            let n = |i: usize, d: u64| numbers.get(i).map_or(d, |a| a.parse().expect("a number"));
            match words.iter().find(|w| !["--cards", "--steps"].contains(&w.as_str())) { Some(w) => Err(format!("no option {w}")), None => hash(&fx, words.iter().any(|w| *w == "--cards"), words.iter().any(|w| *w == "--steps"), n(0, 100), n(1, 0)) }
        }
        Some("replay") if args.len() == 2 => replay(&args[1], &fx),
        Some("format") if (4..=5).contains(&args.len()) => format(&args[1..]),
        Some("fires") => fires::run(&args[1..]),
        Some("cards") if args.len() == 1 => Sets::read(Path::new("cards")).and_then(state),
        Some("cards") if args.len() == 2 => Sets::one(Path::new("cards"), Path::new(&args[1])).and_then(|s| s.map_or_else(|| definitions(&args[1]), state)),
        _ => Err(USAGE.into()),
    };
    if let Err(e) = result { eprintln!("{e}"); std::process::exit(1) }
}

/// LEVEL is store, newtype, official or championship.
fn format(a: &[String]) -> Result<(), String> {
    let level = match a.get(3).map_or("store", |l| l.as_str()) { "store" => Level::Store, "newtype" => Level::NewtypeChallenge, "official" => Level::Official, "championship" => Level::Championship, l => return Err(format!("no level \"{l}\"")) };
    let allowed = Allowed::on(&a[2], &a[1], Format::parse(&a[0])?, Event { level, before_july_list: false }).map_err(|e| e.join("\n"))?;
    print!("{}", allowed.report());
    Ok(())
}
/// Prints the state; a mistake is an error.
fn state(s: Sets) -> Result<(), String> {
    print!("{}", s.report());
    let k = s.mistakes().len();
    if k == 0 { Ok(()) } else { Err(format!("{k} mistakes")) }
}
fn definitions(file: &str) -> Result<(), String> { std::fs::read_to_string(file).map_err(|e| e.to_string()).and_then(|t| CardDb::new("", "").load(&t).map_err(|e| e.to_string())) }

/// The finished real cards; no card at all while any packet file holds a mistake.
fn cards() -> Result<CardDb, String> { Sets::read(Path::new("cards"))?.faultless() }
fn replay(file: &str, fx: &Fixtures) -> Result<(), String> {
    let r = Replay::read(&std::fs::read_to_string(file).map_err(|e| e.to_string())?)?;
    let db = if r.decks.iter().flat_map(|d| &d.main).all(|n| n.starts_with("FIX-")) { fx.db(&EXTRA) } else { cards()? };
    r.verify(&db).map(|s| println!("{} actions, every hash matches, winners {:?}", r.actions.len(), s.outcome))
}

#[derive(Clone, Copy, PartialEq)]
enum Decks { Fixtures, Cards, Words }
/// What the decks of `fuzz --words` are about: a word in the file of a card. Cards that work in the same way meet each other more often there than in a random deck.
const WORDS: [&str; 41] = ["Repair", "Breach", "Support", "FirstStrike", "Blocker", "Suppression", "HighManeuver", "once: true", "Fight", "Look(", "LookTake", "ExResources", "ForTurn", "StaysRested", "NextStart", "Reduce", "NoBattleDamage", "GuardShields",
    "PassDamage", "MayAttack", "MustBeAttacked", "CantAttack", "DeployTokens", "DeployPaying", "Plays(", "Supports(", "ActivateMain", "ActivateAction", "ToHand(It", "G Generation", "Shields", "OnTop", "Exile(", "Battling", "AnyMay", "Each", "Hp(", "Has(", "Linked", "Instead", "from: Some"];
/// A random deck with up to nine cards of its colours that have this word, four copies each.
fn word_deck(db: &CardDb, date: &str, region: &str, word: &str, rng: &mut Rng) -> Option<Deck> {
    let mut d = random_deck(db, date, region, rng)?;
    let colours: Vec<_> = d.main.iter().map(|n| db.get(n, date, region).unwrap().colour).collect();
    let mut about: Vec<&CardDef> = db.finished(date, region).into_iter().filter(|x| !x.token && x.kind != Kind::Resource && colours.contains(&x.colour) && format!("{x:?}").contains(word)).collect();
    rng.shuffle(&mut about);
    about.truncate(9);
    let (plain, front) = (d.clone(), about.iter().flat_map(|x| vec![x.number.clone(); 4]).collect::<Vec<_>>());
    d.main.retain(|n| !front.contains(n));
    d.main.splice(0..0, front);
    d.main.truncate(50);
    for t in about.iter().flat_map(|x| db.tokens_of(x, date, region).0) { if !d.tokens.contains(&t) { d.tokens.extend([t.clone(), t]) } }
    Some(if d.main.len() < 50 { plain } else { d })
}

/// Plays the game of a seed with random decks, under the version `old` and on its day if one is given; decks these rules refuse are dealt again.
/// The outer error means that no game can be dealt, the inner one that this game went wrong.
fn play(db: &CardDb, fx: &Fixtures, kind: Decks, seed: u64, old: Option<(&str, &str)>) -> Result<Result<Report, String>, String> {
    let mut rng = Rng::new(seed);
    let (mode, seats) = [(Mode::Duel, 2), (Mode::Duel, 2), (Mode::RoyaleLastStanding, 3), (Mode::RoyaleWinnerTakesAll, 4), (Mode::Team, 4)][seed as usize % 5];
    let word = if kind == Decks::Words { WORDS[rng.below(WORDS.len())] } else { "" };
    let mut tries = 0;
    loop {
        let old = old.filter(|_| tries < 200);
        let c = if let Some((version, day)) = old { Config::at(version, day, mode).unwrap() } else { Config::current(mode) };
        let deck = |rng: &mut Rng| match kind { Decks::Fixtures => Some(fx.random_deck(rng)), Decks::Cards => random_deck(db, &c.date, &c.region, rng), Decks::Words => word_deck(db, &c.date, &c.region, word, rng) }.ok_or("no two colours have 50 finished cards");
        let decks = (0..seats).map(|_| deck(&mut rng)).collect::<Result<_, _>>()?;
        match random_game(db, c, decks, seed, 20_000) { Err(e) if old.is_some() && e.contains("not known to rules") => tries += 1, r => return Ok(r) }
    }
}

/// FNV-1a over everything written to it.
struct Sum(u64);
impl std::fmt::Write for Sum { fn write_str(&mut self, s: &str) -> std::fmt::Result { for b in s.bytes() { self.0 = (self.0 ^ b as u64).wrapping_mul(0x100000001b3) } Ok(()) } }
fn sum(x: &dyn std::fmt::Debug) -> u64 { use std::fmt::Write; let mut h = Sum(0xcbf29ce484222325); write!(h, "{x:?}").unwrap(); h.0 }

/// One line for each game: its seed and a number over all that happened in it. Each step is chained to the one before, so with `steps` the first line that
/// differs is the place where two versions of the engine part, and its first number that differs says in what. The games are played with all checks, and
/// what these counted belongs to the number as well. A game that fails counts with its message.
fn hash(fx: &Fixtures, real: bool, steps: bool, games: u64, first: u64) -> Result<(), String> {
    let db = if real { cards()? } else { fx.db(&EXTRA) };
    for seed in first..first + games {
        // Two of three games under the present rules.
        let old = (seed % 3 == 2).then(|| DAYS[seed as usize / 3 % DAYS.len()]);
        // Before the pages about them there was no game for more than two.
        let r = match play(&db, fx, if real { Decks::Cards } else { Decks::Fixtures }, seed, old.filter(|o| seed % 5 < 2 || o.1 > "2025-07-11"))? { Ok(r) => r, Err(e) => { println!("{seed} {:016x} failed", sum(&e)); continue } };
        let mut s = gundam::engine::new_game(&db, r.replay.config.clone(), &r.replay.decks, r.replay.seed).map_err(|e| e.join("; "))?;
        let (mut chain, mut told) = (0, 0);
        for i in 0..=r.replay.actions.len() {
            let action = i.checked_sub(1).map(|i| r.replay.actions[i]);
            if let Some(a) = action { s.apply(a).map_err(|e| e.to_string())? }
            // Every seat and somebody without one. The order of the piles is not in the hash of a position.
            let viewers = 0..=s.seats.len();
            let parts = [
                ("action", sum(&action)), ("position", s.hash()), ("piles", sum(&s.seats.iter().map(|t| (&t.trash, &t.removal)).collect::<Vec<_>>())), ("offers", sum(&s.legal_actions())),
                ("own offers", sum(&viewers.clone().map(|v| s.legal_actions_for(v)).collect::<Vec<_>>())), ("views", sum(&viewers.clone().map(|v| s.observation(v)).collect::<Vec<_>>())),
                ("events", sum(&&s.log[told..])), ("log", sum(&viewers.map(|v| s.log_from(v, told)).collect::<Vec<_>>())),
            ];
            told = s.log.len();
            chain = sum(&(chain, parts));
            if steps { println!("{seed} step {i} {chain:016x} {}", parts.map(|p| format!("{} {:016x}", p.0, p.1)).join(", ")) }
        }
        let judge = (r.turns, r.secrecy.states, r.secrecy.steps, r.secrecy.swapped, &r.secrecy.parted, r.last.hash());
        println!("{seed} {:016x}", sum(&(chain, judge, &s.begun, &s.outcome, r.replay.texts, &r.replay.hashes)));
    }
    Ok(())
}

fn fuzz(fx: &Fixtures, kind: Decks, games: u64, first: u64) -> Result<(), String> {
    let real = kind != Decks::Fixtures;
    let db = if real { cards()? } else { fx.db(&EXTRA) };
    let (mut actions, mut turns, mut draws) = (0, 0, 0);
    let mut secret = Secrecy::default();
    // For each real card: decks that held it, and how often it came into play.
    let mut used: BTreeMap<String, (u32, u32)> = db.finished(DAY, "en").iter().filter(|_| real).map(|c| (c.number.clone(), (0, 0))).collect();
    // And how often each of its effects began.
    let mut begun: BTreeMap<(String, usize), u32> = BTreeMap::new();
    let mut failed: Vec<u64> = vec![];
    for seed in first..first + games {
        // Every fourth game under older rules.
        let r = play(&db, fx, kind, seed, (seed % 4 == 3).then(|| (Rules::VERSIONS[seed as usize / 4 % 12], DAY)))?;
        let r = match r { Ok(r) => r, Err(e) => { println!("seed {seed}: {e}"); failed.push(seed); continue } };
        actions += r.replay.actions.len();
        turns += r.turns;
        (secret.states, secret.steps, secret.swapped) = (secret.states + r.secrecy.states, secret.steps + r.secrecy.steps, secret.swapped + r.secrecy.swapped);
        for (k, n) in r.secrecy.parted { *secret.parted.entry(k).or_default() += n }
        draws += r.last.outcome.as_ref().unwrap().winners.is_empty() as u32;
        if real {
            for d in &r.replay.decks { let mut l = d.main.clone(); l.sort(); l.dedup(); for n in l { used.get_mut(&n).unwrap().0 += 1 } }
            for (&(d, i), n) in &r.last.begun { *begun.entry((r.last.defs[d].number.clone(), i)).or_default() += n }
            for e in &r.last.log {
                // A Unit, a Pilot or a Base has come into play when it is there, a Command when it is played.
                let Ev::Move { cards, from, to, .. } = e else { continue };
                for (d, _) in cards {
                    let c = &r.last.defs[*d];
                    if if c.kind == Kind::Command { *from == Zone::Hand && matches!(to, Zone::Limbo | Zone::Battle) } else { matches!(to, Zone::Battle | Zone::Base) } { if let Some(u) = used.get_mut(&c.number) { u.1 += 1 } }
                }
            }
        }
        if (seed + 1 - first) % 500 == 0 { println!("{} games", seed + 1 - first) }
    }
    println!("{} of {games} games from seed {first}: {actions} actions, {turns} turns, {draws} draws; no panic, no broken invariant, every replay matches", games - failed.len() as u64);
    println!("no leak: {} states compared, {} steps in two worlds, {} hidden cards changed", secret.states, secret.steps, secret.swapped);
    for (k, n) in secret.parted { println!("  parted {n} times: {k}") }
    if real { println!("cards, with the number of decks that held them and how often they came into play; behind the bar how often each effect began, - for a constant one, then the same of the effects it gives to others:") }
    for (n, (decks, play)) in used {
        let Ok(c) = db.get(&n, DAY, "en") else { continue };
        if c.kind == Kind::Resource || c.token { continue }
        let effects: Vec<String> = c.abilities.iter().chain(c.given()).enumerate().map(|(i, a)| if a.text.is_empty() { "-".into() } else { begun.get(&(n.clone(), i)).unwrap_or(&0).to_string() }).collect();
        println!("  {n} {decks} {play} | {}", effects.join(" "));
    }
    if failed.is_empty() { return Ok(()) }
    // Scripts read this line.
    println!("failed seeds: {}", failed.iter().map(u64::to_string).collect::<Vec<_>>().join(" "));
    Err(format!("{} of {games} games failed", failed.len()))
}
