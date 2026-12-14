# Gundam TCG Deck Manager — Design (2026-12-12)

## Intent
A simpler ExBurst-style deck manager for the Gundam Card Game (Bandai). Built first for Jadrien and his friend at shop battles, but designed so more players can sign up later and so Jadrien can keep shipping updates easily. Should feel like Ascend: clean, simple, professional, dark UI (without Ascend's RPG layer).

## Goals
- Deck builder with rule checks (50 main; resource deck optional, max 10; max 4 copies, max 2 colours)
- Collection tracker: owned vs needed per deck, to-buy list linking to YUYU-TEI (yen)
- Meta: top-8 decklists from official BANDAI TCG+ JP results, filter by colour, copy into my decks, see missing cards
- Deck stats: cost curve, colour split, type breakdown, "Draw 5" test hand
- Shop battle log: W/L per deck and per opponent matchup, win rates
- Multi-user: accounts; users follow each other. **Mutual follow = friends.** Each deck has a visibility the owner picks: **Public** (anyone, incl. via link), **Friends** (mutual follows only), **Only me**. Default for new decks: Friends. Profile shows the decks the viewer is allowed to see.
- Seeded with Jadrien's Aerial red-green list and owned/needed state (main deck only)

## Non-goals (v1)
- Prices fetched automatically (links to YUYU-TEI only)
- Playing games online / full goldfish simulator
- Native mobile app (responsive web / installable PWA instead)

## Anti-goals
- Cluttered ExBurst-style density; anything that needs explaining to use
- Re-hosting Bandai card images or anything that breaks when the app grows

## Constraints
- Personal Netlify + personal GitHub (NOT school GitHub)
- Browser cannot fetch Bandai/ExBurst/tcgtopdecks directly (CORS) → all scraping server-side
- Bandai pages are Next.js, server-rendered: deck lists + counts in HTML; card numbers only in image filenames
  `files.bandai-tcg-plus.com/card_image/GC-JA/{SET|P|SC01}/{CARD}[_suffix]_dummy_JP....png`, some with `batch_` prefix, `+` double-encoded (`%252B`). Extract with `/([A-Z]{2,4}\d{2}-\d{3})/`; `P` folder = alt art of same card.
- Card images: hotlink official URLs, never rehost. If the app goes public beyond friends, revisit (risk noted to user).
- Free tiers only

## Approaches considered
1. **Claude artifact** — instant, but no scheduled server fetching and no real multi-user accounts. Rejected.
2. **Netlify static site + Netlify Functions + Supabase (auth + Postgres)** — free, real accounts, row-level security, scales to many users, scheduled function for meta updates. **Chosen** (Claude's call; Jadrien approved the design).
3. Self-hosted server/proxy — most control, but upkeep and cost. Rejected.

## Architecture
- **Frontend:** Vite + React + TypeScript, Tailwind; PWA manifest. Deployed from personal GitHub repo → Netlify (auto-deploy on push = easy updates).
- **Backend:** Supabase — email magic-link auth, Postgres with RLS.
- **Jobs:** Netlify Scheduled Function (nightly) scrapes new BANDAI TCG+ GCG JA sanctioned top-8s → upserts `meta_decks`. Card database sync job (official card list) → `cards`.
- **Migrations** in repo (`supabase/migrations`) so schema changes ship with code.

## Data model (sketch)
- `cards` (id e.g. GD05-027, name_en, name_ja, colour, type [Unit/Pilot/Command/Base/Resource], cost, level, set, image_url)
- `profiles` (user id, display name)
- `follows` (follower, followee); friends = mutual
- `decks` (owner, name, colours, visibility: public/friends/private, share_slug)
- `deck_cards` (deck, card, qty, zone: main/resource)
- `collection` (user, card, owned_qty, ordered_qty)
- `meta_events` (source url, name, store, date) / `meta_decks` (event, placing, player, colours) / `meta_deck_cards`
- `battles` (user, deck, opponent_colours, opponent_note, result W/L/D, date)

## Screens
Tabs: Decks · Builder · Collection · Meta · Log (bottom nav on mobile).
- Builder: search (number/name/colour/type), live 50/10 counter, rule warnings, stats panel, Draw 5.
- Collection: per-deck needed list; global to-buy with YUYU-TEI search links; "ordered" state.
- Meta: event list → top-8 decks, colour filter, "Copy to my decks" → shows missing.
- Log: quick add W/L + opponent colours; win rate per deck and matchup.
- Friends: follow by username; mutual follows listed as friends; open a profile to see allowed decks.

## Seed data
Jadrien's Aerial deck (from memory, 2026-12-04) incl. owned/ordered/needed. CB green-red list: ask Jadrien.

## Left to the builder
- ExBurst / tcgtopdecks: check structure and terms before adding as sources; Bandai official is v1.
- Exact card-database source (official gundam-gcg.com card list vs scraping Bandai card pages).
- Visual details within "Ascend-like clean dark".
