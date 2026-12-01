# Renewly: progress

[SPEC.md](SPEC.md) is the source of truth. This file records what has been built, the decisions
made on the way, known issues and what to do next. Update it at the end of every milestone.

| Milestone                 | Status      |
| ------------------------- | ----------- |
| M1 Foundation             | Done        |
| M2 Subscriptions          | Done        |
| M3 Dashboard              | Next        |
| M4 Calendar and reminders | Not started |
| M5 CSV import             | Not started |
| M6 Settings and data      | Not started |
| M7 Insights               | Not started |
| M8 PWA and polish         | Not started |

## Working on this repository

Read this before trying to push anything.

- **The GitHub tools cannot write to this repository.** In the M1 and M2 sessions the GitHub
  integration answered 403 "Resource not accessible by integration" to every write: creating
  the repository, creating a branch, pushing a file. Both milestones were pushed with git and
  a fine-grained personal access token that the owner supplied, and the M2 pull request was
  opened and squash-merged through the GitHub REST API with the same token. Until the
  integration is given write access, a session needs such a token: Contents and Pull requests
  (read and write), plus Workflows whenever a file under `.github/workflows` changes.
- **The GitHub tools cannot read single files here either.** `get_file_contents` on a file
  fails with "malformed Git blob SHA", because the tools do not expect SHA-256 ids. Listing
  branches, directories, commits and pull requests works. Read files from a `git clone`.
- The repository uses the SHA-256 object format, so commit ids are 64 characters long. Always
  start from `git clone`, which picks the format up. A repository made with a plain
  `git init` is SHA-1 and cannot push to it.
- Keep binary files out of the repository: pushes may have to go through the GitHub API,
  which only takes text. The only icon is an SVG.
- Never put a token in a file, a commit or the git configuration. Pass it to git for one
  command at a time through the environment.

## M2 Subscriptions

Shipped through a pull request from the `m2-subscriptions` branch, squash-merged into `main`.

### Acceptance criteria

- [x] CRUD survives reload. Checked at three levels: the repository tests close and reopen
      the database after each kind of write; `src/crud.test.tsx` creates, reads, updates and
      deletes through the screens and restarts the whole app in between; and
      `e2e/subscriptions.spec.ts` reloads a real browser page after each operation.
- [x] Component tests: the list (`SubscriptionsPage.test.tsx`), the form
      (`SubscriptionFormPage.test.tsx`), the welcome screen (`WelcomePage.test.tsx`), the
      confirmation dialog (`ConfirmDialog.test.tsx`) and the hooks.

### What was built

- **The list** (`/subscriptions`): every subscription with its price, billing cycle, monthly
  equivalent, next charge date and status. Search, category filter and sorting by next
  charge, cost or name. An empty state, a "nothing matches" state and a count.
- **The add/edit form** (`/subscriptions/new`, `/subscriptions/:id`) for every field of the
  data model, validated with Zod. Messages appear next to their fields after the first
  attempt to save and clear as the fields are corrected.
- **Delete with confirm**, in a modal dialog that says what deleting does and does not do.
- **Pause, resume, mark cancelled and reactivate**, from the list and from the form.
- **Price history**: changing the amount records the old price. The edit form lists it.
- **"Load demo data"** on `/welcome`: 15 realistic subscriptions, dated from today.
- **Repositories** (`src/db/subscriptionRepository.ts`, `src/db/settingsRepository.ts`) and
  the hooks that read through them and re-render when the data changes.
- **Next charge dates stay current**: `rollForward` is applied on every save and whenever
  the app opens or the day changes.

### Definition of done

- Lint, typecheck, tests and build are green: 30 test files, 947 tests.
- No console errors: every e2e test fails on a console error, a failed request or a request
  to another origin.
- Works at 375px and 1280px: the e2e tests run at both sizes and check for sideways
  scrolling and clipped buttons. Screens were also checked by eye at both sizes.
- Keyboard accessible: an e2e test adds and deletes a subscription with the keyboard alone.
  The dialog starts on Cancel, closes on Escape and gives the focus back. A one-off axe-core
  scan of the new screens in eleven states, both themes and both widths, found no violations
  (it did find one on the way, since fixed: see "Row actions" below).
- Dark mode correct: checked by the same scan (contrast) and by an e2e test.

### Key decisions

**Data and logic**

- **A price history entry is the price that was replaced.** `{ date, amountCents }` means
  "it cost `amountCents` until `date`", the day the amount was changed. The current price
  is only ever `subscription.amountCents`, so nothing is stored twice. Every change of
  amount adds one entry, including a correction made minutes after creating the
  subscription. A change of currency alone adds nothing, and entries carry no currency:
  they are read in the subscription's current one.
