# My Score Card

A local prototype for the Slopers & Sleighbells climbing competition. It has a mobile competitor scorecard and an organizer desk backed by the same browser-local demo data.

## Run it

Run these commands from `motiveclimbing/my-score-card`.

Requires Node.js 20.19+ or 22.12+ and npm.

```sh
npm install
npm run dev
```

Open the address printed by Vite. The scorecard shows one fixed demo climber, Juan Dela Cruz. Submit a sample result, then use **Organizer → Verify** to review it. Changes persist in this browser's `localStorage` and sync across tabs of the same browser profile. Use **Organizer → Rounds → Reset demo** to restore sample data.

```sh
npm test
npm run build
npm run preview
```

The build uses relative asset paths and hash-based routes (`#/scorecard/qualification`, `#/scorecard/finals`, `#/organizer`) so it works under a GitHub Pages repository path.

## Publish on GitHub Pages

The repository includes `.github/workflows/pages.yml`, which tests and builds `my-score-card` and publishes its `dist` directory when `main` is pushed. Create a GitHub repository for the parent `motiveclimbing` folder, push `main`, then set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The published address will be `https://<account>.github.io/<repository>/` unless you use a custom domain. The Pages site remains a browser-local demo with no shared scores or organizer access control.

## Included workflow

- Qualification: three walls with ten problems each. Results are Top or No send; there are no zones in qualification.
- Separate kids round: six problems.
- Finals: three problems, closed in the sample state.
- Competitor selection, result submission, optional attempt count, and pending review.
- Organizer check-in, walk-in entry, verification, rejection, correction with a local audit trail, and round open/close controls.
- CSV export of recorded entries including status. The file is a demo record, not official standings.

The scorecard displays verified result counts, but **does not calculate points, ranks, tie-breaks, or finalists**. Zone rules for the other rounds, attempt rules, finalist cutoffs, category assignments, and who may submit for kids need confirmation before any official scoring logic is added. Older browser-local qualification zone entries are retained for review and must be corrected or rejected; they are excluded from verified counts.

The interface uses a black-on-white palette with the Motive logo's royal blue (`#002cff`) as its accent. Degular is selected as the base font through a local font reference. It renders as Degular on devices where the font is installed and falls back to Arial elsewhere. A licensed webfont file or approved web kit is needed before it can display consistently on other devices.

## Demo and production boundary

This app has **no authentication or multi-device backend**. The scorecard uses a fixed demo identity, and anyone using this browser can open the organizer desk. Data can be cleared with browser storage, and another phone will not see the same results. Do not use this build as the official competition scoring system.

`src/lib/supabase.ts` provides an optional client constructor. Copy `.env.example` to `.env.local` and add a project's public URL and anon key when ready. Environment variables alone do not connect the UI to Supabase; the screens intentionally continue using local data. See [Supabase integration plan](supabase/README.md) before switching storage.
