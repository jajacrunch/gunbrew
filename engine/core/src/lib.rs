//! Rules engine for the Gundam Card Game. See docs/DESIGN.md.
pub mod cards;
mod books;
mod check;
mod effects;
pub mod engine;
pub mod fixtures;
pub mod formats;
pub mod kept;
pub mod observe;
pub mod replay;
pub mod course;
pub mod ledger;
pub mod rules;
pub mod sets;
pub mod state;

pub use engine::{apply, legal_actions, new_game, Act, Action, Illegal};
pub use observe::observation;
pub use state::State;
