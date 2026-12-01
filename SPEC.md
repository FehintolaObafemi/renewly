# Renewly: SPEC

## Product
Renewly is a free, private, local-first web app (installable PWA) that shows people exactly what their
subscriptions and recurring bills cost, what renews next, and what to cancel. No account, no server:
all data lives in the browser (IndexedDB). Hosted free on GitHub Pages.
Target user: anyone paying for 10+ subscriptions who has lost track.

## Stack (do not change)
Vite + React 18 + TypeScript (strict) · Tailwind CSS · React Router (HashRouter, for GitHub Pages) ·
Dexie (IndexedDB) · Zod · date-fns · Recharts · vite-plugin-pwa · Vitest + React Testing Library ·
Playwright · ESLint + Prettier · npm. Vite base path: "/renewly/".
npm scripts: dev, build, preview, lint, typecheck, test, e2e.

## Structure
src/lib (pure logic, fully unit tested) · src/db (Dexie schema + repositories) · src/components ·
src/pages · src/hooks · e2e/ · .github/workflows/ci.yml · .github/workflows/deploy.yml

## Data model
Subscription: id (uuid), name, amountCents (integer), currency (ISO 4217),
cycle (weekly|monthly|quarterly|yearly|custom), intervalDays (custom only), nextChargeDate (YYYY-MM-DD),
startDate, category (Streaming, Software, Music, News, Cloud, Fitness, Gaming, Utilities, Insurance, Other),
paymentLabel, cancelUrl, notes, trialEndsOn (optional), status (active|paused|cancelled),
usage (1-5, optional), priceHistory [{date, amountCents}], createdAt, updatedAt.
Settings: baseCurrency, exchangeRates (manual map to base), reminderDaysBefore (default 3),
theme (system|light|dark), onboarded, notifiedKeys.

## Core logic (src/lib)
- rollForward: advance a past nextChargeDate by cycle to the next future date; month-end safe (Jan 31 -> Feb 28/29).
- normalize: monthly and yearly cost per subscription and totals in base currency; paused/cancelled excluded.
- upcoming(days): every charge occurrence within N days (weekly subs can appear several times).
- detectRecurring(rows): from CSV rows (date, description, amount), group by normalized merchant; flag series
  with >=3 charges at regular intervals (+/-3 days) and similar amounts (+/-10%); infer cycle; confidence 0-1.
- insights: price increases (priceHistory), trials ending in <=7 days, low value (usage <=2 and >=10/month in
  base currency), duplicates in same category, total potential yearly savings.
- ics: export .ics with one recurring VEVENT per subscription (correct RRULE) and a VALARM reminderDaysBefore.

## Screens
/welcome (first run, "Load demo data") · / dashboard · /subscriptions (list) · /subscriptions/new and /:id (form) ·
/calendar · /import · /insights · /settings. App shell: sidebar on desktop, bottom nav on mobile.

## Milestones
M1 Foundation: scaffold with the full stack; app shell + routes with placeholder pages; Dexie schema + Zod
   schemas; rollForward + normalize with thorough unit tests; ci.yml (lint, typecheck, test, build on PRs and
   main); deploy.yml (build + deploy to GitHub Pages on push to main); README stub.
   AC: all scripts pass; deploy workflow present.
M2 Subscriptions: list with search, category filter, sort (next charge, cost, name); add/edit form with Zod
   validation; delete with confirm; pause/cancel; priceHistory entry on amount change; "Load demo data"
   (15 realistic subscriptions) on /welcome. AC: CRUD survives reload; component tests.
M3 Dashboard: monthly + yearly totals, active count, next-30-days list with total, spend-by-category donut,
   12-month projection bar chart, empty state. AC: figures match lib tests.
M4 Calendar & reminders: month grid of charges, click day for details; upcoming(); .ics export (all or one);
   in-app reminder banner + Notification API (permission asked in settings; on app open, notify for charges
   within reminderDaysBefore; never notify twice via notifiedKeys). AC: unit tests parse the .ics and verify RRULEs.
M5 CSV import: upload CSV, map columns with auto-guess, parse common date and amount formats; detectRecurring;
   review screen with checkboxes and editable name/category/cycle; import selected. Ship
   public/sample-statement.csv. AC: detectRecurring tests with monthly, yearly, weekly, and noise fixtures.
M6 Settings & data: base currency + manual rates table; reminder days; theme; export JSON backup; import JSON
   (validated; merge or replace); wipe all data with confirm. AC: export -> wipe -> import round-trip test.
M7 Insights: insights() + /insights page with cards for potential savings, price increases, trials ending,
   low value, duplicates; actions: open cancelUrl, mark cancelled. AC: unit test per rule.
M8 PWA & polish: manifest + generated icons, offline support, installable; first-run onboarding; accessibility
   pass (labels, focus, contrast); empty/loading/error states; Playwright e2e: add subscription -> dashboard
   total updates; import sample CSV; export backup. e2e runs in CI. AC: e2e green in CI.

## Definition of done (every milestone)
lint, typecheck, tests, build all green · no console errors · works at 375px and 1280px · keyboard
accessible · dark mode correct · PROGRESS.md updated.
