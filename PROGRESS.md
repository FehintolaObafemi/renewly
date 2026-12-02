# Renewly: progress

[SPEC.md](SPEC.md) is the source of truth. This file records what has been built, the decisions
made on the way, known issues and what to do next. Update it at the end of every milestone.

| Milestone                 | Status      |
| ------------------------- | ----------- |
| M1 Foundation             | Done        |
| M2 Subscriptions          | Done        |
| M3 Dashboard              | Done        |
| M4 Calendar and reminders | Done        |
| M5 CSV import             | Next        |
| M6 Settings and data      | Not started |
| M7 Insights               | Not started |
| M8 PWA and polish         | Not started |

## Working on this repository

Read this before trying to push anything.

- **The GitHub tools cannot write to this repository.** In every session so far (M1 to M4)
  the GitHub integration answered 403 "Resource not accessible by integration" to every
  write: creating the repository, creating a branch, pushing a file. All four milestones
  were pushed with git and a fine-grained personal access token that the owner supplied,
  and the pull requests (M2, M3, M4) were opened and squash-merged through the GitHub REST
  API with the same token. Until the integration is given write access, a session needs
  such a token: Contents and Pull requests (read and write), plus Workflows whenever a file
  under `.github/workflows` changes.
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

## M4 Calendar and reminders

Shipped through a pull request from the `m4-calendar-reminders` branch, squash-merged into
`main`.

### Acceptance criteria

- [x] Unit tests parse the .ics and verify RRULEs. `src/lib/ics.test.ts` exports
      subscriptions with `buildIcs` and reads the file back with a reader written for the
      tests (`src/test/ics.ts`), which refuses a file that breaks the format: wrong line
      endings, a line over 75 bytes, a character cut in half by folding, blocks that do not
      close. Every event's RRULE is then checked twice. First against the rule that is
      expected word for word, for each billing cycle and for the days that need care (the
      29th, 30th and 31st, and 29 February). Then by working out the dates the rule
      produces, the way RFC 5545 tells a calendar app to, and comparing them with the
      dates Renewly itself expects (`chargeDatesBetween`): for every cycle, from start dates
      on every kind of day over 15 months with a leap February in them, with and without
      the billing day that `startDate` remembers, exported on the day, a day late, weeks
      late and more than a year late. The reader is itself tested against the examples
      printed in RFC 5545 (`src/test/ics.test.ts`).

### What was built

- **The calendar** (`/calendar`), which replaces the placeholder:
  - **A month grid of charges**: a table with a column per day of the week, starting on
    the day weeks start where the reader lives. Every charge still to come is on its day,
    by name where there is room and as a coloured dot per charge on a phone. Today is
    marked. The month's charges are counted and added up above the grid.
  - **Click a day for details**: a day that has charges is a button. Picking it lists
    that day's charges next to the grid (under it on a phone) with the day's total; each
    charge opens its subscription. The next day with a charge is picked to begin with.
  - **Month by month**: next, previous and "Today". The calendar starts with the current
    month and can be turned ten years ahead.
  - An empty state, a "nothing is active" state and wording for a month without charges.
- **`.ics` export, all or one**: "Add to your calendar" on the calendar screen downloads a
  calendar file for every active subscription, or for the one chosen from a list. Each
  subscription is one repeating all-day event with a reminder.
- **Reminders**:
  - **A banner inside the app**, above every screen, that names the charges due within
    `reminderDaysBefore` days (three by default). It can be dismissed.
  - **Notifications** through the browser's Notification API. Permission is asked for in
    one place only, a button under Settings → Reminders. With permission, Renewly sends a
    notification when it is opened and a charge is coming up, once per charge, recorded in
    the settings' `notifiedKeys`.
