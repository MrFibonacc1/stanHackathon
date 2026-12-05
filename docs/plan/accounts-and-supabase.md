# Accounts, onboarding and Supabase

User request (2026-12-05): turn Weft into a real website with a login system for both influencers and companies. At login they choose a role and each role gets its own onboarding flow. Data is stored in Supabase. Login with email + password and Google. Hosted on Vercel. Deadline: Devpost, Sunday 5pm ET (hackathon, move fast).

Supabase project: `gonpbszvdgadrwfnpzti` (new free org, separate from the user's other app). URL `https://gonpbszvdgadrwfnpzti.supabase.co`.

Backend: the original session. UI: the UI session. Shared types in `src/lib/api-client.ts` (section "accounts").

## 1. Storage: Supabase is the source of truth, files are a per-instance cache
Every store already reads and writes whole JSON files under `<WEFT_DATA_DIR or ./data>` (uploads, creators, campaigns, teams, credit, invites, growth, advertisers, viral). Rewriting each store as SQL tables would take a day; instead:
- One table `weft_files (path text primary key, content text, deleted boolean, updated_at timestamptz)`. RLS on with no policies: only the server (secret key) reads or writes it.
- `src/lib/data/files.ts` is the only place that touches data files: `dataDir()`, `readDataFile`, `writeDataFile` (atomic local write, then queues an upsert), `removeDataFile`, `listDataFiles`.
- `syncData()` pulls rows changed since this instance's last pull and writes them locally (first call pulls everything). Every API route awaits it first, so a request on any Vercel instance sees writes from the others.
- Writes are pushed with `after()` (Vercel keeps the function alive until done); scripts call `flushData()`.
- Without `SUPABASE_SECRET_KEY` (tests, offline) it is the plain file store it was before.
- Known limit: two instances writing the same file at the same moment, last write wins (fine for a demo; a later step can move hot files to real tables).
- Vercel: `WEFT_DATA_DIR=/tmp/weft`; `seed/**`, `campaign-seed/**` are traced into the functions. `npm run data:push` copies today's local `data/` into Supabase once.

## 2. Auth
- Supabase Auth, email + password and Google (OAuth provider set up by the user in the Supabase dashboard with a Google Cloud OAuth client). `@supabase/ssr` cookie sessions; `src/proxy.ts` refreshes the session cookie.
- Clients: `src/lib/supabase/browser.ts` (UI: sign up, sign in, Google, sign out), `src/lib/supabase/server.ts` (route handlers: current user), `src/lib/supabase/admin.ts` (secret key, server only).
- `/auth/callback` route exchanges the OAuth / email code for a session and redirects to `next` (default `/onboarding`).

## 3. Accounts table
`accounts (user_id uuid pk → auth.users, email, name, role 'creator'|'advertiser' null, onboarded bool, onboarding jsonb, person_id text, member_token text, advertiser_id text, advertiser_token text, created_at, updated_at)`. RLS on, no policies (server only).
- The existing token model stays: the account stores the member / brand token, and `GET /api/account` hands it to the signed-in owner, so the UI keeps using `weft.me` / `weft.advertiser` in localStorage after login (same browser or a new one).

## 4. API (all need a signed-in user, 401 otherwise)
- `GET /api/account` → `Account` (role null until chosen).
- `POST /api/account/role { role }` → sets role (can change until onboarded).
- `PATCH /api/account/onboarding { data?, step?, done? }` → merges answers; `done: true` sets onboarded (creators need a linked person, brands a linked advertiser).
- `POST /api/account/member { personId, token }` → links an uploaded member (token checked) to the account.
- `POST /api/account/advertiser { name, website? }` → creates the brand for this account (or returns the existing one).

## 5. Onboarding flows (UI)
- `/login`, `/signup`: email + password, "Continue with Google". Then `/onboarding`.
- `/onboarding`: choose "I'm a creator" / "I'm a brand" (skipped once chosen).
- Creator: profile basics (name, handles, niche, city) → upload LinkedIn / Instagram (existing upload, then link) → niche check (existing) → done → your web.
- Brand: company basics → business learner (existing) → viral features → first campaign (optional) → dashboard.
- Header: signed-in state, account menu, sign out. "Try the demo" stays public.

## 6. Needs the user
- In Supabase dashboard: copy the secret key into `.env.local` (`SUPABASE_SECRET_KEY`); Auth → Sign In / Providers: turn off "Confirm email" for the demo (built-in email is limited to a few per hour); enable Google with a Google Cloud OAuth client id/secret; Auth → URL configuration: site URL + redirect URLs (`http://localhost:3000/**`, the Vercel URL).
- Vercel: import the GitHub repo, add the env vars.
