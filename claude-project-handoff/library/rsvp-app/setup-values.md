# Proposed setup values

**Backend: Supabase (free tier).** Postgres with row-level security, called straight from the static page with the public key. Guests can only insert and edit their own rows; only the host account can read replies. Host signs in with an email magic link. Hosting stays on GitHub Pages.
Caveat: free projects pause after 7 days with no traffic; restore takes one click in the dashboard.

| Value | Proposal |
|---|---|
| Repos | nickg819/halolidays |
| Backend folders | `supabase/` (migrations, policies, seed) |
| Frontend folders | `js/` (shared, reused yearly), `host/`, `2026/` (year page) |
| Check commands | `npm run lint` (ESLint), `npm run typecheck` (tsc on JSDoc, no build), `npm test` (Vitest + coverage), `npm run e2e` (Playwright) |
| Add a package | `npm install -D <pkg>`, dev tools only. No runtime packages; the page calls the Supabase REST API with fetch |
| E2E stand-ins | Static server (`npx serve .`) plus a small Node mock of the Supabase REST API in `tests/mock-api/`. Policy tests run against `supabase start` where Docker exists |
| Release | Merge PR to main (Pages redeploys), `./set-current.sh 2026`, `supabase db push` for migrations, tag `v2026.N` |
| Protected | `.github/`, `.claude/`, `.env*`, keys, `node_modules/`, `coverage/`, root `index.html` (generated), plus `CNAME`, `.nojekyll`, `set-current.sh` |
| Standing rules | No em or en dashes; deslop all visible copy; never invent event details, use [PLACEHOLDERS]; keep noindex; mobile first at 390 wide in the Framed Card style (Garland.dc.html); data keyed by year; collect only name, answer, party size, note, dish; no trackers; don't touch hosting or DNS |
