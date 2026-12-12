# Supabase integration notes

Competitor login, self-reported score submissions, organizer problem points, and the shared organizer workflow are deployed to the Motive Frontend Supabase project. The GitHub Pages build supplies the public Supabase project URL and publishable key. Official rankings and scoring rules are still pending.

## Deployed backend

- `migrations/20261208000000_competitor_auth.sql` creates private competitor credentials, anonymous Auth session links, rate limits, and row policies. Competitors can read their own account and edit only nickname and onboarding status. It intentionally does not grant score writes.
- `functions/competitor-login/index.ts` verifies a Supabase anonymous Auth session, computes a PIN digest with a server-only pepper, and calls the rate-limited database function. The QR and frontend never contain the pepper or participant PIN list.
- `migrations/20261209000001_category_mates.sql` exposes a read-only category roster through a function with no category input. Only an active competitor session can call it, and it returns only peers in the caller's category and audience. Kids are shown by initials. Shared score placements are not yet available.
- `migrations/20261209000002_score_submissions.sql` stores append-only submissions. Its original `submit_score` function validates the logged-in competitor, check-in, problem, result, and attempts; a later migration removes the check-in gate. Its client-generated UUID makes retries idempotent. Competitors can read only their own submissions; direct client writes are not granted.
- `migrations/20261209000003_problem_points.sql` stores shared problem point values and an audit trail. Its read/save functions restrict access to the approved #111 test organizer account, and direct table access remains closed. Point values do not affect totals or rankings yet. The form requires internet and saves only fields changed since the last refresh, so another device's unrelated point edits are not overwritten.
- `migrations/20261210000000_organizer_workflow.sql` stores shared round state and organizer events. Organizer-only functions handle check-in, round controls, score review, and walk-in registration. It also enforces round state and result rules when accepting new scores; retries of an existing submission ID still work after a round closes.
- `migrations/20261211000000_self_reported_scores.sql` makes server-received submissions count immediately. The database status `verified` is retained for older cached clients but means **recorded**, with no organizer approval step. The migration counts existing pending submissions. Organizers can correct or reject a disputed result with a reason; the action is audited and locks that problem against further competitor submissions. Existing submission IDs remain retryable.
- `migrations/20261211000001_one_attempt_per_turn.sql` records exactly one attempt on each new submission, including submissions sent from an older cached app. A No send does not block a later submission after the climber rejoins the line.
- `migrations/20261212000000_ranking_exclusions.sql` excludes organizer accounts and test numbers #111 and #311 from category lists. The app numbers the list in competitor-number order; official score placings are not calculated.
- `migrations/20261212000001_allow_scoring_without_checkin.sql` lets logged-in competitors record results before check-in when their round is open. Check-in remains available for attendance tracking. Closed rounds and organizer-settled results still block new submissions.
- `migrations/20261212000002_organizer_manual_results.sql` lets an authorized organizer add a one-attempt result for a registered competitor, including after a round closes. The function validates the competitor, problem, and result, logs the action, and uses a client UUID to make retries safe. Organizer-settled disputes still require the existing correction flow.
- `functions/organizer-walk-in/index.ts` creates a four-digit PIN for an authorized organizer, stores only its digest, and returns the PIN once for immediate handoff.
- `scripts/prepare-competitors.mjs` turns a **TSV exported from the registration sheet** into an importable CSV containing PIN digests, not PINs. Keep both files outside this repository and keep the pepper in a secret manager. Do not use a volatile spreadsheet formula for issued PINs; freeze the values and check uniqueness before distribution.

Anonymous sign-ins are enabled. `PIN_PEPPER` and `APP_ORIGINS` are deployed as Edge Function secrets. The pepper is also stored in the ignored, local `.env.supabase-secrets.local`; retain it securely because the import helper needs the same value. Ten registration entries were imported on December 9, 2026, then removed in the December 12 reset along with test account #311 and all non-organizer sessions and scores. All ten registered competitor accounts were restored from the response spreadsheet on December 12, with their listed PINs hashed using the same pepper. Live login and protected profile reads passed for kids account #302 and adult account #201; the temporary test sessions were removed. Organizer account #111, its sessions, profile photo, scores, and shared organizer records were retained through the reset. New sheet rows or edits require another import; there is no live sync. Lockouts, PIN resets, restored browser sessions, and two-device use still need end-to-end checks before event use. The organizer view reads and writes shared Supabase data, but the complete event workflow still needs a rehearsal with real organizer and competitor sessions.

The published app caches its shell for offline reopening after an online visit. The scorecard saves submissions in IndexedDB before sending and retries on reconnection, foregrounding, and while open. It shows a count until Supabase acknowledges them. Users must open the app online once to log in and install the cache. Browser storage can be cleared or evicted, so keep a paper fallback. Offline background delivery while the app is closed is not guaranteed.

Example sheet export header: `competitor_number<TAB>full_name<TAB>category<TAB>audience<TAB>pin`. Prepare it with `PIN_PEPPER` in the environment and `node scripts/prepare-competitors.mjs /path/outside/repo/registrations.tsv /path/outside/repo/competitors.csv`. Import the resulting CSV into `public.competitors` only after the project and migration are ready.

Before using the app as an official event record:

1. Confirm scoring, tie-breaks, finalist cutoffs, participant categories, and kids' submission policy.
2. Add organizer-assisted PIN reset and test lockouts, restored sessions, offline retries, and two-device use.
3. Test check-in, walk-ins, round controls, score review, and CSV export with real organizer and competitor sessions.
4. Import the final registrations, run a complete mock competition, compare results with paper records, and retain a paper fallback.

Do not deploy a schema without access policies. The demo does not contain secret credentials or production participant data.

## Competitor entry flow

The registration desk should display one universal QR code pointing to `#/login`, with no competitor identifier or PIN in the URL. Organizers import registered participants or add walk-ins, then issue each person a unique competitor number and randomly generated four digit PIN. After login, the climber may enter a nickname or skip directly to the scorecard. Existing sessions should survive browser refreshes and later visits. There is no public signup.

The browser-local demo uses a public sample PIN and is not authentication. Production PIN checks and attempt limits run on the server. Organizer-assisted PIN reset is still pending. Do not put PINs or privileged keys in the frontend or QR code. Keep kids' public profiles on initials until parental photo consent rules and storage are in place.