- **`subscriptionDraftSchema`** is the part of a subscription a person fills in (everything
  except `id`, `priceHistory`, `createdAt`, `updatedAt`). The form and the repositories both
  validate with it, so the form can never accept what storage would reject. The error
  messages in `schemas.ts` are written for people and shown as they are.
- `amountCentsSchema` now has an upper limit, `MAX_AMOUNT_CENTS` (999,999,999.99).
- **The form converts text first, then validates** (`parseSubscriptionForm`). Amounts take
  "9.99", "9,99", "9.9" or "10"; thousands separators and a third decimal are rejected as
  ambiguous. A cancel link typed without a scheme gets `https://`; anything that names its
  own scheme is left alone for the schema to reject. `intervalDays` is only read for a
  custom cycle. A category has to be chosen; the currency starts as the base currency and
  the start date as today.
- **Stored next charge dates are kept current** rather than worked out on screen.
  `keepChargeDateCurrent` runs on create, edit and status change, and
  `rollForwardSubscriptions` runs when the app shell mounts and when the day changes
  (`useToday` notices a new day within a minute, or as soon as the tab is looked at again).
  Only active subscriptions move. Resuming a paused one therefore lands on its next charge
  from today. This is the app keeping data current, not an edit, so it leaves `updatedAt`
  alone.
- **Sorting.** Next charge: soonest first. Cost: most expensive per month first, compared
  in the base currency; a currency without a rate is compared by its own amount as it
  stands. In both, paused and cancelled subscriptions come last. Name: A to Z for all.
- **Search** looks at the name, category, payment method and notes, ignores case and
  accents, and needs every word to match.
- **Demo data** has fixed ids, so loading it twice never duplicates it and never touches the
  user's own subscriptions. It is priced in the base currency so totals need no exchange
  rates, and built to give later milestones something to find: overlap in Music and
  Streaming, little-used plans, price rises, a trial ending in five days, every category
  and every cycle. After loading, the app opens the list. Once the dashboard exists (M3),
  that is the better place to land.
- Ids come from `newId()`: `crypto.randomUUID()`, with a fallback for pages served over
  plain http (a phone on the same Wi-Fi during development), where it does not exist.

**Screens**

- **The list filters live in the app shell's state**, handed to the screens through the
  router's outlet context (`useShellContext`). They survive a trip to the form and back and
  reset on reload. They are deliberately not in the URL: React Router applies URL changes as
  low-priority updates, so a text box driven by the URL can show stale text between two
  quick keystrokes, and a second quick change could undo the first.
- **Row actions are named after their subscription**: the button shows "Pause" and its
  `aria-label` is "Pause Netflix". The label always starts with the visible words, so what
  is seen is part of what a screen reader says and voice control ("click Pause") works.
  axe-core flags it when the two drift apart, as "Mark Netflix as cancelled" once did.
- **The confirmation dialog is the browser's own modal `<dialog>`.** jsdom does not
  implement it, so `src/test/setup.ts` adds a minimal `showModal`/`close`.
- **Messages from one screen to the next** ("Netflix added") travel in the router's
  navigation state. The list copies the message into its own state and removes it from the
  history entry, so Back and Reload do not repeat it. It is shown in a `role="status"`
  region that is always on the page.
- After a save succeeds the form stays locked until the page moves on. Unlocking it in
  between let a double click add the same subscription twice.
- `useLiveQuery` is a small hook of our own on top of Dexie's `liveQuery`, so the stack
  gains no dependency. Pass it a function with a stable identity.
- The form shows a hint under each field rather than above it, so that the labels and boxes
  of two fields side by side line up.

**Tests**

- `src/test/setup.ts` loads `fake-indexeddb` for every test file. Tests that touch the
  database call `resetDatabase()` in `beforeEach`.
- `src/test/app.tsx` has `renderApp(path)`, `freezeToday(y, m, d)` (fakes only the date, so
  timers and waiting still work), `listedNames()` and `rowFor(name)`.
- To make a repository call fail in a component test, spy on the module:
  `vi.spyOn(repository, 'addSubscription').mockRejectedValue(...)`.
- The tests were checked by breaking the code on purpose in about sixty places and
  confirming that each break made a test fail.

## M1 Foundation

Pushed straight to `main`, as the first commits of a new repository.

### Acceptance criteria

- [x] All scripts pass: `npm ci && npm run lint && npm run typecheck && npm test && npm run build`
      are green (441 unit and component tests). `npm run e2e` is green as well (10 smoke tests,
      each at 1280px and at 375px), and `npm run dev` and `npm run preview` serve the app.
