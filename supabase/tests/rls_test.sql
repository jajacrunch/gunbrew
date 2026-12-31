\set ON_ERROR_STOP 1
-- users: a=Jadrien, b=friend (mutual), c=one-way follower of a, d=stranger
insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a','a@x'),('00000000-0000-0000-0000-00000000000b','b@x'),
 ('00000000-0000-0000-0000-00000000000c','c@x'),('00000000-0000-0000-0000-00000000000d','d@x');

create function pg_temp.as_user(u text) returns void language plpgsql as $$
begin
  if u is null then perform set_config('role','anon',false); perform set_config('request.jwt.claim.sub','',false);
  else perform set_config('role','authenticated',false); perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000'||u,false); end if;
end $$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', what; end if; raise notice 'ok: %', what; end $$;

select pg_temp.as_user('a'); insert into profiles(id, username) values (auth.uid(), 'jadrien');
select pg_temp.as_user('b'); insert into profiles(id, username) values (auth.uid(), 'friendo');
select pg_temp.as_user('c'); insert into profiles(id, username) values (auth.uid(), 'follower');
select pg_temp.as_user('d'); insert into profiles(id, username) values (auth.uid(), 'stranger');

select pg_temp.as_user('a');
insert into follows(follower_id, followee_id) values (auth.uid(), '00000000-0000-0000-0000-00000000000b');
insert into decks(name, visibility, share_slug) values ('pub','public','slugpub'),('fr','friends','slugfr'),('priv','private','slugpriv');
insert into collection(card_id, owned, ordered, price_yen) values ('GD05-027', 2, 0, 30);
select pg_temp.check((select price_yen from collection where card_id='GD05-027') = 30, 'price saved');
insert into battles(deck_name, event_type, opponent_colours, result) values ('pub', 'NTC', '{blue,white}', 'W');
insert into prices(card_id, art, shop, price_yen) values ('GD05-017', 'GD05-017_p1', 'Kirin', 2780);
insert into price_targets(version, card_id, art, max_yen) values ('GD05-017_p1', 'GD05-017', 'GD05-017_p1', 2500);
select pg_temp.check((select count(*) from prices) = 1, 'owner sees own prices');
select pg_temp.check((select count(*) from decks) = 3, 'owner sees all own decks');
select pg_temp.check((select owner_id from decks where name='pub') = auth.uid(), 'owner_id defaults to caller');
select pg_temp.check((select status from decks where name='pub') = 'built', 'new decks default to built');
update decks set status = 'wishlist' where name = 'priv';
select pg_temp.check((select status from decks where name='priv') = 'wishlist', 'owner can mark want to build');
update decks set notes = 'mull for 2-drops', versions = '[{"id":"1","label":"v1","at":"2026-12-12","entries":[]}]' where name = 'pub';
select pg_temp.check((select jsonb_array_length(versions) from decks where name='pub') = 1 and (select notes from decks where name='pub') = 'mull for 2-drops', 'notes and versions saved');
select pg_temp.check((select deck_version from battles limit 1) is null, 'battles have a deck version column');

