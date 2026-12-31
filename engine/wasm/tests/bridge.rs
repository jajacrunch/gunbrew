use gunbrew_engine::*;
use serde_json::Value;

#[test]
fn loads_cards_and_plays_random_games_through_json() {
    let t = std::time::Instant::now();
    let e = Engine::new().expect("cards load");
    eprintln!("load {:?}", t.elapsed());
    let db = load().unwrap();
    let cfg = gundam::rules::Config::current(gundam::rules::Mode::Duel);
    let mut rng = gundam::state::Rng::new(7);
    let mut finished = 0;
    for g in 0..40u64 {
        let a = gundam::sets::random_deck(&db, &cfg.date, &cfg.region, &mut rng).unwrap();
        let b = gundam::sets::random_deck(&db, &cfg.date, &cfg.region, &mut rng).unwrap();
        let decks = serde_json::to_string(&vec![a, b]).unwrap();
        let mut s = e.start(&decks, g).expect("start");
        let mut pick = g.wrapping_mul(2654435761);
        for _ in 0..4000 {
            let v = view_json(&gundam::observation(&s, 0));
            if !v["outcome"].is_null() { finished += 1; break }
            // whoever is asked acts; never concede
            let mut acts: Vec<Value> = vec![];
            for p in 0..2 { acts.extend(serde_json::from_str::<Vec<Value>>(&actions_json(&s, p)).unwrap().into_iter().filter(|a| a["act"] != "Concede")) }
            assert!(!acts.is_empty(), "no action offered");
            pick = pick.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            let a = &acts[(pick >> 33) as usize % acts.len()];
            apply_json(&mut s, &a.to_string()).expect("legal action applies");
        }
    }
    eprintln!("finished {finished}/40 in {:?}", t.elapsed());
    assert!(finished >= 30);
}

#[test]
fn every_gunbrew_card_number_is_known_or_explained() {
    let db = load().unwrap();
    let cfg = gundam::rules::Config::current(gundam::rules::Mode::Duel);
    let raw = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../public/cards.json")).unwrap();
    let cards: Vec<Value> = serde_json::from_str(&raw).unwrap();
    let mut by_set: std::collections::BTreeMap<String, (usize, usize)> = Default::default();
    let mut samples: Vec<String> = vec![];
    for c in &cards {
        let id = c["id"].as_str().unwrap();
        let set = c["set"].as_str().unwrap().to_string();
        let e = by_set.entry(set).or_default();
        e.1 += 1;
        match db.get(id, &cfg.date, &cfg.region) { Ok(_) => e.0 += 1, Err(err) => if samples.len() < 12 { samples.push(format!("{id}: {err}")) } }
    }
    for (s, (ok, all)) in &by_set { eprintln!("{s}: {ok}/{all}") }
    for s in &samples { eprintln!("  {s}") }
}
