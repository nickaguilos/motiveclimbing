# Supabase integration plan

The frontend contains a client factory and `.env.example`, but no real database writes. This keeps the current app usable without an account, credentials, or paid service.

Before connecting event data:

1. Confirm scoring, tie-breaks, finalist cutoffs, participant categories, and kids' submission policy.
2. Create a Supabase project and store only the public project URL and anon key in `VITE_` variables. Never expose a service role key in Vite.
3. Create tables for events, rounds, problems, participants, scores, and score audit entries. Use stable IDs and a unique participant/problem score constraint. A score should have a `pending` or `verified` state, result, optional attempts, submitter, verifier, and timestamps.
4. Implement organizer and judge authentication, a safe competitor access flow, and row-level security policies **before** allowing client writes. Validate role permissions on the server, including check-in, corrections, round changes, and verification. For kids, decide whether only judges or guardians can submit.
5. Replace the local store through a data adapter. Add subscriptions or polling for shared updates, handle conflicts and offline failures, and test concurrent submissions from separate devices.
6. Import registrations, run a complete mock competition, compare results with paper records, and retain a paper fallback.

Do not deploy a schema without access policies. The demo does not contain secret credentials or production participant data.
