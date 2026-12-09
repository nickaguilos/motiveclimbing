# My Score Card

A prototype for the Slopers & Sleighbells climbing competition. It has a mobile competitor scorecard and a browser-local organizer demo. Competitor login and nickname setup can use Supabase when public project settings are configured.

## Run it

Run these commands from `motiveclimbing/my-score-card`.

Requires Node.js 20.19+ or 22.12+ and npm.

```sh
npm install
npm run dev
```

Open `#/login` at the address printed by Vite. Without `.env.local`, use demo competitor **024** and PIN **4827**. With `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local`, login and nickname setup use Supabase. Use **Sign out** in the bottom menu to repeat the flow. The personal test competitor **#111** has Organizer sections in that menu. The organizer screen still uses browser-local demo data and does not update Supabase.

```sh
npm test
npm run build
npm run preview
```

The build uses relative asset paths and hash-based routes (`#/login`, `#/onboarding`, `#/scorecard/qualification`, `#/scorecard/finals`, `#/organizer/overview`) so it works under a GitHub Pages repository path. **Menu → Organizer → Entry QR** opens the registration desk QR at `#/organizer/entry`. Open the published site before downloading the QR for print; a QR downloaded from the local preview points to your computer. It contains no competitor number or PIN.

## Publish on GitHub Pages

The repository includes `.github/workflows/pages.yml`, which tests and builds `my-score-card` with the public Supabase project URL and publishable key, then publishes its `dist` directory when `main` is pushed. The published app uses Supabase for competitor login, profile setup, and photo storage. Organizer controls and score recording still use the browser-local demo boundary described below.

## Included workflow

- Qualification: three walls with ten problems each. Results are Top or No send; there are no zones in qualification.
- Separate kids round: six problems.
- Finals: three problems, closed in the sample state.
- Demo competitor login, optional nickname setup, result submission, optional attempt count, and pending review.
- Organizer check-in, walk-in entry, verification, rejection, correction with a local audit trail, and round open/close controls.
- Organizer problem setup can save optional point values for each problem in the browser-local demo. These values do not yet affect score totals or rankings.
- Rankings shows only category mates. The live list is scoped by a Supabase function to the signed-in competitor's category; placings await shared verified scores.
- CSV export of recorded entries including status. The file is a demo record, not official standings.

The scorecard displays verified result counts, but **does not calculate points, ranks, tie-breaks, or finalists**. Zone rules for the other rounds, attempt rules, finalist cutoffs, category assignments, and who may submit for kids need confirmation before any official scoring logic is added. Older browser-local qualification zone entries are retained for review and must be corrected or rejected; they are excluded from verified counts.

The interface uses a black-on-white palette with the Motive logo's royal blue (`#002cff`) as its accent. Degular is selected as the base font through a local font reference. It renders as Degular on devices where the font is installed and falls back to Arial elsewhere. A licensed webfont file or approved web kit is needed before it can display consistently on other devices.

## Demo and production boundary

In demo mode, the sample PIN is embedded in public client code and checked in the browser. The saved demo session is not a trusted credential, and anyone can open the organizer desk by URL. Data is browser-local. Do not use demo scoring as the official competition record.

With Supabase configured, the number and PIN are checked by an Edge Function, sessions persist across visits on the same browser, and nickname setup and photos are saved under row-level security. Score recording is disabled in this mode until shared score storage and organizer roles are built. Ten registration entries were imported on December 9, 2026; the temporary test competitor was removed. The spreadsheet is a snapshot, not a live sync. See [Supabase integration plan](supabase/README.md).