select pg_temp.as_user('b');
insert into follows(follower_id, followee_id) values (auth.uid(), '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(are_friends('00000000-0000-0000-0000-00000000000a', auth.uid()), 'mutual follow = friends');
select pg_temp.check((select array_agg(name order by name) from decks) = '{fr,pub}', 'friend sees public + friends, not private');
update decks set name = 'hacked' where name = 'pub';
select pg_temp.check((select count(*) from decks where name='hacked') = 0, 'friend cannot edit deck');
delete from decks where name = 'pub';
select pg_temp.as_user('a');
select pg_temp.check((select count(*) from decks) = 3, 'friend cannot delete deck');

select pg_temp.as_user('c');
insert into follows(follower_id, followee_id) values (auth.uid(), '00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select array_agg(name) from decks) = '{pub}', 'one-way follower sees only public');
select pg_temp.check((select count(*) from collection) = 0, 'others cannot read collection');
select pg_temp.check((select count(*) from battles) = 0, 'others cannot read battles');
select pg_temp.check((select count(*) from prices) = 0 and (select count(*) from price_targets) = 0, 'others cannot read prices');
do $$ begin
  insert into prices(user_id, card_id, shop, price_yen) values ('00000000-0000-0000-0000-00000000000a', 'X', 'Y', 1);
  raise exception 'FAIL: could add price for someone else';
exception when insufficient_privilege then raise notice 'ok: cannot add prices for others'; end $$;
do $$ begin
  insert into follows(follower_id, followee_id) values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000d');
  raise exception 'FAIL: could follow on behalf of someone else';
exception when insufficient_privilege then raise notice 'ok: cannot follow on behalf of others'; end $$;
do $$ begin
  insert into decks(owner_id, name) values ('00000000-0000-0000-0000-00000000000a', 'planted');
  raise exception 'FAIL: could create deck for someone else';
exception when insufficient_privilege then raise notice 'ok: cannot create deck for others'; end $$;

select pg_temp.as_user(null);
select pg_temp.check((select array_agg(share_slug) from decks) = '{slugpub}', 'anon sees only public decks');
select pg_temp.check((select count(*) from profiles) = 4, 'anon can read profiles');
do $$ begin
  insert into meta_events(source_url, name) values ('x', 'y');
  raise exception 'FAIL: anon wrote meta';
exception when insufficient_privilege then raise notice 'ok: anon cannot write meta'; end $$;
select pg_temp.as_user('a');
do $$ begin
  insert into meta_events(source_url, name) values ('x', 'y');
  raise exception 'FAIL: user wrote meta';
exception when insufficient_privilege then raise notice 'ok: users cannot write meta'; end $$;
select pg_temp.check((select count(*) from meta_events) = 0, 'meta readable (empty)');
reset role;
insert into auth.users(id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000ee', 'newbie@players.gunbrew.netlify.app', '{"username":"NewBie"}');
select pg_temp.check((select username from profiles where id='00000000-0000-0000-0000-0000000000ee') = 'newbie', 'signup creates profile from username');
do $$ begin
  insert into auth.users(id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000ef', 'x@players.gunbrew.netlify.app', '{"username":"newbie"}');
  raise exception 'FAIL: duplicate username allowed';
exception when unique_violation then raise notice 'ok: duplicate username rejected'; end $$;

-- battle rooms: a hosts, b joins, d is a stranger
select pg_temp.as_user('a');
insert into battle_rooms(code, host, host_name, host_deck) values ('ABC123', auth.uid(), 'jadrien', '{"main":[]}');
do $$ begin
  insert into battle_rooms(code, host, host_name, host_deck, version) values ('ZZZ999', auth.uid(), 'x', '{}', 5);
  raise exception 'FAIL: room created with a version';
exception when insufficient_privilege or check_violation then raise notice 'ok: new rooms start clean'; end $$;
do $$ begin perform join_battle('ABC123', 'me', '{}'); raise exception 'FAIL: host joined own room';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: host cannot join own room'; end $$;
select pg_temp.as_user('d');
select pg_temp.check((select count(*) from battle_rooms where code = 'ABC123') = 1, 'open room can be found by code');
select pg_temp.as_user('b');
select join_battle('abc123', 'friendo', '{"main":[]}');
select pg_temp.as_user('d');
select pg_temp.check((select count(*) from battle_rooms) = 0, 'stranger cannot see a full room');
do $$ begin perform join_battle('ABC123', 'stranger', '{}'); raise exception 'FAIL: joined a full room';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: full room cannot be joined'; end $$;
select pg_temp.check(not battle_move((select id from battle_rooms where code='ABC123'), 0, '{}', 'playing'), 'stranger cannot move');
select pg_temp.as_user('a');
select pg_temp.check(battle_move((select id from battle_rooms where code='ABC123'), 0, '{"version":1}', 'playing'), 'host starts the game');
select pg_temp.as_user('b');
select pg_temp.check(not battle_move((select id from battle_rooms where code='ABC123'), 0, '{"version":9}', 'playing'), 'stale move rejected');
select pg_temp.check(battle_move((select id from battle_rooms where code='ABC123'), 1, '{"version":2}', 'playing'), 'guest moves on latest');
select battle_takeback((select id from battle_rooms where code='ABC123'), '{"by":1}');
select pg_temp.check((select takeback->>'by' from battle_rooms where code='ABC123') = '1', 'takeback request saved');
do $$ begin update battle_rooms set version = 99; raise exception 'FAIL: direct update allowed';
exception when insufficient_privilege then raise notice 'ok: no direct updates'; end $$;
select pg_temp.check((select version from battle_rooms where code='ABC123') = 2, 'rooms only change through the functions');
select pg_temp.as_user('a');
select pg_temp.check(battle_move((select id from battle_rooms where code='ABC123'), 2, '{"version":3}', 'over'), 'game can end');
select pg_temp.check(not battle_move((select id from battle_rooms where code='ABC123'), 3, '{}', 'playing'), 'no moves after the game ends');
reset role;

-- YUYU-TEI prices: signed-in players save, everyone reads, bad rows skipped
select pg_temp.as_user(null);
do $$ begin perform save_yyt_prices('[{"card_id":"GD01-006","listings":[]}]'); raise exception 'FAIL: anon saved prices';
exception when insufficient_privilege or raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: anon cannot save prices'; end $$;
select pg_temp.as_user('a');
select pg_temp.check(save_yyt_prices('[{"card_id":"GD01-006","listings":[{"rarity":"R","priceYen":320}]},{"card_id":"<script>","listings":[]}]') = 1, 'saves good rows, skips bad ones');
select pg_temp.as_user(null);
select pg_temp.check((select listings->0->>'priceYen' from yyt_prices where card_id='GD01-006') = '320', 'anyone can read prices');
reset role;
select 'ALL RLS TESTS PASSED';
