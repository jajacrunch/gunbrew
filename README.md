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
4. Project URL and publishable key live in `src/config.ts`. On Netlify (Environment variables) add only:
   - `SUPABASE_SERVICE_ROLE_KEY`: the Supabase secret key (keep it secret)
5. In Supabase: Authentication > Sign In / Providers > Email: turn **Confirm email** off (accounts are username + password, no email is sent).
6. Redeploy. Create an account with a username and password. Every account starts empty.

## Shipping updates

- Push a branch and open a pull request. Netlify builds a preview link for it and CI runs the tests.
- Merge to `main` to update the live site.
- Database changes go in a new file in `supabase/migrations/` (e.g. `0002_add_x.sql`). Run it in the Supabase SQL editor when you merge.
- Export formats live in `src/lib/exportFormats.ts`. Add a new site there with a test.
- Card data: `npm update @deckodex/tcg-data` pulls the newest card list (it's updated weekly). The build regenerates `public/cards.json`.

## Where data comes from

- Cards and images: [Deckodex](https://deckodex.com/gundam) open dataset (MIT). Card names, text and art belong to Bandai.
- Top decks: BANDAI TCG+ Japanese sanctioned results. `netlify/functions/sync-meta.mts` checks nightly; users can also paste a results link on the Meta page.
