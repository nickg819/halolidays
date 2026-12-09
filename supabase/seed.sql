-- Local seed data only (never pushed to production).
-- Two fake rsvps and two fake dishes for 2026 with known test tokens. No real names.
--
-- Test tokens (43 chars, base64url):
--   seedtokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA  (Test Guest, rsvp + dish)
--   seedtokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB  (Sample Friend, rsvp + dish)

insert into public.rsvps (year, name, answer, party_size, note, edit_token_hash)
values
  (2026, 'Test Guest', 'going', 2, 'Bringing a plus one.',
   encode(extensions.digest('seedtokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'sha256'), 'hex')),
  (2026, 'Sample Friend', 'cant', 0, '',
   encode(extensions.digest('seedtokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB', 'sha256'), 'hex'));

insert into public.dishes (id, year, name, dish, edit_token_hash, created_at, updated_at)
values
  ('00000000-0000-4000-8000-000000000001', 2026, 'Test', 'Green bean casserole',
   encode(extensions.digest('seedtokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'sha256'), 'hex'),
   now() - interval '1 hour', now() - interval '1 hour'),
  ('00000000-0000-4000-8000-000000000002', 2026, 'Sample', 'Pumpkin pie',
   encode(extensions.digest('seedtokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB', 'sha256'), 'hex'),
   now(), now());