- **Core logic** (`src/lib`):
  - `ics.ts`: `buildIcs`, `recurrenceRule`, `alarmTrigger`, `escapeIcsText`,
    `foldIcsLine`, `icsFileName`.
  - `calendar.ts`: `buildCalendarMonth`, `monthOf`, `shiftMonth`, `monthsBetween`,
    `firstDayOfWeek`, `weekdayNames`.
  - `reminders.ts`: `dueReminders` (which is `upcoming()` with the reminder period),
    `reminderKey`, `claimReminderKeys`, `describeReminders`, `reminderBody`.
  - `notifications.ts` (the browser's notifications behind three small functions) and
    `download.ts` (`downloadTextFile`, which M6 can use for the JSON backup).
  - `rollForward.ts` now exports `billingDayOfMonth` and `intervalInDays`, and `dates.ts`
    has `formatLongDate`.
- **Settings can be saved**: `updateSettings` and `claimReminders` in
  `src/db/settingsRepository.ts`.
- `upcoming()`, which the spec lists under this milestone, was built in M3 and is used here
  as it is.

### Definition of done

- Lint, typecheck, tests and build are green: 47 test files, 1722 tests.
- No console errors: every e2e test fails on a console error, a failed request or a request
  to another origin. `npm run e2e` is green: 37 tests, each at 1280px and at 375px.
- Works at 375px and 1280px: the e2e tests run at both sizes, and the calendar is also
  checked at 320, 480, 640, 768, 900, 1024 and 1536px for sideways scrolling, for anything
  sticking out of its card and for days big enough to hit with a finger.
- Keyboard accessible: an e2e test tabs through the calendar, checks the focus ring on
  every stop, turns the month and picks a day with Enter; another dismisses the banner
  from the keyboard. Where a press makes its own button go away or become unavailable,
  the focus is looked after (see "Keyboard and screen readers" below). A one-off axe-core
  scan of the calendar, the settings and the banner in eleven states, both themes and
  three widths, found no violations.
- Dark mode correct: checked by the same scan (contrast) and by an e2e test.

### Key decisions

**The calendar**

- **The calendar looks ahead, like the rest of the app.** It shows charges from today on:
  the days of the current month that have passed are empty, and there is no way back to
  earlier months. Renewly knows when the next charge is, not which past charges really
  happened (a subscription may have been paused, or cheaper, at the time). The screen says
  "The calendar shows the charges still to come, so it starts today". The exported
  calendar file starts on the next charge for the same reason.
- **Only days with charges are buttons.** The grid is a plain table, so screen readers
  announce the day of the week with each cell, and the keyboard stops only where there is
  something to pick. A day button's name is the full date, the number of charges, their
  total and their names; what is drawn in the cell is hidden from screen readers.
- **Which month is on show and which day is picked live in the app shell's state**, like
  the list filters, so they survive a trip to another screen and reset on reload. A
  month that has slipped into the past while the app stayed open gives way to the
  current one.
- **The week starts where the device's locale says** (`Intl.Locale`'s week information),
  with Sunday as the fallback where the browser cannot tell.
- **A month's total is the same figure as its bar on the dashboard.** The component test
  turns through the twelve months of the dashboard fixture and checks exactly that.
- A day draws up to three names; with more, two names and "+2 more". On a narrow screen
  it draws up to three dots and "+1". Both follow the room the grid has, not the screen
  (container queries, as on the dashboard).

**The calendar file**

- **One all-day event per active subscription**, on its next charge (`DTSTART` and `DTEND`
  as plain dates, one day apart) and repeating for ever. The standard allows the end to be
  left out, but not every calendar app then shows the event as lasting the day. Paused and
  cancelled subscriptions are left out.
- **The rules**: weekly `FREQ=WEEKLY`, monthly `FREQ=MONTHLY`, quarterly
  `FREQ=MONTHLY;INTERVAL=3`, yearly `FREQ=YEARLY`, custom `FREQ=DAILY;INTERVAL=n`.
