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
