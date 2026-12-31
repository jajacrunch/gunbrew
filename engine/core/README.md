# gundam-engine

A rules engine for the Gundam Card Game, in Rust. It plays the game as it legally stood on a given day, in a given region and format: the card pool, the banned and restricted list, the card texts and the rules of that day.

- **All 959 cards with an effect** of the English list of December 2026, from ST01 and GD01 to ST14 and GD06, and every card without one. A card is a short entry in [cards/sets/](cards/sets), so what it does can be read without reading the engine.
- **Refused, not guessed.** A card, a format or a day the engine doesn't know is refused with a reason. Nothing is approximated.
- **Duels, battle royales and team battles**, under the versions of the comprehensive rules from 1.0 to 1.10.0.
- **Built for bots.** Every choice is an explicit action from a list of legal ones. What a player may see is a view of its own, without hidden cards.
- **Reproducible.** The same seed and the same actions give the same game.

**Testing: all ten checks passed on 28 December 2026.** Results were written down from the official texts before the engine ran them. [How it was validated, and what that does not show](docs/VALIDATION.md).

## Try it

You need Rust; the version is fixed in `rust-toolchain.toml` and installs itself.

    cargo run --release -- fuzz --cards 100                    # 100 random games with real cards, checked at every step
    cargo run --release -- format constructed en 2026-07-24    # what a format allows on a day, and what is not known about it
    cargo run --release -- cards                               # the state of the card data
    cargo test                                                 # the whole test suite

As a library, `new_game` starts a game from two or more decks and a seed, `legal_actions(&state)` lists what may be done now and by whom, `apply(&mut state, action)` does it, and `observation(&state, player)` is all that this player may look at.

## Reading the code

| Path | Contents |
|---|---|
| [docs/DESIGN.md](docs/DESIGN.md) | how the engine works; start here |
| [docs/CARD_WRITING.md](docs/CARD_WRITING.md) | the language of the cards |
| `cards/sets/`, `cards/spec/` | the cards, and the cases that were written from their texts beforehand |
| `rules/` | the numbered rules with their tests, the switches between versions, the open questions |
| [HISTORY.md](HISTORY.md), `history/` | releases, lists, errata and rules by date, each with its source and how sure it is |

Bug reports are welcome, above all "this card doesn't do what its text says": give the card, the position and what should have happened.

## Card data

The entries hold facts: names, numbers, costs, AP, HP, traits, and what each effect does. The repository has no card images and doesn't reproduce the cards' texts or the rulebook; everything is said in this project's own words.

The code and tests were written with AI models, directed by one person. Development happens in a private repository, and this one receives clean copies of it.

## Licence

Copyright (C) 2026 F. Martin. Licensed under the [GNU Affero General Public License v3.0](LICENSE): you may use, change and share it, and if you distribute a changed version or run one as a network service, you must offer its source under the same licence.

## Unofficial

This is a non-commercial fan project. It isn't affiliated with or endorsed by Bandai, Sotsu or Sunrise. GUNDAM and the card names are their owners' property, and the licence covers this project's code only.