- **Plans billed after the 28th need more than that.** A calendar app skips a month that
  lacks the day (the standard says so), where Renewly uses the last day of the month. So
  a plan billed on the 31st gets `BYMONTHDAY=-1`, one billed on the 30th
  `BYMONTHDAY=28,29,30;BYSETPOS=-1` (the last of those days that the month has), one on
  the 29th `BYMONTHDAY=28,29;BYSETPOS=-1`, and a yearly plan billed at the end of February
  `FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1`. The billing day is the one `rollForward` uses
  (`billingDayOfMonth`), so a plan stored as Feb 28 that started on the 31st is exported
  as the 31st.
- **The reminder goes off at 9 in the morning**, `reminderDaysBefore` days ahead. An
  all-day event starts at midnight, and a trigger of exactly three days before would ring
  at midnight. So the trigger is counted to 9:00: `-P2DT15H` for three days, `-PT15H` for
  one, `PT9H` for the day itself. Apple's and Google's calendars write all-day reminders
  the same way.
- **The same id every time** (`UID:<subscription id>@renewly`), so that a calendar app
  that looks at it can update an event instead of adding a second one.
- Text is escaped (`\\`, `;`, `,`, line breaks), lines are folded at 75 bytes without
  cutting a character in half, and every line ends with CR LF. Amounts are written the way
  the device writes them on the day of the export. The cancel link goes in as `URL` and
  in the description; the notes do not go in at all (a calendar is more easily shared than
  Renewly is).
- The events are marked `TRANSP:TRANSPARENT`, so a charge does not block the day as busy.
- "All or one" is a list next to the download button: all active subscriptions, or any one
  of them by name. Files are called `renewly-subscriptions.ics` and, say,
  `renewly-netflix.ics`.

**Reminders**

- **The banner shows what is due; the notification is sent once.** The banner lists every
  charge from today up to and including the day `reminderDaysBefore` days away, whenever
  the app is open. It needs no permission. Dismissing it lasts until the app is opened
  again and is remembered per charge, so a charge that comes within reach later still
  gets its turn. A notification, in contrast, is recorded in `notifiedKeys` and never
  repeated.
- **Permission is only ever asked for by the button in Settings.** Nothing asks on its
  own. There is no setting of Renewly's own for notifications: the browser's permission
  is the switch, and Settings says how to block them again in the browser.
- **When notifications are sent**: when the app opens, when the day changes while it is
  open, when a subscription is added or changed, and the moment permission is given.
  Several charges go into one notification ("3 charges are coming up").
- **`notifiedKeys` holds one entry per charge**: `<subscription id>:<date>`. A reminder is
  claimed in the database before it is shown, in one transaction, so two tabs opened
  together send one notification between them. Entries for charges that have passed are
  cleared out whenever a new one is added.
- **Notifications go through the service worker when one is running.** Chrome on Android
  shows them no other way, and they stay in the device's list after the tab is closed.
  `public/notification-click.js`, which `vite.config.ts` adds to the generated service
  worker, makes a click on one lead back to the app. Without a service worker (`npm run
dev`, or plain http) the page shows the notification itself.
- The number of days cannot be changed yet: that setting arrives with M6. Settings shows
  the current value in words.

**Keyboard and screen readers**

- A button that cannot be used right now ("Previous month" and "Today" in the current
  month) is marked `aria-disabled` rather than switched off. A switched-off button drops
  the keyboard focus when a press on it makes it unavailable, as "Today" does to itself.
- When a press removes its own button, the focus is moved on: to the screen after
  dismissing the banner, to the answer after "Turn on notifications".
- The month's name and the picked day's heading are announced when they change
  (`aria-live`), because the buttons that change them are elsewhere on the page.
- The banner is a region of its own ("Coming up") between the navigation and `<main>`, so
  "Skip to main content" skips it too.

**Tests**

- `src/test/ics.ts` is the calendar-file reader: `parseIcs`, `expandRecurrence` and a few
  helpers. It shares no code with `src/lib/ics.ts`. `expandRecurrence` knows the rule
  parts Renewly writes and throws on any other, so a new kind of rule cannot go unchecked.
- `src/test/notifications.ts` has `stubNotifications(permission)` and
  `stubServiceWorker()`: stand-ins that behave like a browser's (no permission, no
  notification) and record what they are asked to show.
