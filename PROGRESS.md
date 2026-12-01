# Renewly: progress

[SPEC.md](SPEC.md) is the source of truth. This file records what has been built, the decisions
made on the way, known issues and what to do next. Update it at the end of every milestone.

| Milestone                 | Status      |
| ------------------------- | ----------- |
| M1 Foundation             | Done        |
| M2 Subscriptions          | Next        |
| M3 Dashboard              | Not started |
| M4 Calendar and reminders | Not started |
| M5 CSV import             | Not started |
| M6 Settings and data      | Not started |
| M7 Insights               | Not started |
| M8 PWA and polish         | Not started |

## M1 Foundation

Pushed straight to `main`, as the first commits of a new repository. Every later milestone
goes through a branch and a pull request.

### Acceptance criteria

- [x] All scripts pass: `npm ci && npm run lint && npm run typecheck && npm test && npm run build`
      are green (441 unit and component tests). `npm run e2e` is green as well (10 smoke tests,
      each at 1280px and at 375px), and `npm run dev` and `npm run preview` serve the app.
- [x] Deploy workflow present: `.github/workflows/deploy.yml` builds and publishes to GitHub Pages
      on every push to `main`. It cannot succeed until Pages is switched on: see "Known issues".

### What was built

- **Scaffold with the full stack.** Vite 8, React 18, TypeScript 6 (strict), Tailwind CSS 4,
  React Router 7 (HashRouter), Dexie 4, Zod 4, date-fns 4, Recharts 3, vite-plugin-pwa 2,
  Vitest 5 + React Testing Library, Playwright, ESLint 10 + Prettier. Base path `/renewly/`.
  Scripts: `dev`, `build`, `preview`, `lint`, `typecheck`, `test`, `e2e`, plus `format`.
- **App shell and routes** (`src/components`, `src/pages`, `src/App.tsx`). Sidebar on desktop;
  top bar and bottom navigation on mobile. Routes: `/`, `/subscriptions`,
  `/subscriptions/new`, `/subscriptions/:id`, `/calendar`, `/import`, `/insights`,
  `/settings`, `/welcome` (stands alone, outside the shell) and a not-found screen. Every
  screen is a placeholder that says what it will do.
- **Zod schemas** (`src/lib/schemas.ts`): `subscriptionSchema`, `settingsSchema` and the
  types inferred from them (`Subscription`, `Settings`, `Cycle`, `Category`, ...).
- **Dexie schema** (`src/db/db.ts`): database `renewly`, version 1, tables `subscriptions`
  and `settings`. No repositories yet: they arrive with M2.
- **Core logic** (`src/lib`): `rollForward` (and its building block `addCycles`),
  `normalize` (with `normalizeSubscription`, `chargesPerYear`, `rateToBase`), date helpers
  (`dates.ts`) and `resolveTheme`.
- **Theme.** The app follows the device's light or dark setting, live (`useTheme`).
- **Tests.** Unit tests next to the code (`*.test.ts(x)`), helpers in `src/test`. The date
  logic is also run in eight time zones and compared with a slow reference implementation.
  `e2e/smoke.spec.ts` checks the built app at both screen sizes.
- **CI and deployment.** `ci.yml` runs lint, typecheck, test and build on pull requests and on
  `main`. `deploy.yml` builds and deploys to GitHub Pages on pushes to `main`.
- **README stub**, this file, and SPEC.md (verbatim; excluded from Prettier so it stays so).

### Definition of done

- Lint, typecheck, tests and build are green.
- No console errors: the e2e tour of every screen fails on any console error, failed request
  or request to another origin.
- Works at 375px and 1280px: checked by the e2e tests (right navigation for the size, no
  sideways scrolling, no clipped labels, content clear of the bottom bar) and by eye.
- Keyboard accessible: skip button, visible focus ring on every stop, navigation by Tab and
  Enter (e2e). A one-off axe-core scan of every route, in both themes and at both widths,
  found no violations (axe-core is not a project dependency).
- Dark mode correct: follows the device and switches live (unit and e2e tests); contrast
  passed the axe-core scan in both themes.

### Key decisions

**Tooling**

- Versions are the current majors as of December 2026, with three deliberate exceptions.
  React stays on 18 (the spec). React Router is therefore 7 (`react-router` package), since
  8 needs React 19. TypeScript is pinned to `~6.0` because typescript-eslint 8 does not
  support TypeScript 7 yet.
- `react-is@18` is a direct dependency on purpose. Recharts 3 has it as a peer; left alone,
  npm installs v19, which does not recognise React 18 elements. Keep it in step with React.
