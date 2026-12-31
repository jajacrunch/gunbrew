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
