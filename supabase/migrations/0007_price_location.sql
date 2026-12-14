-- where you saw a price (from your phone's GPS), so the shop can be filled in next time
alter table public.prices add column if not exists lat double precision check (lat is null or lat between -90 and 90);
alter table public.prices add column if not exists lng double precision check (lng is null or lng between -180 and 180);
