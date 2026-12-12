# Gundam TCG Deck Manager Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A multi-user web app to build Gundam Card Game decks, track collections, browse official top-8 decklists, view deck stats and log shop battles.

**Architecture:** Vite/React/TS SPA on Netlify; Supabase for auth + Postgres with RLS; Netlify Scheduled Function scrapes BANDAI TCG+ JA results nightly. Pure logic (rules, stats, parsing) lives in `src/lib` with unit tests; UI is thin over it.

**Tech Stack:** Vite, React 18, TypeScript, Tailwind, React Router, @supabase/supabase-js, Vitest + Testing Library, Netlify Functions (Node 20), cheerio, Supabase CLI.

**Spec:** `docs/design.md`

## Global Constraints
- Main deck exactly 50, resource deck exactly 10, max 4 copies per card id (alt arts share the id), max 2 colours.
- Card id regex: `/([A-Z]{2,4}\d{2}-\d{3})/`. Alt-art (`P` folder, `_P`, `batch_`, `+`/`%2B`/`%252B` suffixes) → same id.
- Card images: hotlink `https://files.bandai-tcg-plus.com/card_image/GC-JA/...`; never download/rehost.
- Personal GitHub + personal Netlify only. Free tiers only.
- Secrets (`SUPABASE_SERVICE_ROLE_KEY`) only in Netlify env, never in client bundle.
- UI: clean dark theme, Ascend-like, no RPG elements. Bottom nav tabs: Decks · Builder · Collection · Meta · Log.

## Review Focus
1. Alt-art filenames (`GD01-008_P_dummy_JP_sample_260611.png`, `batch_GD05-020+_dummy_JP.png`, `%252B`) → must resolve to base id and merge counts. (Task 3)
2. Same card in two arts in one deck → 4-copy limit counts both. (Task 1)
3. Re-running the scraper on an already-imported event → no duplicate events/decks. (Task 6)
4. A one-way follower opening a friends-only deck, anyone opening a private deck, or a non-owner editing any deck → denied by RLS. (Task 4)
5. Meta deck containing a card id not yet in `cards` → still shown (placeholder name + image from URL), not dropped. (Tasks 6, 10)

---

### Task 1: Project scaffold + deck rules

**Files:**
- Create: `package.json`, `vite.config.ts`, `tailwind.config.ts`, `src/lib/types.ts`, `src/lib/rules.ts`
- Test: `src/lib/rules.test.ts`

**Interfaces:**
- Produces:
  - `type Colour = 'blue'|'green'|'red'|'white'|'purple'|'yellow'`
  - `type CardType = 'unit'|'pilot'|'command'|'base'|'resource'|'token'`
  - `interface Card { id: string; nameEn: string|null; nameJa: string|null; colour: Colour|null; type: CardType; cost: number|null; level: number|null; set: string; imageUrl: string }`
  - `interface DeckEntry { cardId: string; qty: number; zone: 'main'|'resource' }`
  - `interface RuleIssue { code: 'MAIN_SIZE'|'RESOURCE_SIZE'|'COPY_LIMIT'|'COLOUR_LIMIT'; message: string; cardId?: string }`
  - `validateDeck(entries: DeckEntry[], cards: Map<string, Card>): RuleIssue[]`

- [ ] **Step 1:** Scaffold Vite React-TS, add Tailwind, Vitest, Testing Library. `npm test` runs Vitest.
- [ ] **Step 2: Write failing tests** in `rules.test.ts`:
  - `valid 50/10 two-colour deck returns []`
  - `49 main → [{code:'MAIN_SIZE'}]`; `11 resource → RESOURCE_SIZE`
  - `5x GD05-027 → COPY_LIMIT with cardId 'GD05-027'`
  - `entries split as 3x + 2x of same id → COPY_LIMIT` (Review Focus 2)
  - `three colours present → COLOUR_LIMIT`; `colour null (resources) ignored`
- [ ] **Step 3:** Run `npm test` → FAIL.
- [ ] **Step 4:** Implement `validateDeck`; sum qty per cardId across entries.
- [ ] **Step 5:** `npm test` → PASS. Commit `feat: scaffold and deck rules`.

### Task 2: Deck stats + test hand

**Files:** Create `src/lib/stats.ts`; Test `src/lib/stats.test.ts`

**Interfaces:**
- Consumes: `Card`, `DeckEntry`
- Produces:
  - `costCurve(entries, cards): Record<number, number>` (main only; cost ≥7 bucketed as 7)
  - `colourSplit(entries, cards): Partial<Record<Colour, number>>`
  - `typeBreakdown(entries, cards): Partial<Record<CardType, number>>`
  - `drawHand(entries, n = 5, rng: () => number = Math.random): string[]` (main only, without replacement)
  - `missingCards(entries, owned: Map<string, number>): DeckEntry[]` (qty = needed − owned, >0 only)

