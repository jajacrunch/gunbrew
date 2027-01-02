-- For-trade counts on collection rows (the Trade tab in Collection)
alter table public.collection add column if not exists trade int not null default 0 check (trade >= 0 and trade <= 99);
