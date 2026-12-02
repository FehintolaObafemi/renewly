# Renewly

Private, local-first subscription & bill tracker.

Renewly shows you exactly what your subscriptions and recurring bills cost, what renews next, and
what to cancel. It is free and needs no account. There is no server: everything you enter stays in
your browser (IndexedDB), on your device. No analytics, no tracking, no external APIs.

**Live app:** https://fehintolaobafemi.github.io/renewly/

> **Status: early development.** Subscriptions, the dashboard and the calendar work (milestones M1
> to M4). Add, edit, pause, cancel and delete subscriptions, and search, filter and sort the list.
> The dashboard adds them up: the cost per month and per year, every charge due in the next 30
> days, spending by category and the next 12 months. The calendar shows every coming charge on its
> day and exports the charges to your own calendar app (.ics). Renewly reminds you of charges that
> are a few days away, in the app and, if you allow it, with a notification when you open it. Load
> the demo data to look around. The import, insights and most of the settings screens are still
> placeholders. [SPEC.md](SPEC.md) is the full plan and [PROGRESS.md](PROGRESS.md) tracks what is
> built.

## Development

You need Node.js 22 (see `.nvmrc`) and npm.

```sh
npm ci        # install the exact dependencies from package-lock.json
npm run dev   # start the dev server at http://localhost:5173/renewly/
```

| Script              | What it does                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `npm run dev`       | Dev server with hot reload                                          |
| `npm run build`     | Type-check, then build the production app into `dist/`              |
| `npm run preview`   | Serve the production build at http://localhost:4173/renewly/        |
| `npm run lint`      | ESLint, then a Prettier formatting check                            |
| `npm run format`    | Rewrite files with Prettier                                         |
| `npm run typecheck` | TypeScript in strict mode, no output                                |
| `npm test`          | Unit and component tests (Vitest + React Testing Library)           |
| `npm run e2e`       | End-to-end tests (Playwright), run against a fresh production build |

The end-to-end tests need a browser the first time: `npx playwright install chromium`.

Before you push, make sure this passes:

```sh
npm run lint && npm run typecheck && npm test && npm run build
```

## Tech stack

Vite · React 18 · TypeScript (strict) · Tailwind CSS · React Router (HashRouter) · Dexie (IndexedDB) ·
Zod · date-fns · Recharts · vite-plugin-pwa · Vitest + React Testing Library · Playwright ·
ESLint + Prettier.

## Project layout

| Path                | What lives there                                         |
| ------------------- | -------------------------------------------------------- |
| `src/lib`           | Pure logic with no UI, fully unit tested                 |
| `src/db`            | The IndexedDB database (Dexie)                           |
| `src/components`    | The app shell and shared UI                              |
| `src/pages`         | One component per screen                                 |
| `src/hooks`         | React hooks                                              |
| `src/test`          | Test setup and helpers                                   |
| `public`            | Files served as they are, such as the icon               |
| `e2e`               | Playwright end-to-end tests                              |
| `.github/workflows` | CI (`ci.yml`) and GitHub Pages deployment (`deploy.yml`) |

## Deployment

Every push to `main` is built and published to GitHub Pages by `.github/workflows/deploy.yml`.

One-time setup: in the repository's **Settings → Pages**, set **Source** to **GitHub Actions**.
