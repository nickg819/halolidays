-- pgTAP: RLS, grants and guest functions (blueprint v1 section 7, items marked P).
-- Run with `supabase test db`. Uses years 2098/2099 so seed rows never interfere.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(68);

-- Fixtures (as the migration owner) ------------------------------------------------
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'host@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'guest@example.test');
insert into public.hosts (user_id) values ('11111111-1111-4111-8111-111111111111');

-- Shape: the hash is never returned, guests have no table access ----------------------
select ok(not exists (select 1 from pg_attribute where attrelid = 'public.rsvp_public'::regclass and attname = 'edit_token_hash' and not attisdropped),
  'rsvp_public has no edit_token_hash');
select ok(not exists (select 1 from pg_attribute where attrelid = 'public.dish_public'::regclass and attname = 'edit_token_hash' and not attisdropped),
  'dish_public has no edit_token_hash');
select ok((select relrowsecurity from pg_class where oid = 'public.rsvps'::regclass), 'RLS on rsvps');
select ok((select relrowsecurity from pg_class where oid = 'public.dishes'::regclass), 'RLS on dishes');
select ok((select relrowsecurity from pg_class where oid = 'public.hosts'::regclass), 'RLS on hosts');
select ok(not has_table_privilege('anon', 'public.rsvps', 'select'), 'anon has no select on rsvps');
select ok(not has_table_privilege('anon', 'public.dishes', 'select'), 'anon has no select on dishes');
select ok(not has_table_privilege('authenticated', 'public.rsvps', 'insert'), 'authenticated cannot insert rsvps');
select ok(not has_table_privilege('authenticated', 'public.rsvps', 'update'), 'authenticated cannot update rsvps');
select ok(not has_column_privilege('authenticated', 'public.dishes', 'edit_token_hash', 'update'), 'nobody updates edit_token_hash');
select ok(has_function_privilege('anon', 'public.submit_rsvp(int, text, text, int, text, text)', 'execute'), 'anon can call submit_rsvp');
select ok(not exists (
  select 1 from pg_proc p
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('submit_rsvp', 'get_my_rsvp', 'list_dishes', 'add_dish', 'update_dish', 'remove_dish')
    and a.grantee = 0 and a.privilege_type = 'EXECUTE'
), 'guest functions are not executable by PUBLIC');

-- S1.2 submit_rsvp inserts (as anon) -------------------------------------------------
set local role anon;
select is(
  (select (r).name from (select public.submit_rsvp(2099, '  Zoë O''Brien 🎄 ', 'going', 3, ' hi ', 'tokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA') r) s),
  'Zoë O''Brien 🎄', 'S1.2 submit_rsvp saves the trimmed name as typed');
select is((public.get_my_rsvp(2099, 'tokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')).party_size, 3::smallint, 'S1.5 get_my_rsvp returns this device''s reply');
select is((public.get_my_rsvp(2099, 'tokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')).note, 'hi', 'note is trimmed');
select ok((public.get_my_rsvp(2099, 'tokenZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ')).id is null, 'S1.5 get_my_rsvp with no reply has no id');
select throws_ok($$select * from public.rsvps$$, '42501', null, 'S3.3 anon cannot select rsvps');
select throws_ok($$select * from public.dishes$$, '42501', null, 'S3.3 anon cannot select dishes');
select throws_ok($$insert into public.rsvps (year, name, answer, party_size, edit_token_hash) values (2099, 'x', 'going', 1, 'h')$$,
  '42501', null, 'anon cannot insert rsvps directly');
reset role;