- [ ] **Step 1: Failing tests:** curve sums to 50 for seed deck; `drawHand` with seeded rng returns 5 ids all in deck and never more copies than qty; `missingCards` on Aerial seed with owned map from spec returns exactly `2x GD05-027, 4x ST03-008, 4x GD05-085, 3x GD05-019, 1x GD05-020, 3x GD05-017` (GD05-017 counts ordered as not owned); empty owned map returns full deck.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (Fisher–Yates over expanded list). **Step 4:** Run → PASS. Commit.

### Task 3: BANDAI TCG+ parser

**Files:** Create `src/lib/bandai.ts`, `test/fixtures/bandai-tournament.html`; Test `src/lib/bandai.test.ts`

**Interfaces:**
- Produces:
  - `cardIdFromImageUrl(url: string): string|null` (decode URI repeatedly until stable, then regex)
  - `interface ParsedDeck { placing: number; player: string; cards: { cardId: string; qty: number; imageUrl: string }[] }`
  - `interface ParsedEvent { sourceUrl: string; name: string; store: string|null; date: string|null; decks: ParsedDeck[] }`
  - `parseTournament(html: string, sourceUrl: string): ParsedEvent`

- [ ] **Step 1:** Save the example page (spec URL) as fixture via `curl` (in its own dir; it's untrusted data).
- [ ] **Step 2: Failing tests:** each Review Focus 1 filename → base id; `_next/image?url=` wrapped URL → id; fixture parses to 8 decks, placing 1 player `ひょーが`, each main deck qty sum = 50, event name contains `ニュータイプチャレンジ`; two arts of same id in one deck merged into one entry.
- [ ] **Step 3:** Run → FAIL. **Step 4:** Implement with cheerio; locate each placing block and the `メインデッキ` section, pair each image with following count. **Step 5:** PASS. Commit.

### Task 4: Supabase schema, RLS, seed

**Files:** Create `supabase/migrations/0001_init.sql`, `supabase/seed.sql`, `supabase/tests/rls.test.sql` (pgTAP)

**Interfaces:**
- Produces tables per spec: `cards, profiles(username unique), follows(follower_id, followee_id, primary key both), decks(id, owner_id, name, visibility 'public'|'friends'|'private' default 'friends', share_slug unique), deck_cards(deck_id, card_id, qty, zone), collection(user_id, card_id, owned_qty, ordered_qty), meta_events(id, source_url unique, name, store, event_date), meta_decks(id, event_id, placing, player, colours text[]), meta_deck_cards(meta_deck_id, card_id, qty, image_url), battles(id, user_id, deck_id, opponent_colours text[], opponent_note, result 'W'|'L'|'D', played_on date)`
- SQL function `are_friends(a uuid, b uuid) returns boolean` (true iff a follows b AND b follows a)
- `deck_cards.card_id` NOT FK-constrained to `cards` (Review Focus 5)

- [ ] **Step 1: Failing pgTAP tests:** owner can CRUD own deck; `private` deck: owner only; `friends` deck: owner + mutual follows, NOT one-way followers; `public`: anyone incl. anon; only the owner can UPDATE/DELETE any deck; meta tables readable by all, writable only by service role.
- [ ] **Step 2:** `supabase test db` → FAIL. **Step 3:** Write migration + policies. **Step 4:** PASS.
- [ ] **Step 5:** `seed.sql`: function `seed_jadrien(user uuid)` inserting Aerial deck (50 main + 10 resource from spec) and collection (owned/ordered per spec). Commit.

### Task 5: Card database sync

**Files:** Create `netlify/functions/lib/cardSource.ts`, `netlify/functions/sync-cards.mts`, `test/fixtures/cardlist.html`; Test `netlify/functions/lib/cardSource.test.ts`

**Interfaces:**
- Produces: `parseCardList(html: string): Card[]`; scheduled function `sync-cards` (weekly, `@weekly`) upserting `cards` by id.

- [ ] **Step 1:** Recon the official card list at gundam-gcg.com (EN) for id, name, colour, type, cost, level; save a fixture page. If unusable, fall back to building `cards` from ids seen in meta scrapes with names from Bandai card detail pages. Record the choice in `docs/design.md`.
- [ ] **Step 2: Failing test:** fixture parses; `GD01-008` present with non-null colour and cost.
- [ ] **Step 3–4:** Implement, PASS. Commit.

### Task 6: Meta scraper job

**Files:** Create `netlify/functions/sync-meta.mts`, `netlify/functions/lib/metaStore.ts`; Test `netlify/functions/lib/metaStore.test.ts`

**Interfaces:**
- Consumes: `parseTournament`, `cardIdFromImageUrl`
- Produces: `upsertEvent(db, ev: ParsedEvent): Promise<'inserted'|'skipped'>`; scheduled `@daily`.

- [ ] **Step 1: Failing tests** (mock db): first call → `inserted`; same `sourceUrl` again → `skipped`, no new rows (Review Focus 3); deck colours derived from known cards; unknown card id kept (Review Focus 5).
- [ ] **Step 2:** Recon the GCG JA sanctioned tournament list page for new event URLs; job fetches list, then each unseen event (≤20 per run, 1 req/sec).
- [ ] **Step 3–4:** Implement, PASS. Commit.

### Task 7: App shell, auth, theme

**Files:** Create `src/main.tsx`, `src/App.tsx`, `src/lib/supabase.ts`, `src/components/BottomNav.tsx`, `src/pages/Login.tsx`, `src/theme.css`, `public/manifest.webmanifest`

- [ ] **Step 1:** Failing test: unauthenticated visit to `/decks` redirects to `/login`; nav renders 5 tabs in spec order.
- [ ] **Step 2:** Implement magic-link login, username setup on first login, protected routes, dark theme tokens. **Step 3:** PASS. Commit.

### Task 8: Decks list + Builder

**Files:** Create `src/pages/Decks.tsx`, `src/pages/Builder.tsx`, `src/components/CardSearch.tsx`, `src/components/StatsPanel.tsx`, `src/hooks/useDeck.ts`

**Interfaces:** Consumes `validateDeck`, stats functions.

- [ ] **Step 1:** Failing tests: search filters by id prefix, name, colour, type; adding a 5th copy shows COPY_LIMIT warning; counter shows `50/50 · 10/10`; Draw 5 shows 5 card images.
- [ ] **Step 2:** Implement (cards loaded once and cached in memory). **Step 3:** PASS. Commit.

### Task 9: Collection + to-buy

**Files:** Create `src/pages/Collection.tsx`, `src/lib/yuyutei.ts`; Test `src/lib/yuyutei.test.ts`

**Interfaces:** `yuyuteiSearchUrl(cardId: string): string` (verify current YUYU-TEI GCG search URL format during this task; test pins whatever is verified).

- [ ] **Step 1:** Failing tests: URL contains encoded card id; to-buy list = union of `missingCards` across user's decks, max needed per card (not summed); ordered cards shown separately.
- [ ] **Step 2–3:** Implement owned/ordered steppers, PASS. Commit.

### Task 10: Meta browser + copy deck

**Files:** Create `src/pages/Meta.tsx`, `src/pages/MetaDeck.tsx`

- [ ] **Step 1:** Failing tests: colour filter narrows list; "Copy to my decks" creates a private deck with identical entries and navigates to Builder; missing cards highlighted; unknown card renders with image and id.
- [ ] **Step 2–3:** Implement, PASS. Commit.

### Task 11: Battle log

**Files:** Create `src/pages/Log.tsx`, `src/lib/winrate.ts`; Test `src/lib/winrate.test.ts`

**Interfaces:** `winRates(battles): { byDeck: Record<string,{w:number;l:number;d:number;pct:number}>; byMatchup: Record<string, same> }` (matchup key = sorted opponent colours joined by `-`; pct excludes draws; 0 games → pct 0).

- [ ] **Step 1–3:** Tests, implement quick-add form (deck, opponent colours, W/L/D, date default today), PASS. Commit.

### Task 12: Friends + share links

**Files:** Create `src/pages/Friends.tsx`, `src/pages/SharedDeck.tsx`

- [ ] **Step 1:** Failing tests: follow by username; once mutual, friend's `public`+`friends` decks listed, `private` not; one-way follow shows only `public`; `/d/:slug` renders a public deck without login, otherwise "This deck is private"; visibility picker in Builder (Public/Friends/Only me), new decks start Friends.
- [ ] **Step 2–3:** Implement, PASS. Commit.

### Task 13: Deploy + update workflow

**Files:** Create `netlify.toml`, `README.md`, `.github/workflows/ci.yml`

- [ ] **Step 1:** `netlify.toml`: build `npm run build`, publish `dist`, functions dir, SPA redirect `/* /index.html 200`.
- [ ] **Step 2:** CI runs `npm test` + `npm run build` on PRs; Netlify deploy previews per branch.
- [ ] **Step 3:** README: how to ship an update (branch → PR → preview → merge), how to run migrations (`supabase db push`), env vars list.
- [ ] **Step 4:** Deploy; run `seed_jadrien` for Jadrien's account; verify Aerial deck shows 14 missing + 3 ordered. Commit.
