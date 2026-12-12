-- copies of a card you want to own, for single cards added to the buy list
alter table public.collection add column if not exists wanted int not null default 0 check (wanted >= 0 and wanted <= 99);
