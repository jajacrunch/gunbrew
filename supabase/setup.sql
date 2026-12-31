-- Gunbrew full database setup: paste this whole file into Supabase SQL Editor and Run once.
-- (Same as supabase/migrations/0001 to 0004 combined.)

-- Gundam deck manager schema. Deck entries are stored as jsonb [{cardId, qty, zone}].

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);

create table public.follows (
  follower_id uuid not null references public.profiles on delete cascade,
  followee_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);

create table public.decks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles on delete cascade,
  name text not null check (length(name) between 1 and 60),
  visibility text not null default 'friends' check (visibility in ('public','friends','private')),
  share_slug text not null unique default substr(md5(gen_random_uuid()::text), 1, 10),
  entries jsonb not null default '[]',
  updated_at timestamptz not null default now()
);
create index on public.decks (owner_id);

create table public.collection (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  card_id text not null,
  owned int not null default 0 check (owned >= 0),
  ordered int not null default 0 check (ordered >= 0),
  primary key (user_id, card_id)
);

create table public.battles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  deck_id uuid references public.decks on delete set null,
  deck_name text not null,
  event_type text not null default 'Shop Battle' check (length(event_type) between 1 and 40),
  opponent_colours text[] not null default '{}',
  opponent_note text,
  result text not null check (result in ('W','L','D')),
  played_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index on public.battles (user_id);

create table public.meta_events (
  id uuid primary key default gen_random_uuid(),
  source_url text not null unique,
  name text not null,
  store text,
  event_date date,
  created_at timestamptz not null default now()
);

create table public.meta_decks (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.meta_events on delete cascade,
  rank int not null,
  player text not null,
  colours text[] not null default '{}',
  entries jsonb not null default '[]',
  unique (event_id, rank)
);

-- friends = mutual follow
create function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from follows where follower_id = a and followee_id = b)
     and exists (select 1 from follows where follower_id = b and followee_id = a)
$$;

alter table public.profiles enable row level security;
alter table public.follows enable row level security;
alter table public.decks enable row level security;
alter table public.collection enable row level security;
alter table public.battles enable row level security;
alter table public.meta_events enable row level security;
alter table public.meta_decks enable row level security;

create policy "profiles readable" on public.profiles for select using (true);
create policy "own profile insert" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "own profile update" on public.profiles for update to authenticated using (id = auth.uid());

create policy "follows readable" on public.follows for select using (true);
create policy "follow as self" on public.follows for insert to authenticated with check (follower_id = auth.uid());
create policy "unfollow as self" on public.follows for delete to authenticated using (follower_id = auth.uid());

create policy "decks visible" on public.decks for select using (
  visibility = 'public'
  or owner_id = auth.uid()
  or (visibility = 'friends' and public.are_friends(owner_id, auth.uid()))
);
create policy "decks insert own" on public.decks for insert to authenticated with check (owner_id = auth.uid());
create policy "decks update own" on public.decks for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "decks delete own" on public.decks for delete to authenticated using (owner_id = auth.uid());

create policy "collection own" on public.collection for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "battles own" on public.battles for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "meta events readable" on public.meta_events for select using (true);
create policy "meta decks readable" on public.meta_decks for select using (true);

grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on public.profiles, public.follows, public.decks, public.collection, public.battles to authenticated;
grant execute on function public.are_friends(uuid, uuid) to anon, authenticated;
-- server functions (nightly meta sync, import) use the service role
grant all on all tables in schema public to service_role;

-- Price a player paid or expects to pay per copy, in yen
alter table public.collection add column price_yen int check (price_yen is null or price_yen >= 0);

