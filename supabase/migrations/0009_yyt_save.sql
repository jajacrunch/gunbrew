-- lets the YUYU-TEI Shortcut save prices without a server secret; only well-formed card prices get in
create or replace function public.save_yyt_prices(rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 200 or pg_column_size(rows) > 500000 then
    raise exception 'bad input';
  end if;
  for r in select * from jsonb_array_elements(rows) loop
    if coalesce(r->>'card_id', '') !~ '^[A-Z]{1,5}[0-9]{0,2}-[0-9]{3}$' or jsonb_typeof(r->'listings') <> 'array' then continue; end if;
    insert into yyt_prices(card_id, listings, fetched_at) values (r->>'card_id', r->'listings', now())
    on conflict (card_id) do update set listings = excluded.listings, fetched_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.save_yyt_prices(jsonb) from public;
grant execute on function public.save_yyt_prices(jsonb) to anon, authenticated;
