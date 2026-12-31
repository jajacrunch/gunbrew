//! Gunbrew's bridge to gundam-engine. Every call takes and gives JSON text, so the web app never sees Rust types.
//! The engine is AGPL-3.0 (see ../core/LICENSE); so is this bridge.
use gundam::cards::CardDb;
use gundam::observe::{AskView, CardView, Observation};
use gundam::rules::{check_deck, Config, Deck, Mode};
use gundam::sets::Sets;
use gundam::{Action, State};
use serde::Serialize;
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

include!(concat!(env!("OUT_DIR"), "/sets.rs"));
const TABLE: &str = include_str!("../../core/cards/spec/cards.csv");
const PACKETS: &str = include_str!("../../core/cards/sets/packets.csv");
const UPSTREAM: &str = include_str!("../../UPSTREAM");

/// The card database, built once.
pub fn load() -> Result<CardDb, String> {
    let files: Vec<(String, String)> = SET_FILES.iter().map(|(n, t)| (n.to_string(), t.to_string())).collect();
    Ok(Sets::build(TABLE, PACKETS, &files)?.db)
}

fn config() -> Config { Config::current(Mode::Duel) }

#[derive(Serialize)]
struct Card<'a> {
    obj: u32, number: &'a str, rested: bool, damage: i32, ap: i32, hp: i32,
    keywords: Vec<(String, i32)>, linked: bool, new: bool, pilot: Option<Box<Card<'a>>>,
    given: Vec<String>, used: usize,
}
fn card(c: &CardView) -> Card<'_> {
    Card {
        obj: c.obj.0, number: &c.number, rested: c.rested, damage: c.damage, ap: c.ap, hp: c.hp,
        keywords: c.keywords.iter().map(|(k, n)| (format!("{k:?}"), *n)).collect(),
        linked: c.linked, new: c.new, pilot: c.pilot.as_deref().map(|p| Box::new(card(p))),
        given: c.given.iter().map(|g| format!("{:?}", g.0)).collect(), used: c.used.len(),
    }
}
fn cards(l: &[CardView]) -> Vec<Card<'_>> { l.iter().map(card).collect() }

fn ask(a: &AskView) -> Value {
    json!({
        "player": a.player, "why": a.why,
        "effect": a.effect.as_ref().map(|e| json!({ "card": e.card, "what": format!("{:?}", e.what) })),
        "options": a.options.as_ref().map(|o| o.iter().map(|(opt, name)| json!([opt, name])).collect::<Vec<_>>()),
        "min": a.min, "max": a.max, "picked": a.picked,
        "effects": a.effects.iter().map(|e| json!({ "card": e.card, "what": format!("{:?}", e.what) })).collect::<Vec<_>>(),
    })
}

/// What one player may see, as JSON.
pub fn view_json(o: &Observation) -> Value {
    json!({
        "viewer": o.viewer, "turn": o.turn, "active": o.active, "step": o.step, "outcome": o.outcome,
        "players": o.players.iter().map(|p| json!({
            "player": p.player, "side": p.side, "level": p.level, "deck": p.deck, "resourceDeck": p.resource_deck,
            "hand": { "count": p.hand.count, "own": p.hand.own.iter().map(|(obj, n)| json!([obj.0, n])).collect::<Vec<_>>(), "known": p.hand.known },
            "resources": cards(&p.resources), "battle": cards(&p.battle), "trash": cards(&p.trash), "removal": cards(&p.removal),
        })).collect::<Vec<_>>(),
        "areas": o.areas.iter().map(|a| json!({ "side": a.side, "base": cards(&a.base), "shields": a.shields })).collect::<Vec<_>>(),
        "limbo": cards(&o.limbo),
        "battles": o.battles.iter().map(|(obj, t, b)| json!([obj.0, t, b])).collect::<Vec<_>>(),
        "ask": o.ask.as_ref().map(ask),
        "choices": o.choices.iter().map(|c| json!({ "turn": c.turn, "player": c.player, "why": c.why, "picked": c.picked,
            "effect": c.effect.as_ref().map(|e| e.card.clone()) })).collect::<Vec<_>>(),
    })
}

/// The bridge as plain Rust, so it can be tested without a browser.
pub struct Engine { db: CardDb }
impl Engine {
    pub fn new() -> Result<Engine, String> { Ok(Engine { db: load()? }) }
    /// Problems with a deck: wrong size, banned cards, and cards the engine doesn't know yet.
    pub fn check(&self, deck: &str) -> Result<Vec<String>, String> {
        let d: Deck = serde_json::from_str(deck).map_err(|e| e.to_string())?;
        let cfg = config();
        let mut bad = check_deck(&self.db, &cfg, &d);
        for n in d.main.iter().chain(&d.resources) {
            if let Err(e) = self.db.get(n, &cfg.date, &cfg.region) { let e = e.to_string(); if !bad.contains(&e) { bad.push(e) } }
        }
        Ok(bad)
    }
    pub fn start(&self, decks: &str, seed: u64) -> Result<State, String> {
        let d: Vec<Deck> = serde_json::from_str(decks).map_err(|e| e.to_string())?;
        gundam::new_game(&self.db, config(), &d, seed).map_err(|e| e.join("\n"))
    }
}
pub fn actions_json(s: &State, player: usize) -> String { serde_json::to_string(&s.legal_actions_for(player)).unwrap() }
pub fn apply_json(s: &mut State, action: &str) -> Result<(), String> {
    let a: Action = serde_json::from_str(action).map_err(|e| e.to_string())?;
    gundam::apply(s, a).map_err(|e| e.to_string())
}
/// The abilities a card on the field can use now, as text, for the "Use ability" buttons.
pub fn abilities_json(s: &State, player: usize, obj: u32) -> String {
    let offered: Vec<usize> = s.legal_actions_for(player).iter().filter_map(|a| match a.act {
        gundam::Act::Activate(o, i) if o.0 == obj => Some(i), _ => None }).collect();
    serde_json::to_string(&offered).unwrap()
}

// ---------- browser ----------
#[wasm_bindgen]
pub struct Cards(Engine);
#[wasm_bindgen]
impl Cards {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Result<Cards, JsError> { Engine::new().map(Cards).map_err(|e| JsError::new(&e)) }
    /// JSON list of problems; empty when the engine can play the deck.
    pub fn check(&self, deck: &str) -> Result<String, JsError> { self.0.check(deck).map(|b| serde_json::to_string(&b).unwrap()).map_err(|e| JsError::new(&e)) }
    pub fn upstream(&self) -> String { UPSTREAM.trim().to_string() }
}

#[wasm_bindgen]
pub struct Game(State);
#[wasm_bindgen]
impl Game {
    /// decks: JSON [{main:[...], resources:[...]}, {...}]; seed as a number
    pub fn start(cards: &Cards, decks: &str, seed: f64) -> Result<Game, JsError> {
        cards.0.start(decks, seed as u64).map(Game).map_err(|e| JsError::new(&e))
    }
    pub fn actions(&self, player: usize) -> String { actions_json(&self.0, player) }
    pub fn apply(&mut self, action: &str) -> Result<(), JsError> { apply_json(&mut self.0, action).map_err(|e| JsError::new(&e)) }
    pub fn view(&self, player: usize) -> String { view_json(&gundam::observation(&self.0, player)).to_string() }
    /// Log lines for this player from line `from` on.
    pub fn log(&self, player: usize, from: usize) -> String { serde_json::to_string(&self.0.log_from(player, from.min(self.0.log.len()))).unwrap() }
    pub fn copy(&self) -> Game { Game(self.0.clone()) }
}