-- Username-only accounts: create the profile in the same step as the login
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.raw_user_meta_data ? 'username' then
    insert into public.profiles (id, username) values (new.id, lower(new.raw_user_meta_data->>'username'));
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- "My decks" (built) vs "Want to build" (wishlist), deck notes, saved versions, and which version a match used
alter table public.decks add column if not exists status text not null default 'built' check (status in ('built', 'wishlist'));
alter table public.decks add column if not exists notes text not null default '' check (length(notes) <= 5000);
alter table public.decks add column if not exists versions jsonb not null default '[]';
alter table public.battles add column if not exists deck_version text;
-- copies of a card you want to own, for single cards added to the buy list
alter table public.collection add column if not exists wanted int not null default 0 check (wanted >= 0 and wanted <= 99);

-- Prices you've seen at card shops, per card version. Private to each user.
create table if not exists public.prices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  card_id text not null,
  art text,                                   -- alt art id (e.g. GD05-017_p1); null = normal version
  shop text not null check (char_length(shop) between 1 and 60),
  price_yen int not null check (price_yen >= 0 and price_yen <= 10000000),
  seen_on date not null default current_date,
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists prices_user_card on public.prices (user_id, card_id);

-- the most you'll pay for one version
create table if not exists public.price_targets (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  version text not null,                      -- art id, or card id for the normal version
  card_id text not null,
  art text,
  max_yen int not null check (max_yen > 0 and max_yen <= 10000000),
  primary key (user_id, version)
);

alter table public.prices enable row level security;
alter table public.price_targets enable row level security;
create policy "prices own" on public.prices for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "price targets own" on public.price_targets for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.prices, public.price_targets to authenticated;
grant all on public.prices, public.price_targets to service_role;

