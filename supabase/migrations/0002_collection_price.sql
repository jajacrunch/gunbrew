-- Price a player paid or expects to pay per copy, in yen
alter table public.collection add column price_yen int check (price_yen is null or price_yen >= 0);
