# Gunbrew

Deck manager for the Gundam Card Game: deck builder with rule checks, collection and to-buy list (YUYU-TEI links), top decks from BANDAI TCG+, deck stats, a battle log split by event type, and friends.

## Run locally

```bash
npm install
npm run dev        # offline mode: everything is saved in your browser
npm test           # unit + component tests
scripts/test-db.sh # database security tests (needs a local Postgres; set PGHOST/PGPORT)
```

## Go online (accounts, friends, top decks)

1. Create a free project at supabase.com.
2. In the SQL editor, run each file in `supabase/migrations/` in order (0001, then 0002).
3. Authentication > URL configuration: set Site URL to your Netlify address.
4. On Netlify (Site settings > Environment variables) add:
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Supabase > Project settings > API)
   - `SUPABASE_SERVICE_ROLE_KEY` (same page; keep it secret)
5. Redeploy. Sign in and pick a username. Every account starts empty.

## Shipping updates

- Push a branch and open a pull request. Netlify builds a preview link for it and CI runs the tests.
- Merge to `main` to update the live site.
- Database changes go in a new file in `supabase/migrations/` (e.g. `0002_add_x.sql`). Run it in the Supabase SQL editor when you merge.
- Export formats live in `src/lib/exportFormats.ts`. Add a new site there with a test.
- Card data: `npm update @deckodex/tcg-data` pulls the newest card list (it's updated weekly). The build regenerates `public/cards.json`.

## Where data comes from

- Cards and images: [Deckodex](https://deckodex.com/gundam) open dataset (MIT). Card names, text and art belong to Bandai.
- Top decks: BANDAI TCG+ Japanese sanctioned results. `netlify/functions/sync-meta.mts` checks nightly; users can also paste a results link on the Meta page.
