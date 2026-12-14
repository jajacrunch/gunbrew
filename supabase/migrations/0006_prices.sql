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
