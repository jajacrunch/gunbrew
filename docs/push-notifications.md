# Push when the app is closed (not built yet)

Today `src/lib/turnAlert.ts` pings only while Gunbrew is still running in the background.
Phones suspend background apps, so a closed or long-idle app gets nothing. That needs a server sender.

## Needed
1. **VAPID keys**: `npx web-push generate-vapid-keys`. Public key goes in `src/config.ts`; private key is a Supabase secret (never in git).
2. **Table** (new migration): `push_subscriptions (endpoint text primary key, user_id uuid references profiles, p256dh text, auth text, created_at timestamptz)`.
   RLS: a player can insert, read and delete only their own rows.
3. **Client**: after permission is granted, `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`
   and save it through a new store method `savePushSubscription` (local store: no-op). Delete it on sign out.
   Hook in at `askToPing()`, and re-save on app start for players who already said yes.
4. **Service worker**: add a `push` handler in `public/sw.js` that calls `showNotification` with `{ tag: 'turn:<room>', data: { url } }`.
   `notificationclick` is already there. Skip it if a window for that room is visible.
5. **Edge Function** `notify-turn`: triggered by a Database Webhook on `battle_rooms` UPDATE.
   Send only when the waiting player changes (`old.state->>'waiting'` differs from `new.state->>'waiting'`)
   or a takeback request appears. Look up that player's subscriptions, send with a Web Push library,
   delete rows that answer 404/410. Check a shared secret header so only the webhook can call it.

## Notes
- `state.waiting` (0 = host, 1 = guest) is already saved with every move.
- iPhone: web push only works after "Add to Home Screen" (iOS 16.4+).
- No Netlify deploy is needed for the function itself; the client and `sw.js` changes do need one.