-- where you saw a price (from your phone's GPS), so the shop can be filled in next time
alter table public.prices add column if not exists lat double precision check (lat is null or lat between -90 and 90);
alter table public.prices add column if not exists lng double precision check (lng is null or lng between -180 and 180);

-- YUYU-TEI prices sent in by the Gunbrew Shortcut (fetched on the phone, since YUYU-TEI blocks servers). Public card prices, shared by everyone.
create table if not exists public.yyt_prices (
  card_id text primary key,
  listings jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.yyt_prices enable row level security;
create policy "yyt prices readable" on public.yyt_prices for select using (true);
grant select on public.yyt_prices to anon, authenticated;
grant all on public.yyt_prices to service_role;

-- lets the YUYU-TEI Shortcut save prices without a server secret; only well-formed card prices get in
create or replace function public.save_yyt_prices(rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 200 or pg_column_size(rows) > 500000 then
    raise exception 'bad input';
  end if;
  for r in select * from jsonb_array_elements(rows) loop
    if coalesce(r->>'card_id', '') !~ '^[A-Z]{1,5}[0-9]{0,2}-[0-9]{3}$' or jsonb_typeof(r->'listings') <> 'array' then continue; end if;
    insert into yyt_prices(card_id, listings, fetched_at) values (r->>'card_id', r->'listings', now())
    on conflict (card_id) do update set listings = excluded.listings, fetched_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.save_yyt_prices(jsonb) from public;
grant execute on function public.save_yyt_prices(jsonb) to anon, authenticated;
-- Online battles: one row per room. Moves go through battle_move, which only accepts a move made on the latest state.
create table if not exists public.battle_rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null check (code ~ '^[A-Z0-9]{6}$'),
  host uuid not null references auth.users(id) on delete cascade,
  guest uuid references auth.users(id) on delete set null,
  host_name text not null,
  guest_name text,
  host_deck jsonb not null,
  guest_deck jsonb,
  settings jsonb not null default '{}'::jsonb,
  state jsonb,
  version int not null default 0,
  takeback jsonb,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'over')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists battle_rooms_players on public.battle_rooms (host, guest, status);

alter table public.battle_rooms enable row level security;

-- players see their own rooms; open rooms can be found by code to join
drop policy if exists battle_rooms_read on public.battle_rooms;
create policy battle_rooms_read on public.battle_rooms for select to authenticated
  using (auth.uid() = host or auth.uid() = guest or (status = 'waiting' and guest is null));

drop policy if exists battle_rooms_create on public.battle_rooms;
create policy battle_rooms_create on public.battle_rooms for insert to authenticated
  with check (host = auth.uid() and guest is null and state is null and version = 0 and status = 'waiting');

drop policy if exists battle_rooms_delete on public.battle_rooms;
create policy battle_rooms_delete on public.battle_rooms for delete to authenticated using (host = auth.uid());

-- no direct updates: rooms change only through the functions below
grant select, insert, delete on public.battle_rooms to authenticated;
grant all on public.battle_rooms to service_role;

-- join an open room with a code
create or replace function public.join_battle(p_code text, p_name text, p_deck jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if pg_column_size(p_deck) > 20000 then raise exception 'deck too big'; end if;
  update battle_rooms set guest = auth.uid(), guest_name = left(p_name, 40), guest_deck = p_deck, updated_at = now()
   where code = upper(p_code) and status = 'waiting' and guest is null and host <> auth.uid()
   returning id into rid;
  if rid is null then raise exception 'Room not found, already full, or it''s your own room'; end if;
  return rid;
end $$;

-- save a move: only players, only on top of the latest version
create or replace function public.battle_move(p_id uuid, p_expected int, p_state jsonb, p_status text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_status not in ('playing', 'over') or pg_column_size(p_state) > 400000 then raise exception 'bad move'; end if;
  update battle_rooms set state = p_state, version = version + 1, status = p_status, takeback = null, updated_at = now()
   where id = p_id and version = p_expected and auth.uid() in (host, guest) and status <> 'over' and guest is not null;
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- ask the other player to take back your last move (or clear the request with null)
create or replace function public.battle_takeback(p_id uuid, p_request jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if pg_column_size(p_request) > 400000 then raise exception 'too big'; end if;
  update battle_rooms set takeback = p_request, updated_at = now()
   where id = p_id and auth.uid() in (host, guest) and status = 'playing';
end $$;

revoke all on function public.join_battle(text, text, jsonb) from public;
revoke all on function public.battle_move(uuid, int, jsonb, text) from public;
revoke all on function public.battle_takeback(uuid, jsonb) from public;
grant execute on function public.join_battle(text, text, jsonb) to authenticated;
grant execute on function public.battle_move(uuid, int, jsonb, text) to authenticated;
grant execute on function public.battle_takeback(uuid, jsonb) to authenticated;

-- live updates for both phones
do $$ begin
  alter publication supabase_realtime add table public.battle_rooms;
exception when duplicate_object or undefined_object then null; end $$;
-- YUYU-TEI prices brought in by the "Send to Gunbrew" bookmark. Safe to run more than once.
create table if not exists public.yyt_prices (
  card_id text primary key,
  listings jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.yyt_prices enable row level security;
drop policy if exists "yyt prices readable" on public.yyt_prices;
create policy "yyt prices readable" on public.yyt_prices for select using (true);
grant select on public.yyt_prices to anon, authenticated;
grant all on public.yyt_prices to service_role;

-- only signed-in players can save, and only well-formed card prices get in
create or replace function public.save_yyt_prices(rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 300 or pg_column_size(rows) > 600000 then
    raise exception 'bad input';
  end if;
  for r in select * from jsonb_array_elements(rows) loop
    if coalesce(r->>'card_id', '') !~ '^[A-Z]{1,5}[0-9]{0,2}-[0-9]{3}$' or jsonb_typeof(r->'listings') <> 'array'
       or jsonb_array_length(r->'listings') > 20 then continue; end if;
    insert into yyt_prices(card_id, listings, fetched_at) values (r->>'card_id', r->'listings', now())
    on conflict (card_id) do update set listings = excluded.listings, fetched_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.save_yyt_prices(jsonb) from public, anon;
grant execute on function public.save_yyt_prices(jsonb) to authenticated;
