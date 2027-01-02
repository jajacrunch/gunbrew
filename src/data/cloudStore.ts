// Supabase-backed store: accounts, friends, shared meta.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Colour, Deck, DeckEntry, DeckStatus, DeckVersionData, Visibility } from '../lib/types'
import type { Battle, League, LeagueGame, MetaEvent, Profile, Room, Store } from './store'
import type { PriceEntry } from '../lib/prices'

interface DeckRow { id: string; owner_id: string; name: string; status?: DeckStatus; notes?: string; versions?: DeckVersionData[]; visibility: Visibility; share_slug: string; entries: DeckEntry[]; updated_at: string }
const toDeck = (r: DeckRow): Deck => ({ id: r.id, ownerId: r.owner_id, name: r.name, status: r.status ?? 'built', notes: r.notes ?? '', versions: r.versions ?? [], visibility: r.visibility, shareSlug: r.share_slug, entries: r.entries, updatedAt: r.updated_at })
interface PriceRow { id: string; card_id: string; art: string | null; shop: string; price_yen: number; seen_on: string; note: string | null; lat?: number | null; lng?: number | null }
const toPrice = (r: PriceRow): PriceEntry => ({ id: r.id, cardId: r.card_id, art: r.art, shop: r.shop, priceYen: r.price_yen, seenOn: r.seen_on, note: r.note ?? '', lat: r.lat ?? null, lng: r.lng ?? null })
const PRICE_COLS = 'id, card_id, art, shop, price_yen, seen_on, note'
// lat/lng come from migration 0007; keep working if it hasn't been run yet
const noLatLng = (e: { message: string } | null) => !!e && /\b(lat|lng)\b/.test(e.message)
interface BattleRow { id: string; deck_id: string | null; deck_name: string; deck_version?: string | null; event_type: string; opponent_colours: Colour[]; opponent_note: string | null; result: Battle['result']; played_on: string }
const toBattle = (r: BattleRow): Battle => ({ id: r.id, deckId: r.deck_id, deckName: r.deck_name, deckVersion: r.deck_version ?? null, eventType: r.event_type, opponentColours: r.opponent_colours, opponentNote: r.opponent_note ?? '', result: r.result, playedOn: r.played_on })

interface RoomRow { id: string; code: string; host: string; guest: string | null; host_name: string; guest_name: string | null; host_deck: Room['hostDeck']; guest_deck: Room['guestDeck']; settings: Room['settings']; state: unknown; version: number; takeback: Room['takeback']; status: Room['status']; updated_at: string }
const toRoom = (r: RoomRow): Room => ({ id: r.id, code: r.code, host: r.host, guest: r.guest, hostName: r.host_name, guestName: r.guest_name, hostDeck: r.host_deck, guestDeck: r.guest_deck, settings: r.settings ?? { takebacks: false }, state: r.state, version: r.version, takeback: r.takeback, status: r.status, updatedAt: r.updated_at })
interface LeagueRow { id: string; name: string; owner: string; season_start: string; season_end: string; created_at: string
  league_members: { user_id: string; profiles: { username: string } | null }[]
  league_games: { id: string; winner: string; loser: string; played_at: string; source: LeagueGame['source']; room_id: string | null }[] }
const toLeague = (r: LeagueRow): League => ({
  id: r.id, name: r.name, owner: r.owner, seasonStart: r.season_start, seasonEnd: r.season_end, createdAt: r.created_at,
  members: r.league_members.map(m => ({ userId: m.user_id, username: m.profiles?.username ?? 'Player' })),
  games: r.league_games.map(g => ({ id: g.id, winner: g.winner, loser: g.loser, playedAt: g.played_at, source: g.source, roomId: g.room_id })),
})
const roomCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('')
// live room channels, so a reaction can go out on the same connection
const liveRooms = new Map<string, ReturnType<SupabaseClient['channel']>>()
let myUid = ''

type Res<T> = { data: T | null; error: { message: string } | null }
function maybe<T>(res: Res<T>): T | null {
  if (res.error) throw new Error(res.error.message)
  return res.data
}
function check<T>(res: Res<T>): T {
  const d = maybe(res)
  if (d === null) throw new Error('No data returned')
  return d
}

export const USERNAME = /^[a-z0-9_]{3,20}$/
export const cleanUsername = (u: string) => u.trim().toLowerCase()

