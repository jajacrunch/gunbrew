-- "My decks" (built) vs "Want to build" (wishlist), deck notes, saved versions, and which version a match used
alter table public.decks add column if not exists status text not null default 'built' check (status in ('built', 'wishlist'));
alter table public.decks add column if not exists notes text not null default '' check (length(notes) <= 5000);
alter table public.decks add column if not exists versions jsonb not null default '[]';
alter table public.battles add column if not exists deck_version text;