select is((select count(*)::int from public.rsvps where year = 2099), 1, 'S1.2 one row saved for the year');
select is((select edit_token_hash from public.rsvps where year = 2099),
  encode(extensions.digest('tokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'sha256'), 'hex'), 'only the sha256 hash of the token is stored');

-- S1.6 same token updates one row -----------------------------------------------------
set local role anon;
select is(
  (select (r).answer from (select public.submit_rsvp(2099, 'Zoë', 'maybe', 2, '', 'tokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA') r) s),
  'maybe', 'S1.6 change reply returns the new answer');
-- S1 edge: same name from another device is a separate reply.
select lives_ok($$select public.submit_rsvp(2099, 'Zoë', 'going', 1, '', 'tokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB')$$, 'second device can reply');
-- S1.3 Can't go saves 0 whatever size is sent
select is((public.submit_rsvp(2099, 'Cy', 'cant', 7, '', 'tokenCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC')).party_size, 0::smallint, 'S1.3 cant saves party size 0');
select is((public.submit_rsvp(2099, 'Cy', 'cant', null, '', 'tokenCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC')).party_size, 0::smallint, 'S1.3 cant with no size saves 0');
reset role;

select is((select count(*)::int from public.rsvps where year = 2099), 3, 'S1.6 three devices, three rows (no duplicate from the change)');
select is((select count(*)::int from public.rsvps where year = 2099 and edit_token_hash = encode(extensions.digest('tokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'sha256'), 'hex')),
  1, 'S1.6 same token, one row');
select ok((select updated_at >= created_at from public.rsvps where year = 2099 and name = 'Zoë' and answer = 'maybe'), 'updated_at is kept');

-- S1.3 constraint: cant must be 0, going must be 1 to 20
select throws_ok($$insert into public.rsvps (year, name, answer, party_size, edit_token_hash) values (2099, 'x', 'cant', 2, 'h1')$$,
  '23514', null, 'S1.3 check constraint rejects cant with people');
select throws_ok($$insert into public.rsvps (year, name, answer, party_size, edit_token_hash) values (2099, 'x', 'going', 21, 'h2')$$,
  '23514', null, 'check constraint rejects party size 21');

-- S1.4 server-side validation errors
set local role anon;
select throws_ok($$select public.submit_rsvp(2099, '  ', 'going', 1, '', 'tokenDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD')$$, 'P0001', 'invalid_name', 'blank name');
select throws_ok($$select public.submit_rsvp(2099, repeat('a', 81), 'going', 1, '', 'tokenDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD')$$, 'P0001', 'invalid_name', 'name over 80');
select throws_ok($$select public.submit_rsvp(2099, 'a', 'yes', 1, '', 'tokenDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD')$$, 'P0001', 'invalid_answer', 'bad answer');
select throws_ok($$select public.submit_rsvp(2099, 'a', 'going', 0, '', 'tokenDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD')$$, 'P0001', 'invalid_party_size', 'party size 0 when going');
select throws_ok($$select public.submit_rsvp(2099, 'a', 'maybe', 21, '', 'tokenDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD')$$, 'P0001', 'invalid_party_size', 'party size 21 when maybe');
select throws_ok($$select public.submit_rsvp(2099, 'a', 'cant', 0, repeat('n', 301), 'tokenDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD')$$, 'P0001', 'invalid_note', 'note over 300');
select throws_ok($$select public.submit_rsvp(2025, 'a', 'cant', 0, '', 'tokenDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD')$$, 'P0001', 'invalid_year', 'year before 2026');
select throws_ok($$select public.submit_rsvp(2099, 'a', 'cant', 0, '', 'short')$$, 'P0001', 'invalid_token', 'malformed token');
reset role;

-- S2.2 add_dish, S2 edge idempotent add, S2.3 wrong token gets not_found ----------------
set local role anon;
select is((public.add_dish('aaaaaaaa-0000-4000-8000-000000000001', 2099, ' Ana ', ' Tamales ', 'tokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')).dish,
  'Tamales', 'S2.2 add_dish saves the trimmed dish');
select is((public.add_dish('aaaaaaaa-0000-4000-8000-000000000001', 2099, 'Ana', 'Tamales', 'tokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')).name,
  'Ana', 'S2 edge: retry with the same id returns the same row');
select throws_ok($$select public.add_dish('aaaaaaaa-0000-4000-8000-000000000001', 2099, 'Bo', 'Pie', 'tokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB')$$,
  'P0001', 'not_found', 'same id from another device is not_found');
select lives_ok($$select public.add_dish('aaaaaaaa-0000-4000-8000-000000000002', 2099, 'Bo', 'Tamales', 'tokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB')$$,
  'S2 edge: same dish from another guest is allowed');
select lives_ok($$select public.add_dish('aaaaaaaa-0000-4000-8000-000000000003', 2098, 'Old', 'Last year pie', 'tokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB')$$,
  'dish in another year');
select is((select count(*)::int from public.list_dishes(2099)), 2, 'S2.1 list_dishes shows every dish for the year');
select is((select string_agg(name, ',' order by created_at, id) from public.list_dishes(2099)), 'Ana,Bo', 'S2.1 oldest first, newest last');
select is((select count(*)::int from public.list_dishes(2098)), 1, 'S3.7 list_dishes is per year');
select throws_ok($$select public.add_dish('aaaaaaaa-0000-4000-8000-000000000009', 2099, 'Ana', repeat('d', 81), 'tokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')$$,
  'P0001', 'invalid_dish', 'S2 edge: dish over 80 blocked');
select throws_ok($$select public.add_dish('aaaaaaaa-0000-4000-8000-000000000009', 2099, 'Ana', '  ', 'tokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')$$,
  'P0001', 'invalid_dish', 'S2 edge: empty dish blocked');
select throws_ok($$select public.update_dish('aaaaaaaa-0000-4000-8000-000000000001', 'Hacked', 'tokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB')$$,
  'P0001', 'not_found', 'S2.3 update with the wrong token is not_found');
select throws_ok($$select public.remove_dish('aaaaaaaa-0000-4000-8000-000000000001', 'tokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB')$$,
  'P0001', 'not_found', 'S2.3 remove with the wrong token is not_found');
select is((public.update_dish('aaaaaaaa-0000-4000-8000-000000000001', ' Pork tamales ', 'tokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')).dish,
  'Pork tamales', 'S2.3 owner can edit');
select is(public.remove_dish('aaaaaaaa-0000-4000-8000-000000000002', 'tokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB')::text,
  '{"removed" : true}', 'S2.3 owner can remove');
reset role;

-- S3.3 non-host signed in sees nothing ----------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
select is((select count(*)::int from public.rsvps), 0, 'S3.3 non-host selects 0 rsvps');
select is((select count(*)::int from public.dishes), 0, 'S3.3 non-host selects 0 dishes');
select is((select count(*)::int from public.hosts), 0, 'S3.3 non-host is not in hosts');
with d as (delete from public.rsvps returning 1) select is((select count(*)::int from d), 0, 'non-host deletes nothing');
reset role;
select is((select count(*)::int from public.rsvps where year = 2099), 3, 'rsvps untouched by non-host');

-- S3.2 / S3.4 / S3.5 / S3.7 host ------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select is((select count(*)::int from public.hosts), 1, 'host sees own hosts row');
select is((select count(*)::int from public.rsvps where year = 2099), 3, 'S3.2 host reads every 2099 reply');
select is((select count(*)::int from public.rsvps where year = 2098), 0, 'S3.7 another year starts empty');
with d as (delete from public.rsvps where year = 2099 and name = 'Cy' returning 1) select is((select count(*)::int from d), 1, 'S3.4 host deletes a reply');
with u as (update public.dishes set dish = 'Tamales verdes', name = 'Ana M' where id = 'aaaaaaaa-0000-4000-8000-000000000001' returning 1)
  select is((select count(*)::int from u), 1, 'S3.5 host edits a dish');
with d as (delete from public.dishes where id = 'aaaaaaaa-0000-4000-8000-000000000003' returning 1) select is((select count(*)::int from d), 1, 'S3.5 host deletes a dish');
select throws_ok($$update public.dishes set edit_token_hash = 'x'$$, '42501', null, 'host cannot change edit_token_hash');
select throws_ok($$update public.rsvps set party_size = 1$$, '42501', null, 'host cannot update rsvps');
reset role;
select is((select dish from public.dishes where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'Tamales verdes', 'S3.5 guest list reflects the host edit');
select is((select count(*)::int from public.list_dishes(2098)), 0, 'S3.5 guest list reflects the host delete');
select is((select count(*)::int from public.rsvps where year = 2099), 2, 'S3.4 reply removed');

select finish();
rollback;