- `src/reminders.test.tsx` tests the banner and the notifications through the whole app.
- To catch a download in a component test:
  `vi.spyOn(download, 'downloadTextFile').mockImplementation(() => undefined)`.
- **The e2e tests now run in the full Chromium, in its new headless mode**
  (`channel: 'chromium'` in `playwright.config.ts`). The "headless shell" that Playwright
  uses by default has no notifications. `npx playwright install chromium` installs both.
  In that browser a test can allow notifications (`context.grantPermissions`) and read
  the ones on show (`registration.getNotifications()`); without permission the browser
  answers "no" to the question by itself.
- One e2e assertion from M1 was wrong and passed by luck: a link to a subscription that
  does not exist was expected to read "Edit subscription", which it does only until the
  lookup finishes. It now expects "Subscription not found".
- e2e helpers: `addSubscription(page, { name, amount, dueInDays })` is in
  `e2e/support.ts`. Dates in e2e tests are always counted from today.
- The tests were checked by breaking the code on purpose in about 250 places. Six breaks
  went unnoticed at first and led to new tests. Four others change nothing that can be
  observed.
- The rules were also checked once against an implementation that is not ours: Python's
  `dateutil` worked out the dates of 23,256 exported rules and agreed with Renewly on
  every one. (Not part of the test suite: the stack has no Python.)

## M3 Dashboard

Shipped through a pull request from the `m3-dashboard` branch, squash-merged into `main`.

### Acceptance criteria

- [x] Figures match lib tests. `src/test/dashboardFixture.ts` holds twelve subscriptions
      (every billing cycle, two currencies, one without an exchange rate, one paused, one
      cancelled) and every figure the dashboard shows for them, worked out by hand with the
      arithmetic written next to it. The lib tests (`dashboard.test.ts`, `upcoming.test.ts`)
      check that the logic arrives at those figures, and `DashboardPage.test.tsx` renders the
      screen from the same subscriptions and checks that the very same figures are on it:
      both totals, the active count, all 13 charges of the next 30 days and their total, the
      seven categories with their shares, and the twelve months. The demo data's totals
      (239.29 a month, 2,871.55 a year, 13 active) are checked the same way at four levels:
      `demoData.test.ts`, `dashboard.test.ts`, the component test and `e2e/dashboard.spec.ts`.

### What was built

- **The dashboard** (`/`), which replaces the placeholder:
  - **Monthly total, yearly total and the number of active subscriptions**, with how many
    more are paused or cancelled.
  - **Next 30 days**: every charge from today up to and including the day 30 days from now,
    soonest first, with its date, how far off it is and its amount, and the total. A weekly
    subscription is listed once for every week. The first eight are shown; a button unfolds
    the rest. Each charge links to its subscription.
  - **Spending by category**: a donut, with the monthly total in the middle, and next to it
    the same figures as a list (category, cost per month, share).
  - **Next 12 months**: a bar chart of the charges still to come in each calendar month,
    and the same figures as a table that unfolds under it.
  - **Empty state** with the two ways to start (add a subscription, try the demo data), and
    a "nothing is active" state for when everything is paused or cancelled.
  - A notice when active subscriptions are left out because their currency has no exchange
    rate, saying how many and in which currencies.
- **Core logic** (`src/lib`):
  - `upcoming(subscriptions, days, today)` from the spec, with `chargesBetween`,
    `chargeInBase` and `totalCharges` (`upcoming.ts`). The spec lists `upcoming()` under M4
    as well; it was needed here for the 30-day list, so M4 can use it as it is.
  - `chargeDatesBetween(schedule, from, to)` in `rollForward.ts`: every charge date in a
    period, with the same month-end rules as `rollForward`.
  - `buildDashboard`, `spendByCategory`, `projectMonths` and `formatShare` (`dashboard.ts`).
  - `roundScale` (`chartScale.ts`): round numbers for a chart's value axis.
  - `formatShortDate`, `formatMonth` (`dates.ts`) and `formatMoneyCompact` (`money.ts`).