- Tailwind 4 is configured in CSS (`src/index.css`); there is no `tailwind.config.js`.
- ESLint uses the flat config with type-aware rules. `npm run lint` also runs
  `prettier --check`; fix formatting with `npm run format`. eslint-plugin-jsx-a11y is not
  installed because it does not support ESLint 10 yet.
- `overrides` in package.json moves workbox-build's `glob` to 14. That clears two moderate
  advisories in build-time-only code. The generated service worker is byte-for-byte the
  same with and without it. Remove the override once workbox-build depends on a fixed glob.
- Vitest globals are off: tests import `describe`, `it` and `expect`. `src/test` holds the
  setup file, a subscription factory, a fake `matchMedia` and the time-zone helper.
- Playwright runs against the production build served by `vite preview` under `/renewly/`,
  in two projects: `desktop` (1280px) and `mobile` (375px). Not in CI until M8, per the spec.
- Keep binary files out of the repository: pushes may have to go through the GitHub API,
  which only takes text. The only icon is an SVG.
- The repository on GitHub uses the SHA-256 object format, so commit ids are 64 characters
  long. Always start from `git clone`, which picks the format up. A repository made with a
  plain `git init` is SHA-1 and cannot push to it.

**Data model**

- Dates are `YYYY-MM-DD` strings everywhere. Parse them with `parseIsoDate` (local
  midnight) and format with `toIsoDate`. Never use `new Date('2025-01-31')` or
  `toISOString()` for a calendar date: both go through UTC and shift the day in some zones.
  Logic takes `today` as an argument (`todayIso()` supplies it), which keeps it testable.
- `createdAt` and `updatedAt` are ISO 8601 UTC strings (`new Date().toISOString()`).
- `amountCents` is hundredths of the main unit for every currency, including those without
  minor units: ¥1500 is stored as 150000. Formatting divides by 100.
- `exchangeRates[code]` is what one unit of `code` is worth in the base currency. With base
  USD, `{ EUR: 1.08 }` means 1 EUR = 1.08 USD. The base currency is always 1.
- `subscriptionSchema`: `intervalDays` is required for `custom` and rejected for every other
  cycle. `paymentLabel`, `cancelUrl`, `notes` and `priceHistory` default to empty.
  `cancelUrl` must be empty or an http(s) link, so a restored backup cannot carry a
  `javascript:` link. Unknown keys are dropped. Limits: name 80 characters, payment label 60,
  notes 2000, interval 1 to 3660 days, usage 1 to 5.
- `settingsSchema` gives every field a default, so `settingsSchema.parse(stored ?? {})`
  always yields complete settings, including after new settings are added later.
  `reminderDaysBefore` accepts 0 to 30.
- Dexie v1 stores: `subscriptions: 'id, name, nextChargeDate, category, status'` and
  `settings: ''`. The settings are one record under the key `SETTINGS_KEY` (`'app'`), which
  is kept outside the record so the stored object is exactly a `Settings`. Use
  `createDb(name)` with `fake-indexeddb/auto` in tests. Never edit a released version: add
  `version(2)` with an upgrade.

**Core logic**

- `rollForward(schedule, today)` returns the first charge on or after `today`. A charge due
  today is not "past" and comes back unchanged.
- Month-based cycles are counted from the original date, never from the previous charge, so
  Jan 31 goes to Feb 28 (or 29), then Mar 31. Once a plan has been saved as Feb 28 the 31st
  would be lost, so when `nextChargeDate` is the last day of its month and `startDate` has a
  later day-of-month, that day is used as the billing day. Only the day-of-month of
  `startDate` is read, and only for monthly, quarterly and yearly plans.
- `addCycles(schedule, n)` gives the nth charge after `nextChargeDate`. It is the building
  block for `upcoming()` in M4.
- `normalize` counts charges per year as: weekly 52, monthly 12, quarterly 4, yearly 1,
  custom 365 / intervalDays. A custom interval of whole weeks counts in weeks (every 14 days
  is 26 a year), so "every 7 days" costs the same as "weekly". Monthly cost is yearly / 12.
- Each figure is rounded to whole cents once, at the end, halves up. Totals are the sum of
  the rounded per-subscription figures, so a list of rows always adds up to its total.
- Only `active` subscriptions are in `normalize()`'s items and totals. Use
  `normalizeSubscription()` to price a paused or cancelled one.
- A currency without a usable rate is never guessed: its base figures are `null`, it is left
  out of the totals and it is listed in `missingRates` so the UI can ask for a rate.
