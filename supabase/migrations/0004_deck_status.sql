-- "My decks" (built) vs "Want to build" (wishlist)
alter table public.decks add column if not exists status text not null default 'built' check (status in ('built', 'wishlist'));
