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
