# My Score Card

A prototype for the Slopers & Sleighbells climbing competition. It has a mobile competitor scorecard and a browser-local demo. With public project settings configured, competitor and organizer workflows use Supabase.

## Run it

Run these commands from `motiveclimbing/my-score-card`.

Requires Node.js 20.19+ or 22.12+ and npm.

```sh
npm install
npm run dev
```

Open `#/login` at the address printed by Vite. Without `.env.local`, use demo competitor **024** and PIN **4827**. With `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local`, login, submissions, and organizer actions use Supabase. Use **Sign out** in the bottom menu to repeat the flow. The personal test competitor **#111** has Organizer sections in that menu.

```sh
npm test
npm run build
npm run preview
```

The build uses relative asset paths and hash-based routes (`#/login`, `#/onboarding`, `#/scorecard/qualification`, `#/scorecard/finals`, `#/organizer/overview`) so it works under a GitHub Pages repository path. **Menu → Organizer → Entry QR** opens the registration desk QR at `#/organizer/entry`. Open the published site before downloading the QR for print; a QR downloaded from the local preview points to your computer. It contains no competitor number or PIN.

## Publish on GitHub Pages

The repository includes `.github/workflows/pages.yml`, which tests and builds `my-score-card` with the public Supabase project URL and publishable key, then publishes its `dist` directory when `main` is pushed. The published app uses Supabase for competitor login, profile setup, photo storage, score submissions, and organizer controls.

## Included workflow

- Qualification: Wall A has 10 problems, Wall B has 11, and Wall C has 9. Results are Top or No send; there are no zones in qualification.
- Separate kids round: six problems.
- Finals: three problems, closed in the sample state.
- Competitor login, optional nickname setup, and self-reported results that count when received. Each submission records one attempt. After a No send, the climber rejoins the line and can record another result when called again. Offline entries count after they sync.
- Organizer check-in, adult category assignment, walk-in entry with a category dropdown, dispute correction or rejection with a required reason and audit trail, and round open/close controls. A disputed result settled by an organizer cannot be overwritten by another competitor submission.
- Organizer problem setup saves point values for each problem. Running qualification totals add the configured points for each problem's latest recorded Top; Zone and No send earn zero.
- Rankings shows provisional point standings within the signed-in competitor's category. The organizer account sees all categories with climber names, rank positions, and total points. Equal point totals share a position; climbers with no recorded result or an unpriced Top are unplaced. The live lists are scoped by Supabase functions and exclude organizer and test accounts.
- CSV export of recorded entries including status. The file is not official standings.

The scorecard displays recorded result counts and Finals points. The organizer results page and Rankings show provisional adult qualification and kids point totals based on running results. Finals start at zero: each of the three problems earns 25 for a Top, 10 for a Zone, or 0 for No send. The best recorded mark survives later unsuccessful turns. Finals ties use qualification points, then fewer total tries to Top and Zone; exact ties share a place. A climber without a recorded Finals result or complete qualification points has no provisional Finals place. Finalist cutoffs and official placing remain organizer decisions. Older browser-local qualification zone entries are retained for review and excluded from counts.

Organizers can open **Organizer → Finals scoring**, choose an adult climber, and enter a result and attempt counts for each of the three Finals problems. Saving updates that climber's provisional points and place. “Use recorded turns” clears a manual override for a problem and returns to its saved turn history. The original turns remain in the results log, and the CSV export includes both turns and organizer-entered Finals scores.

The interface uses a black-on-white palette with the Motive logo's royal blue (`#002cff`) as its accent. Degular is selected as the base font through a local font reference. It renders as Degular on devices where the font is installed and falls back to Arial elsewhere. A licensed webfont file or approved web kit is needed before it can display consistently on other devices.

## Demo and production boundary

In demo mode, the sample PIN is embedded in public client code and checked in the browser. The saved demo session is not a trusted credential, and anyone can open the organizer desk by URL. Data is browser-local. Do not use demo scoring as the official competition record.

With Supabase configured, the number and PIN are checked by an Edge Function, sessions persist across visits on the same browser, and nickname setup and photos are saved under row-level security. Synced scores and organizer actions are stored in Supabase. On December 12, 2026, the registration and test competitor accounts were cleared for a fresh event setup, then the ten registered competitors were restored from the response spreadsheet; organizer account #111 and its data were retained. The spreadsheet is a snapshot, not a live sync. See [Supabase integration notes](supabase/README.md).