- **Charts** with Recharts, loaded on demand: `CategoryDonut` and `ProjectionChart`, each
  wrapped in a `ChartBoundary` so that a chart that fails to load cannot take the screen
  down with it.

### Definition of done

- Lint, typecheck, tests and build are green: 37 test files, 1207 tests.
- No console errors: every e2e test fails on a console error, a failed request or a request
  to another origin. `npm run e2e` is green: 25 tests, each at 1280px and at 375px.
- Works at 375px and 1280px: the e2e tests run at both sizes and check for sideways
  scrolling and for anything cut off inside a card. The dashboard is also checked at 320,
  480, 640, 768, 900, 1024 and 1536px, because 768px turned out to be the tightest (see
  "Sizing" below), and by eye at all of these, with ordinary and with very large amounts.
- Keyboard accessible: an e2e test tabs through the whole dashboard, checks the focus ring
  on every stop and that none is inside a chart, and works both fold-out controls with
  Enter. A one-off axe-core scan of the dashboard in five states (empty, demo data, demo
  data with everything unfolded, a missing exchange rate, nothing active), in both themes
  and at three widths, found no violations.
- Dark mode correct: the chart colours have a light and a dark set. An e2e test checks that
  bars, slices, axis labels and the legend change with the theme. Every chart colour
  measures at least 3:1 against the card behind it, in both themes.

### Key decisions

**Figures**

- **"The next 30 days" includes today and the day exactly 30 days away.** A charge due
  today has not been forgotten yet, and "in 30 days" is within 30 days.
  `upcoming(subscriptions, 0, today)` is what is charged today.
- **Charges are counted from each subscription's stored `nextChargeDate`**, which the app
  keeps current, and never from before it. Each one is priced at what the subscription
  costs now. Trials and end dates are not modelled: a charge is assumed on every cycle.
- **The totals and the category shares come from `normalize`** (every plan averaged per
  month). **The 30-day list and the 12-month chart count real charges** on the days they
  fall. So the two do not add up to each other, and are not meant to: a yearly plan is
  1/12 of its price in the monthly total and one tall bar in the month it is charged.
- **The 12-month chart covers twelve calendar months, starting with the current one, and
  the current month only counts charges from today on.** The alternative, a full current
  month, would need charges from before `nextChargeDate`, which the app does not know to
  have happened. The screen says "June 2025 counts from today" so the short first bar is
  not a surprise.
- **Another currency is converted charge by charge and rounded once per charge**
  (`chargeInBase`), so the rows of the 30-day list add up to its total, as the rows of
  `normalize` add up to theirs.
- **A currency without an exchange rate is never guessed.** Those subscriptions count as
  active, are listed among the coming charges in their own currency marked "not in the
  total", and are left out of every sum. The notice at the top says how many there are.
  Rates cannot be entered until M6, and the notice says so.
- **Shares are rounded one by one**, so they can add up to 99% or 101%. The alternative
  (forcing 100%) can show two equal amounts with different shares. A share that would
  round to 0% reads "<1%".
- A category that costs nothing (only free, paused, cancelled or unconverted plans) is not
  listed. Categories that cost the same keep the order of `CATEGORIES`.

**Charts**

- **The charts are pictures; the figures are text.** Each chart is hidden from assistive
  technology (`aria-hidden`), has nothing the keyboard can stop on (Recharts'
  `accessibilityLayer` is off) and sits next to the same figures as text: the category
  list for the donut, the fold-out table for the bars. Hovering or tapping a slice or a bar
  shows what it stands for, as an extra.
- **Recharts is loaded on demand** (`React.lazy` in `CategoryBreakdown` and
  `SpendingProjection`), so it is only downloaded when there is something to chart. The
  charts and Recharts are 445 kB (129 kB gzipped) in three files of their own; the main
  bundle grew by 14 kB to 455 kB. The service worker caches those files with the rest, so
  the charts work offline.