- [x] Deploy workflow present: `.github/workflows/deploy.yml` builds and publishes to GitHub Pages
      on every push to `main`. Pages is switched on (Source: "GitHub Actions") and the site is
      at https://fehintolaobafemi.github.io/renewly/.

### What was built

- **Scaffold with the full stack.** Vite 8, React 18, TypeScript 6 (strict), Tailwind CSS 4,
  React Router 7 (HashRouter), Dexie 4, Zod 4, date-fns 4, Recharts 3, vite-plugin-pwa 2,
  Vitest 5 + React Testing Library, Playwright, ESLint 10 + Prettier. Base path `/renewly/`.
  Scripts: `dev`, `build`, `preview`, `lint`, `typecheck`, `test`, `e2e`, plus `format`.
- **App shell and routes** (`src/components`, `src/pages`, `src/App.tsx`). Sidebar on desktop;
  top bar and bottom navigation on mobile. Routes: `/`, `/subscriptions`,
  `/subscriptions/new`, `/subscriptions/:id`, `/calendar`, `/import`, `/insights`,
  `/settings`, `/welcome` (stands alone, outside the shell) and a not-found screen. Every
  screen started as a placeholder that says what it will do.
- **Zod schemas** (`src/lib/schemas.ts`): `subscriptionSchema`, `settingsSchema` and the
  types inferred from them (`Subscription`, `Settings`, `Cycle`, `Category`, ...).
- **Dexie schema** (`src/db/db.ts`): database `renewly`, version 1, tables `subscriptions`
  and `settings`. The repositories came with M2.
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
- `/welcome` is rendered outside the shell. Nothing redirects to it yet (see "Known issues").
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

## Known issues

- The repository has no description yet. It should read "Private, local-first subscription &
  bill tracker": repository page → About. The tokens used so far could not change settings.
- **A deploy can discard what someone is typing.** The service worker uses `autoUpdate`,
  which reloads an open tab when a new version activates. Now that there are forms, a
  reload just after a deploy loses an unsaved subscription. Revisit in M8 (ask before
  reloading), or sooner if it bites.
- **A corrected typo counts as a price change.** Fixing a mistyped amount adds a price
  history entry like any other change. M7's "price increases" should allow for that, for
  example by ignoring changes made on the day the subscription was created.
- Price history entries cannot be edited or removed, and the demo data can only be removed
  one subscription at a time until M6 adds "wipe all data".
- There is no error boundary yet: an unexpected error while drawing a screen would leave a
  blank page. Failed reads and writes are handled and reported; this is about bugs. M8
  ("error states") should add one around the routes.
- The list filters reset on reload, by design (see the M2 decisions).
- A free trial is stored but not shown in the list. M7 covers trials that are ending.
- The JavaScript bundle is 441 kB (138 kB gzipped) now that Dexie, Zod and date-fns are in
  use. Recharts arrives with M3: load the charts lazily.
- e2e tests are not run in CI yet (planned for M8). Locally: `npx playwright install chromium`
  once, then `npm run e2e`.
- The web app manifest has only an SVG icon, so the app is not installable everywhere yet.
  Proper icons are M8. To keep binary files out of the repository, generate PNG icons at
  build time from `public/favicon.svg` (for example with `@vite-pwa/assets-generator`)
  rather than committing them.
- Screen readers are not told about route changes, and focus stays where it was. Planned for
  the accessibility pass in M8.
- First run does not redirect to `/welcome` (`onboarded` is in the settings schema but
  nothing reads it yet).
- eslint-plugin-jsx-a11y is still not installed (no ESLint 10 support). Accessibility is
  checked by tests and by one-off axe-core scans instead.
- There is no LICENSE file. That is the repository owner's decision.

## Suggested next steps (M3 Dashboard)

1. Totals and active count: `normalize(subscriptions, settings)` with `useSubscriptions()`
   and `useSettings()`. The active count is `items.length`. Show `missingRates` as a hint
   to add exchange rates rather than hiding those subscriptions silently.
2. Next-30-days list with its total: this needs `upcoming(days)` from the spec's core logic
   (a weekly plan appears several times). Build it in `src/lib` on top of `addCycles`; M4
   reuses it for the calendar.
3. Charts: the spend-by-category donut and the 12-month projection with Recharts. Load them
   with `React.lazy` so the first screen stays light, and give each chart a text
   alternative (a table or list of the same figures).
4. "Figures match lib tests": render the dashboard from the same fixtures the `normalize`
   tests use and assert the same numbers on screen. `formatMoney` does the formatting.
5. Empty state: link to "Add subscription" and to the demo data. Then send people to the
   dashboard after loading the demo data, and from the welcome screen.