- Lib functions throw `RangeError` on malformed dates and on a custom cycle without a valid
  `intervalDays`. Data that went through the Zod schemas never triggers this.

**App shell and UI**

- Desktop (`md`, 768px and up): a sidebar with all six destinations. Mobile: a top bar with
  the logo and Settings, and a bottom bar with the other five. Six items do not fit a 375px
  bottom bar without clipping "Subscriptions".
- `/welcome` is rendered outside the shell. Nothing redirects to it yet.
- The skip-to-content control is a button, not an `href="#main"` link: with HashRouter the
  part after `#` is the route, so an in-page anchor would navigate.
- Theme: `useTheme(theme)` sets `data-theme="light|dark"` on `<html>`, and Tailwind's
  `dark:` variant is bound to that attribute. Until M6 adds the setting, `App` calls
  `useTheme()` with the default, `system`.
- No web fonts or other third-party assets: the app makes no request to any other origin,
  and an e2e test fails if it ever does.
- Colours: slate neutrals with a teal accent. Shared class strings are in
  `src/components/styles.ts`. Icons are hand-written inline SVG (`icons.tsx`), so there is
  no icon dependency.
- PWA: vite-plugin-pwa generates the service worker and a minimal manifest.
  `registerType: 'autoUpdate'` with `registerSW({ immediate: true })` means a new deploy
  replaces the old version and reloads open tabs without asking.

### Known issues

- **The GitHub tools cannot write to this repository.** In the M1 session the GitHub
  integration could neither create the repository nor push to it (403 "Resource not
  accessible by integration"). The owner created the repository, and M1 was pushed with git
  and a personal access token the owner supplied for that session. Until the integration is
  given write access, each session needs such a token: Contents and Pull requests (read and
  write), plus Workflows whenever a file under `.github/workflows` changes.
- **GitHub Pages has to be switched on by hand**, once: repository Settings → Pages → Source:
  "GitHub Actions". The M1 token was not allowed to do it. Until then the Deploy workflow
  fails at "Set up GitHub Pages", as its first run did; the install and build steps before
  it passed. Re-run it afterwards (it also has a manual "Run workflow" button). The upload
  and deploy steps have therefore never run yet.
- The repository has no description yet (the M1 token could not change settings either). It
  should read "Private, local-first subscription & bill tracker": repository page → About.
- e2e tests are not run in CI yet (planned for M8). Locally: `npx playwright install chromium`
  once, then `npm run e2e`.
- The web app manifest has only an SVG icon, so the app is not installable everywhere yet.
  Proper icons are M8. To keep binary files out of the repository, generate PNG icons at
  build time from `public/favicon.svg` (for example with `@vite-pwa/assets-generator`)
  rather than committing them.
- `autoUpdate` reloads an open tab when a new version activates. Once there are forms, that
  could discard what someone is typing just after a deploy. Revisit in M8 (prompt to reload).
- Screen readers are not told about route changes, and focus stays where it was. Planned for
  the accessibility pass in M8.
- First run does not redirect to `/welcome` (`onboarded` is in the settings schema but
  nothing reads it yet).
- Recharts, Dexie and Zod are installed, but no screen imports them yet, so they are not in
  the bundle. The first chart arrives in M3.
- There is no LICENSE file. That is the repository owner's decision.

### Suggested next steps (M2 Subscriptions)

1. Add repositories in `src/db`: subscriptions (list, get, create, update, delete; validate
   with `subscriptionSchema`; set `createdAt` and `updatedAt`; append to `priceHistory`
   when `amountCents` changes) and settings (`settingsSchema.parse(stored ?? {})`, update).
2. Add a hook that re-renders on database changes: Dexie's `liveQuery` with
   `useSyncExternalStore`, or the official `dexie-react-hooks`.
3. Add a money formatter in `src/lib` (`Intl.NumberFormat`, `amountCents / 100`).
4. Build the list (search, category filter, sort by next charge, cost, name). Sort by cost
   with `normalizeSubscription(...).monthlyBaseCents`.
5. Build the add/edit form. Zod 4 cannot `.pick()`, `.omit()` or `.partial()` a schema that
   has a refinement, so derive the form schema from `subscriptionFieldsSchema` in
   `src/lib/schemas.ts` (export it) and apply the `intervalDays` rule again.
6. On load, pass each active subscription with a past `nextChargeDate` through
   `rollForward(subscription, todayIso())` and save the result.
7. "Load demo data" on `/welcome`: 15 subscriptions with dates relative to today.