- **Chart colours are CSS variables** (`--category-*`, `--chart-bar`, `--chart-surface` in
  `src/index.css`), with a light and a dark value each. SVG takes a colour, not a class
  name, and this way the charts and the legend read the same variable.
  `src/components/chartColors.ts` maps categories to them. Colour is never the only cue:
  the legend is in the same order as the slices, clockwise from the top.
- **The bar chart's scale is ours** (`roundScale`): Recharts' own choices were either odd
  numbers ($85, $170, $255) or left a third of the chart empty. The charts count in cents
  and label the scale with `formatMoneyCompact`.
- Animation is off: nothing moves for people who prefer reduced motion, and tests need not
  wait for it.
- In jsdom there is no layout and no `ResizeObserver`, so `ResponsiveContainer` is given an
  `initialDimension`. That is the size the charts have in component tests.

**Sizing**

- **The headline figures and the donut are laid out by the room they have, not by the
  screen** (Tailwind's container queries: `@container`, `@2xl:`, `@md:`). Next to the
  sidebar, a 768px screen leaves the dashboard 448px, less than a phone in landscape. With
  screen breakpoints the three figures were squeezed side by side there and the yearly
  total was cut off. Prefer container queries for anything inside the app shell.

**Tests**

- `src/test/dashboardFixture.ts` is the fixture described under the acceptance criterion.
  Its "today" is 15 June 2025: use `freezeToday(2025, 6, 15)` with it.
- To put settings in the database for a component test:
  `db.settings.put(settingsSchema.parse({...}), SETTINGS_KEY)`.
- The charts are tested through the SVG that Recharts draws (`.recharts-pie-sector path`,
  `.recharts-bar-rectangle path`). A month without charges has no bar at all.
- `e2e/support.ts` now holds what the specs share: the `test` that fails on console errors,
  `dateInDays`, `pageHeading`, `isMobile` and `sidewaysOverflow`.
- The e2e tests run on the real date, so nothing in them may depend on it. On the last days
  of a month the demo data has no charge left in the current month, and its bar is missing:
  the test counts 11 or 12 bars accordingly.
- The tests were checked by breaking the code on purpose in about 130 places. Four breaks
  went unnoticed at first and led to new tests. Six others change nothing a user could see
  (charting shares instead of amounts draws the same donut, for example).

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
  and every cycle. After loading, the app opens the list (whether it should open the
  dashboard instead is under "Known issues").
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
- `addCycles(schedule, n)` gives the nth charge after `nextChargeDate`. To list every charge
  in a period, use `chargeDatesBetween` (added in M3), which `upcoming()` is built on.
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
- **Reminders only happen while Renewly is open.** There is no server to push anything, so
  a notification is sent when the app is opened (or left open overnight), not at the moment
  a charge comes within reach. The calendar file is the way to be reminded without opening
  the app: the calendar app does the reminding.
- **Notifications cannot be turned off inside Renewly**, only in the browser's settings for
  the site, and the number of days ahead cannot be changed until M6. If M6 adds a switch
  for notifications, it needs a new setting: the data model has none.
- **The calendar does not show the past.** Charges before today are not on it, and neither
  are earlier months (see the M4 decisions).
- **The arrow keys do not move between the days of the calendar.** Days with charges are
  reached with Tab, one after the other. A grid with arrow-key navigation would be the next
  step for the accessibility pass in M8.
- **Calendar apps differ in what they make of the file.** Some ignore the reminder in an
  imported event and apply their own default, and how well the rules for the 29th and 30th
  (`BYSETPOS`) are supported varies. Importing the same file twice gives duplicates in apps
  that do not look at the event's id. After a change in Renewly (a new price, another
  date), the calendar app knows nothing of it until the file is exported and imported again.
- If the browser fails to show a notification after the reminder was recorded, that
  reminder is not tried again. The banner still shows the charge.
