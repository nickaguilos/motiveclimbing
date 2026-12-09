# Supabase integration plan

The competitor login migration and Edge Function are deployed to the Motive Frontend Supabase project. Live checks passed for a wrong PIN, a correct PIN, row-level visibility, and nickname updates. The GitHub Pages build supplies the public Supabase project URL and publishable key so the published app uses the login backend. Shared scores and organizer roles are still pending.

## Prepared login backend

- `migrations/20261208000000_competitor_auth.sql` creates private competitor credentials, anonymous Auth session links, rate limits, and row policies. Competitors can read their own account and edit only nickname and onboarding status. It intentionally does not grant score writes.
- `functions/competitor-login/index.ts` verifies a Supabase anonymous Auth session, computes a PIN digest with a server-only pepper, and calls the rate-limited database function. The QR and frontend never contain the pepper or participant PIN list.
- `migrations/20261209000001_category_mates.sql` exposes a read-only category roster through a function with no category input. Only an active competitor session can call it, and it returns only peers in the caller's category and audience. Kids are shown by initials. Shared verified scores and placements are not yet available.
- `scripts/prepare-competitors.mjs` turns a **TSV exported from the registration sheet** into an importable CSV containing PIN digests, not PINs. Keep both files outside this repository and keep the pepper in a secret manager. Do not use a volatile spreadsheet formula for issued PINs; freeze the values and check uniqueness before distribution.

Anonymous sign-ins are enabled. `PIN_PEPPER` and `APP_ORIGINS` are deployed as Edge Function secrets. The pepper is also stored in the ignored, local `.env.supabase-secrets.local`; retain it securely because the import helper needs the same value. On December 9, 2026, ten entries from the registration sheet were imported: seven adults and three kids. All start unchecked in. A separate adult personal test account, #111, is checked in. The earlier temporary test competitor and local plaintext import files were removed. New sheet rows or edits require another import; there is no live sync. Lockouts, PIN resets, restored browser sessions, and two-device use still need end-to-end checks before event use. The organizer and judge roles, score tables, and safe score write path are still to be built.

Example sheet export header: `competitor_number<TAB>full_name<TAB>category<TAB>audience<TAB>pin`. Prepare it with `PIN_PEPPER` in the environment and `node scripts/prepare-competitors.mjs /path/outside/repo/registrations.tsv /path/outside/repo/competitors.csv`. Import the resulting CSV into `public.competitors` only after the project and migration are ready.

Before connecting event data:

1. Confirm scoring, tie-breaks, finalist cutoffs, participant categories, and kids' submission policy.
2. Create a Supabase project and store only the public project URL and anon key in `VITE_` variables. Never expose a service role key in Vite.
3. Create tables for events, rounds, problems, participants, scores, and score audit entries. Use stable IDs and a unique participant/problem score constraint. A score should have a `pending` or `verified` state, result, optional attempts, submitter, verifier, and timestamps.
4. Implement organizer and judge authentication, a safe competitor access flow, and row-level security policies **before** allowing client writes. Validate role permissions on the server, including check-in, corrections, round changes, and verification. For kids, decide whether only judges or guardians can submit.
5. Replace the local store through a data adapter. Add subscriptions or polling for shared updates, handle conflicts and offline failures, and test concurrent submissions from separate devices.
6. Import registrations, run a complete mock competition, compare results with paper records, and retain a paper fallback.

Do not deploy a schema without access policies. The demo does not contain secret credentials or production participant data.

## Competitor entry flow

The registration desk should display one universal QR code pointing to `#/login`, with no competitor identifier or PIN in the URL. Organizers import registered participants or add walk-ins, then issue each person a unique competitor number and randomly generated four digit PIN. After login, the climber may enter a nickname or skip directly to the scorecard. Existing sessions should survive browser refreshes and later visits. There is no public signup.

The current `demoAuth.tsx` only previews this flow with a public sample PIN in browser code. It is not authentication. Production PIN checks, attempt limits, session creation and expiration, and organizer-assisted PIN resets must run on a trusted server. Apply access policies so a competitor can read and submit only their own entries, while organizer and judge actions require their own roles. Do not put PINs or privileged keys in the frontend or QR code. Keep kids' public profiles on initials until parental photo consent rules and storage are in place.