export function authMessage(raw: string): string {
  const m = raw.toLowerCase()
  if (m.includes('invalid login')) return 'Wrong username or password.'
  if (m.includes('already registered')) return 'That email already has an account. Sign in instead.'
  if (m.includes('database error saving new user')) return 'That username is taken.'
  if (m.includes('not confirmed')) return 'Confirm your email first, then sign in.'
  if (m.includes('signups not allowed')) return 'Sign-up is switched off right now.'
  if (m.includes('valid email') || m.includes('invalid email') || m.includes('email address')) return 'Enter a valid email address.'
  if (m.includes('at least') && m.includes('password')) return 'Password needs at least 6 characters.'
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many tries. Wait a minute and try again.'
  return raw
}

export function createCloudStore(url: string, anonKey: string): Store {
  const sb: SupabaseClient = createClient(url, anonKey)
  const uid = async () => (await sb.auth.getSession()).data.session?.user.id ?? null
  const requireUid = async () => { const id = await uid(); if (!id) throw new Error('Please sign in'); return id }

  const profilesById = async (ids: string[]): Promise<Profile[]> =>
    ids.length ? check(await sb.from('profiles').select('id, username').in('id', ids)) : []

  return {
    mode: 'cloud',
    async me() {
      const id = await uid(); if (!id) return null
      const p = maybe(await sb.from('profiles').select('id, username, created_at').eq('id', id).maybeSingle()) as { id: string; username: string; created_at?: string } | null
      return p ? { id: p.id, username: p.username, createdAt: p.created_at } : { id, username: '' }
    },
    async needsUsername() {
      const id = await uid(); if (!id) return false
      return !maybe(await sb.from('profiles').select('id').eq('id', id).maybeSingle())
    },
    async setUsername(name) {
      const id = await requireUid()
      const res = await sb.from('profiles').upsert({ id, username: name.trim().toLowerCase() })
      if (res.error) throw new Error(res.error.code === '23505' ? 'That username is taken' : 'Use 3–20 letters, numbers or _')
    },
    async signIn(id, password) {
      if (id.includes('@')) {
        const { error } = await sb.auth.signInWithPassword({ email: id.trim().toLowerCase(), password })
        if (error) throw new Error(authMessage(error.message))
        return
      }
      const res = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: id, password }) })
      const body = await res.json().catch(() => ({})) as { error?: string; access_token?: string; refresh_token?: string }
      if (!res.ok || !body.access_token || !body.refresh_token) throw new Error(body.error ?? 'Sign-in failed. Try again.')
      const { error } = await sb.auth.setSession({ access_token: body.access_token, refresh_token: body.refresh_token })
      if (error) throw new Error(authMessage(error.message))
    },
    async signUp(email, username, password) {
      const name = cleanUsername(username)
      if (!USERNAME.test(name)) throw new Error('Usernames are 3–20 letters, numbers or _.')
      if (maybe(await sb.from('profiles').select('id').eq('username', name).maybeSingle())) throw new Error('That username is taken.')
      const { data, error } = await sb.auth.signUp({ email: email.trim().toLowerCase(), password, options: { data: { username: name }, emailRedirectTo: window.location.origin } })
      if (error) throw new Error(authMessage(error.message))
      if (data.user && data.user.identities?.length === 0) throw new Error('That email already has an account. Sign in instead.')
      if (!data.session) throw new Error('Account made. Confirm your email from the message we sent, then sign in with your username.')
      // the database trigger creates the profile; fall back for older setups
      if (!maybe(await sb.from('profiles').select('id').eq('id', data.user!.id).maybeSingle())) {
        const res = await sb.from('profiles').insert({ id: data.user!.id, username: name })
        if (res.error) throw new Error(res.error.code === '23505' ? 'That username is taken.' : res.error.message)
      }
    },
    async resetPassword(email) {
      const { error } = await sb.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: window.location.origin })
      if (error) throw new Error(authMessage(error.message))
    },
    async updatePassword(password) {
      const { error } = await sb.auth.updateUser({ password })
      if (error) throw new Error(authMessage(error.message))
    },
    async signOut() { await sb.auth.signOut() },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange(event => cb(event))
      return () => data.subscription.unsubscribe()
    },

    async listDecks(ownerId) {
      const id = ownerId ?? await requireUid()
      return check(await sb.from('decks').select('*').eq('owner_id', id).order('updated_at', { ascending: false })).map(toDeck)
    },
    async getDeck(id) { const r = maybe(await sb.from('decks').select('*').eq('id', id).maybeSingle()); return r ? toDeck(r) : null },
    async getDeckBySlug(slug) { const r = maybe(await sb.from('decks').select('*').eq('share_slug', slug).maybeSingle()); return r ? toDeck(r) : null },
    async saveDeck(d) {
      const row = { name: d.name, visibility: d.visibility, entries: d.entries, updated_at: new Date().toISOString(), ...(d.status ? { status: d.status } : {}), ...(d.notes !== undefined ? { notes: d.notes } : {}), ...(d.versions ? { versions: d.versions } : {}) }
      const q = d.id ? sb.from('decks').update(row).eq('id', d.id) : sb.from('decks').insert(row)
      return toDeck(check(await q.select('*').single()))
    },
    async deleteDeck(id) { maybe(await sb.from('decks').delete().eq('id', id)) },

    async getCollection() {
      // works on older databases too: without the wanted / trade columns those lists just start empty
      let res = await sb.from('collection').select('card_id, owned, ordered, price_yen, wanted, trade')
      if (res.error && /trade/.test(res.error.message)) res = await sb.from('collection').select('card_id, owned, ordered, price_yen, wanted') as typeof res
      if (res.error && /wanted/.test(res.error.message)) res = await sb.from('collection').select('card_id, owned, ordered, price_yen') as typeof res
      const rows = check(res) as { card_id: string; owned: number; ordered: number; price_yen: number | null; wanted?: number; trade?: number }[]
      return Object.fromEntries(rows.map(r => [r.card_id, { owned: r.owned, ordered: r.ordered, priceYen: r.price_yen, wanted: r.wanted ?? 0, ...(r.trade != null ? { trade: r.trade } : {}) }]))
    },
    async setCollection(cardId, item) {
      const user_id = await requireUid()
      // can't offer more copies than you own
      if (item.trade && item.trade > item.owned) item = { ...item, trade: item.owned }
      if (item.owned === 0 && item.ordered === 0 && item.priceYen == null && !item.wanted && !item.trade) { maybe(await sb.from('collection').delete().eq('card_id', cardId).eq('user_id', user_id)); return }
      const row = { user_id, card_id: cardId, owned: item.owned, ordered: item.ordered, price_yen: item.priceYen ?? null, wanted: item.wanted ?? 0 }
      const full: typeof row & { trade?: number } = item.trade != null ? { ...row, trade: item.trade } : row
      let res = await sb.from('collection').upsert(full)
      if (res.error && /\btrade\b/.test(res.error.message)) {
        if (item.trade) throw new Error('The trade list needs a quick database update before it can save.')
        res = await sb.from('collection').upsert(row)
      }
      if (res.error && /wanted/.test(res.error.message)) {
        if (item.wanted) throw new Error('The buy list needs a quick database update. Run the latest SQL in Supabase.')
        const { wanted: _skip, ...rest } = row
        res = await sb.from('collection').upsert(rest)
      }
      maybe(res)
    },

    async listPrices() {
      let res = await sb.from('prices').select(`${PRICE_COLS}, lat, lng`).order('seen_on', { ascending: false })
      if (noLatLng(res.error)) res = await sb.from('prices').select(PRICE_COLS).order('seen_on', { ascending: false }) as typeof res
      return check(res).map(r => toPrice(r as PriceRow))
    },
    async savePrice(p) {
      const base = { card_id: p.cardId, art: p.art, shop: p.shop.trim(), price_yen: p.priceYen, seen_on: p.seenOn, note: p.note.trim() }
      const user_id = await requireUid()
      const run = (row: object, cols: string) => (p.id ? sb.from('prices').update(row).eq('id', p.id) : sb.from('prices').insert({ ...row, user_id })).select(cols).single()
      let res = await run(p.lat != null ? { ...base, lat: p.lat, lng: p.lng } : base, `${PRICE_COLS}, lat, lng`)
      if (noLatLng(res.error)) res = await run(base, PRICE_COLS) as typeof res
      return toPrice(check(res) as unknown as PriceRow)
    },
    async renameShop(ids, shop, at) {
      if (!ids.length) return
      let res = await sb.from('prices').update({ shop: shop.trim(), ...(at ?? {}) }).in('id', ids)
      if (at && noLatLng(res.error)) res = await sb.from('prices').update({ shop: shop.trim() }).in('id', ids)
      maybe(res)
    },
    async deletePrice(id) { maybe(await sb.from('prices').delete().eq('id', id)) },
    async listPriceTargets() {
      const rows = check(await sb.from('price_targets').select('card_id, art, max_yen')) as { card_id: string; art: string | null; max_yen: number }[]
      return rows.map(r => ({ cardId: r.card_id, art: r.art, maxYen: r.max_yen }))
    },
    async setPriceTarget(t) {
      const user_id = await requireUid(), version = t.art ?? t.cardId
      if (t.maxYen > 0) maybe(await sb.from('price_targets').upsert({ user_id, version, card_id: t.cardId, art: t.art, max_yen: t.maxYen }))
      else maybe(await sb.from('price_targets').delete().eq('user_id', user_id).eq('version', version))
    },

    async listBattles() { return check(await sb.from('battles').select('*').order('played_on', { ascending: false }).order('created_at', { ascending: false })).map(toBattle) },
    async addBattle(b) {
      return toBattle(check(await sb.from('battles').insert({
        deck_id: b.deckId, deck_name: b.deckName, deck_version: b.deckVersion ?? null, event_type: b.eventType, opponent_colours: b.opponentColours, opponent_note: b.opponentNote || null, result: b.result, played_on: b.playedOn,
      }).select('*').single()))
    },
    async deleteBattle(id) { maybe(await sb.from('battles').delete().eq('id', id)) },

    async listMeta() {
      const rows = check(await sb.from('meta_events').select('id, source_url, name, store, event_date, meta_decks(id, rank, player, colours, entries)')
        .order('event_date', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).limit(100)) as unknown as
        { id: string; source_url: string; name: string; store: string | null; event_date: string | null; meta_decks: { id: string; rank: number; player: string; colours: Colour[]; entries: DeckEntry[] }[] }[]
      return rows.map((r): MetaEvent => ({
        id: r.id, sourceUrl: r.source_url, name: r.name, store: r.store, eventDate: r.event_date,
        decks: [...r.meta_decks].sort((a, b) => a.rank - b.rank),
      }))
    },
    async importEvent(eventUrl) {
      const token = (await sb.auth.getSession()).data.session?.access_token
      if (!token) throw new Error('Please sign in')
      const res = await fetch('/api/import-event', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ url: eventUrl }) })
      const body = await res.json().catch(() => ({})) as { error?: string; result?: string; decks?: number; name?: string }
      if (!res.ok) throw new Error(body.error ?? `Import failed (${res.status})`)
      return body.result === 'skipped' ? 'Already imported' : body.result === 'empty' ? 'No decklists found on that page' : `Imported ${body.decks} decks from ${body.name}`
    },

    async findProfile(username) {
      return maybe(await sb.from('profiles').select('id, username').eq('username', username.trim().toLowerCase()).maybeSingle())
    },
    async follow(id) { maybe(await sb.from('follows').insert({ follower_id: await requireUid(), followee_id: id })) },
    async unfollow(id) { maybe(await sb.from('follows').delete().eq('follower_id', await requireUid()).eq('followee_id', id)) },
    async social() {
      const me = await requireUid()
      const out = check(await sb.from('follows').select('followee_id').eq('follower_id', me)) as { followee_id: string }[]
      const inc = check(await sb.from('follows').select('follower_id').eq('followee_id', me)) as { follower_id: string }[]
      const following = await profilesById(out.map(r => r.followee_id))
      const followers = await profilesById(inc.map(r => r.follower_id))
      const back = new Set(followers.map(p => p.id))
      return { following, followers, friends: following.filter(p => back.has(p.id)) }
    },

    async listLeagues() {
      return (check(await sb.from('leagues').select('*, league_members(user_id, profiles(username)), league_games(*)').order('created_at', { ascending: false })) as unknown as LeagueRow[]).map(toLeague)
    },
    async createLeague(name, memberIds, seasonEnd) { return check(await sb.rpc('create_league', { p_name: name, p_members: memberIds, p_end: seasonEnd })) as string },
    async addLeagueMember(leagueId, userId) { maybe(await sb.rpc('add_league_member', { p_league: leagueId, p_user: userId })) },
    async deleteLeagueGame(gameId) { maybe(await sb.rpc('delete_league_game', { p_game: gameId })) },
    async recordGame(leagueId, winner, loser, source, roomId) {
      return check(await sb.rpc('record_game', { p_league: leagueId, p_winner: winner, p_loser: loser, p_source: source, p_room: roomId ?? null })) as boolean
    },

    async createRoom(deck, settings) {
      const me = await requireUid()
      const name = (await this.me())?.username || 'Player'
      for (let i = 0; i < 5; i++) {
        const res = await sb.from('battle_rooms').insert({ code: roomCode(), host: me, host_name: name, host_deck: deck, settings }).select('*').single()
        if (!res.error) return toRoom(res.data as RoomRow)
        if (!/duplicate|unique/i.test(res.error.message)) throw new Error(res.error.message)
      }
      throw new Error('Could not make a room code, try again')
    },
    async joinRoom(code, deck) {
      const name = (await this.me())?.username || 'Player'
      const id = check(await sb.rpc('join_battle', { p_code: code.trim().toUpperCase(), p_name: name, p_deck: deck })) as string
      return toRoom(check(await sb.from('battle_rooms').select('*').eq('id', id).single()) as RoomRow)
    },
    async getRoom(id) {
      const r = maybe(await sb.from('battle_rooms').select('*').eq('id', id).maybeSingle()) as RoomRow | null
      return r ? toRoom(r) : null
    },
    async myRooms() {
      const me = await requireUid()
      return (check(await sb.from('battle_rooms').select('*').or(`host.eq.${me},guest.eq.${me}`).neq('status', 'over').order('updated_at', { ascending: false }).limit(10)) as RoomRow[]).map(toRoom)
    },
    async wonRooms() {
      const me = await requireUid()
      const rows = check(await sb.from('battle_rooms').select('*').or(`host.eq.${me},guest.eq.${me}`).eq('status', 'over').order('updated_at', { ascending: false }).limit(20)) as RoomRow[]
      return rows.map(toRoom).filter(r => (r.state as { winner?: number } | null)?.winner === (r.host === me ? 0 : 1))
    },
    async roomMove(id, expected, state, status) {
      return check(await sb.rpc('battle_move', { p_id: id, p_expected: expected, p_state: state, p_status: status })) as boolean
    },
    async roomTakeback(id, req) { maybe(await sb.rpc('battle_takeback', { p_id: id, p_request: req })) },
    async deleteRoom(id) { maybe(await sb.from('battle_rooms').delete().eq('id', id)) },
    roomEmote(id, text) {
      const c = liveRooms.get(id)
      void c?.send({ type: 'broadcast', event: 'emote', payload: { text, uid: myUid } })
    },
    watchRoom(id, onRoom, onPresence, onEmote) {
      let me = '', stopped = false
      let ch: ReturnType<typeof sb.channel> | null = null
      let rejoin: ReturnType<typeof setTimeout> | null = null
      // live updates, rejoined if the connection drops
      const join = async () => {
        if (stopped) return
        // both phones must share one topic for presence and reactions, so clear any leftover copy first
        await Promise.all(sb.getChannels().filter(x => x.topic === `realtime:room:${id}`).map(x => sb.removeChannel(x)))
        if (stopped || ch) return
        const c = sb.channel(`room:${id}`, { config: { presence: { key: crypto.randomUUID() } } })
          .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'battle_rooms', filter: `id=eq.${id}` }, p => onRoom(toRoom(p.new as RoomRow)))
          .on('broadcast', { event: 'emote' }, p => { const e = p.payload as { text: string; uid: string }; if (e?.uid !== me) onEmote?.(e) })
          .on('presence', { event: 'sync' }, () => {
            const st = c.presenceState() as Record<string, { uid: string }[]>
            onPresence(Object.values(st).flat().filter(x => x.uid !== me).length)
          })
        ch = c
        liveRooms.set(id, c)
        c.subscribe(status => {
          if (status === 'SUBSCRIBED') { void c.track({ uid: me }); void poll() }
          if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') && !stopped && ch === c) {
            // clear first: removing a dead channel fires CLOSED again straight away
            ch = null
            if (liveRooms.get(id) === c) liveRooms.delete(id)
            void sb.removeChannel(c)
            // wait for the old channel to go before joining the same topic again
            if (!rejoin) rejoin = setTimeout(() => { rejoin = null; void join() }, 2000)
          }
        })
      }
      // and a check every few seconds, so a missed update never leaves the two phones apart
      const poll = async () => {
        if (stopped) return
        try {
          const { data } = await sb.from('battle_rooms').select('*').eq('id', id).maybeSingle()
          if (data && !stopped) onRoom(toRoom(data as RoomRow))
        } catch { /* offline: try again next tick */ }
      }
      let beat = 0
      const tick = setInterval(() => { if (document.visibilityState === 'visible' || ++beat % 5 === 0) void poll() }, 4000)
      const wake = () => { void poll(); if (!ch && !rejoin) void join() }
      window.addEventListener('online', wake)
      document.addEventListener('visibilitychange', wake)
      void uid().then(u => { me = u ?? ''; myUid = me; void join() })
      return () => {
        stopped = true
        clearInterval(tick)
        if (rejoin) clearTimeout(rejoin)
        if (ch && liveRooms.get(id) === ch) liveRooms.delete(id)
        window.removeEventListener('online', wake)
        document.removeEventListener('visibilitychange', wake)
        if (ch) void sb.removeChannel(ch)
      }
    },
  }
}