- Notifications use the SVG icon, which not every system draws. Proper icons are M8.
- **A subscription in another currency is left out of every sum** on the dashboard and the
  calendar, because exchange rates cannot be entered until M6 (the form already offers
  every currency). Both say what is left out. When M6 adds the rates table, reword the
  notice in `DashboardPage.tsx`, which now says that Settings "is still being built".
- **The 12-month chart and the calendar assume that everything renews, at today's price,
  on every cycle.** Subscriptions have no end date, and a free trial is treated like any
  other plan.
- The shares in the category list are rounded one by one and can add up to 99% or 101%.
- The boxes that follow the pointer over a chart need a mouse or a tap. Keyboard and
  screen-reader users get the same figures from the list and the table instead.
- Loading the demo data still opens the list of subscriptions, as in M2. The dashboard may
  be the better place to land; decide with the first-run onboarding in M8.
- **A deploy can discard what someone is typing.** The service worker uses `autoUpdate`,
  which reloads an open tab when a new version activates. Now that there are forms, a
  reload just after a deploy loses an unsaved subscription. Revisit in M8 (ask before
  reloading), or sooner if it bites.
- **A corrected typo counts as a price change.** Fixing a mistyped amount adds a price
  history entry like any other change. M7's "price increases" should allow for that, for
  example by ignoring changes made on the day the subscription was created.
- Price history entries cannot be edited or removed, and the demo data can only be removed
  one subscription at a time until M6 adds "wipe all data".
- There is no error boundary around the screens yet: an unexpected error while drawing one
  would leave a blank page. Failed reads and writes are handled and reported, and the
  charts have a boundary of their own; this is about bugs. M8 ("error states") should add
  one around the routes.
- The list filters, the calendar's month and a dismissed reminder all reset on reload, by
  design (see the M2 and M4 decisions).
- A free trial is stored but not shown in the list. M7 covers trials that are ending.
- The main JavaScript bundle is 478 kB (148 kB gzipped). The charts are separate files,
  loaded on demand (see the M3 decisions).
- e2e tests are not run in CI yet (planned for M8). Locally: `npx playwright install chromium`
  once, then `npm run e2e`. They need the full browser, not only the headless shell (see
  the M4 decisions), so in CI install with `npx playwright install --with-deps chromium`.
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

## Suggested next steps (M5 CSV import)

1. **`detectRecurring(rows)`** in `src/lib`, with the fixtures the acceptance criterion
   names: monthly, yearly, weekly and noise. The spec gives the rules: group by normalised
   merchant, at least three charges at regular intervals (within three days) and similar
   amounts (within 10%), infer the cycle, give a confidence from 0 to 1. Write the fixtures
   and the expected answers by hand first, as for the dashboard.
2. **Reading the CSV.** The stack has no CSV library, so this is a small parser of our own
   in `src/lib`: quoted fields, commas and line breaks inside quotes, doubled quotes, a
   semicolon or tab as the separator, CR LF, and a byte-order mark at the start. Read the
   file with `file.text()`: nothing is uploaded anywhere.
3. **Dates and amounts.** "Common formats" means at least `2025-06-19`, `06/19/2025`,
   `19/06/2025`, `19.06.2025` and `Jun 19, 2025`, and amounts as `17.99`, `17,99`,
   `1,234.56`, `1.234,56`, `-17.99`, `(17.99)` and with a currency sign. Day-first against
   month-first has to be decided per file, from a row where only one reading is possible.
   `parseAmount` in `money.ts` is for the form and deliberately refuses thousands
   separators: the import needs its own, more forgiving reader.
4. **Mapping the columns**, with a first guess from the header names and from what the
   cells look like, and a way to correct it.
5. **The review screen**: a row per series found, with a checkbox and editable name,
   category and cycle. Import the selected ones through `addSubscription`, so that
   everything goes through the same validation as the form. The next charge is the last
   one found plus one cycle, which `addSubscription` then rolls forward to today or later.
6. **`public/sample-statement.csv`**: add it to `includeAssets` in `vite.config.ts` so
   that the service worker keeps it for offline use, and link to it from the import
   screen. M8's e2e test imports this file.
