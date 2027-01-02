-- Friends leagues: a season between friends. Safe to run again.
-- Everyone in a league can read it; all changes go through the functions below.
create table if not exists public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 40),
  owner uuid not null references public.profiles(id) on delete cascade,
  season_start date not null default current_date,
  season_end date not null,
  created_at timestamptz not null default now(),
  check (season_end >= season_start)
);

create table if not exists public.league_members (
  league_id uuid not null references public.leagues(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create index if not exists league_members_user on public.league_members (user_id);

create table if not exists public.league_games (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  winner uuid not null references public.profiles(id) on delete cascade,
  loser uuid not null references public.profiles(id) on delete cascade,
  played_at timestamptz not null default now(),
  source text not null check (source in ('online', 'manual')),
  room_id uuid, -- no foreign key: the result stays if the room is deleted
  check (winner <> loser),
  unique (league_id, room_id) -- an online game counts once per league
);
create index if not exists league_games_league on public.league_games (league_id, played_at);

-- security definer, so the read policies don't loop back on league_members
create or replace function public.is_league_member(p_league uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from league_members where league_id = p_league and user_id = p_user)
$$;

alter table public.leagues enable row level security;
alter table public.league_members enable row level security;
alter table public.league_games enable row level security;

drop policy if exists leagues_read on public.leagues;
create policy leagues_read on public.leagues for select to authenticated using (public.is_league_member(id, auth.uid()));
drop policy if exists league_members_read on public.league_members;
create policy league_members_read on public.league_members for select to authenticated using (public.is_league_member(league_id, auth.uid()));
drop policy if exists league_games_read on public.league_games;
create policy league_games_read on public.league_games for select to authenticated using (public.is_league_member(league_id, auth.uid()));

revoke all on public.leagues, public.league_members, public.league_games from anon, authenticated;
grant select on public.leagues, public.league_members, public.league_games to authenticated;
grant all on public.leagues, public.league_members, public.league_games to service_role;

-- owner adds a friend
create or replace function public.add_league_member(p_league uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from leagues where id = p_league and owner = auth.uid()) then raise exception 'Only the league owner can add players'; end if;
  if not are_friends(auth.uid(), p_user) then raise exception 'You can only add friends'; end if;
  if (select count(*) from league_members where league_id = p_league) >= 16 then raise exception 'This league is full'; end if;
  insert into league_members (league_id, user_id) values (p_league, p_user) on conflict do nothing;
end $$;

create or replace function public.create_league(p_name text, p_members uuid[], p_end date) returns uuid
language plpgsql security definer set search_path = public as $$
declare lid uuid; m uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  if p_end < current_date or p_end > current_date + 400 then raise exception 'Bad season end date'; end if;
  if (select count(*) from leagues where owner = auth.uid()) >= 20 then raise exception 'Too many leagues'; end if;
  insert into leagues (name, owner, season_end) values (left(btrim(p_name), 40), auth.uid(), p_end) returning id into lid;
  insert into league_members (league_id, user_id) values (lid, auth.uid());
  foreach m in array coalesce(p_members, '{}') loop
    if m <> auth.uid() then perform add_league_member(lid, m); end if;
  end loop;
  return lid;
end $$;

-- online: the winner's phone records it; manual: the loser records it; returns false if that online game is already in
create or replace function public.record_game(p_league uuid, p_winner uuid, p_loser uuid, p_source text, p_room uuid default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare l leagues; n int;
begin
  if auth.uid() is null or auth.uid() not in (p_winner, p_loser) then raise exception 'You can only record games you played'; end if;
  if not is_league_member(p_league, p_winner) or not is_league_member(p_league, p_loser) then raise exception 'Both players must be in the league'; end if;
  select * into l from leagues where id = p_league;
  if current_date > l.season_end then raise exception 'This season has ended'; end if;
  if p_source = 'online' then
    -- the winner records it, and the room must be a finished game between these two
    if auth.uid() <> p_winner or not exists (
      select 1 from battle_rooms r where r.id = p_room and r.status = 'over' and r.updated_at >= l.created_at
        and ((r.host = p_winner and r.guest = p_loser) or (r.host = p_loser and r.guest = p_winner))
    ) then raise exception 'That online game can''t be recorded'; end if;
  elsif p_source <> 'manual' or p_room is not null then
    raise exception 'bad game';
  elsif auth.uid() <> p_loser then
    -- the loser records a manual game, so nobody can log wins for themselves
    raise exception 'The player who lost records the game';
  end if;
  insert into league_games (league_id, winner, loser, source, room_id)
    values (p_league, p_winner, p_loser, p_source, p_room) on conflict (league_id, room_id) do nothing;
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- undo a wrong entry: the league owner can remove any game, the loser can remove a manual game
create or replace function public.delete_league_game(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g league_games;
begin
  select * into g from league_games where id = p_game;
  if g.id is null then return; end if;
  if auth.uid() is null or not (
    auth.uid() = (select owner from leagues where id = g.league_id)
    or (g.source = 'manual' and auth.uid() = g.loser)
  ) then raise exception 'You can''t remove this game'; end if;
  delete from league_games where id = p_game;
end $$;

revoke all on function public.delete_league_game(uuid) from public, anon;
grant execute on function public.delete_league_game(uuid) to authenticated;
revoke all on function public.is_league_member(uuid, uuid) from public, anon;
revoke all on function public.add_league_member(uuid, uuid) from public, anon;
revoke all on function public.create_league(text, uuid[], date) from public, anon;
revoke all on function public.record_game(uuid, uuid, uuid, text, uuid) from public, anon;
grant execute on function public.is_league_member(uuid, uuid) to authenticated;
grant execute on function public.add_league_member(uuid, uuid) to authenticated;
grant execute on function public.create_league(text, uuid[], date) to authenticated;
grant execute on function public.record_game(uuid, uuid, uuid, text, uuid) to authenticated;
