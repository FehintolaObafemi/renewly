import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, SETTINGS_KEY } from '../db/db';
import * as repository from '../db/subscriptionRepository';
import * as calendarLib from '../lib/calendar';
import { formatMonth } from '../lib/dates';
import * as download from '../lib/download';
import * as icsLib from '../lib/ics';
import { formatMoney } from '../lib/money';
import { settingsSchema, type Settings, type Subscription } from '../lib/schemas';
import { freezeToday, pageHeading, renderApp } from '../test/app';
import {
  DASHBOARD_EXPECTED,
  DASHBOARD_SETTINGS,
  dashboardSubscriptions,
} from '../test/dashboardFixture';
import { resetDatabase } from '../test/database';
import { makeSubscription } from '../test/factories';
import { blocks, parseIcs, property, text } from '../test/ics';

beforeEach(async () => {
  await resetDatabase();
  // The day the dashboard fixture is written for: Sunday 15 June 2025.
  freezeToday(2025, 6, 15);
});

afterEach(() => {
  vi.useRealTimers();
});

/** Opens the calendar on these subscriptions and waits until the month is drawn. */
async function renderCalendarWith(subscriptions: Subscription[], settings?: Settings) {
  await db.subscriptions.bulkAdd(subscriptions);
  if (settings) await db.settings.put(settings, SETTINGS_KEY);
  const view = renderApp('/calendar');
  await screen.findByRole('table');
  return view;
}

const renderFixture = () => renderCalendarWith(dashboardSubscriptions(), DASHBOARD_SETTINGS);

const grid = () => screen.getByRole('table');
const monthHeading = () => screen.getByRole('heading', { level: 2, name: /^[A-Z][a-z]+ \d{4}$/ });
const dayButtons = () => within(grid()).queryAllByRole('button');
const dayButton = (name: string | RegExp) => within(grid()).getByRole('button', { name });
/** What a screen reader says for each day that has charges, in order. */
const dayDescriptions = () => dayButtons().map((button) => button.firstElementChild?.textContent);
const pressedDays = () =>
  dayButtons()
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.textContent);

/** The grid as rows of what each cell says: a day number, or the description of its charges. */
const gridRows = () =>
  within(grid())
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    );

/** The line under the month's name: how many charges and how much. */
const monthSummary = () => monthHeading().parentElement?.nextElementSibling?.textContent ?? '';

/** The panel that lists the charges of the day that is picked. */
function details(): HTMLElement {
  const [button] = dayButtons();
  const id = button?.getAttribute('aria-controls');
  const panel = id ? document.getElementById(id) : null;
  if (!panel) throw new Error('The day buttons do not point to a details panel');
  return panel;
}

const detailsHeading = () => within(details()).getByRole('heading', { level: 2 }).textContent;

/** Each charge of the picked day as [name, the line under it, everything in the amount column]. */
const detailRows = () =>
  within(details())
    .getAllByRole('listitem')
    .map((row) => [
      within(row).getByRole('link').textContent,
      within(row).getByRole('link').nextElementSibling?.textContent,
      row.lastElementChild?.textContent,
    ]);

const nextMonth = () => screen.getByRole('button', { name: 'Next month' });
const previousMonth = () => screen.getByRole('button', { name: 'Previous month' });
const todayButton = () => screen.getByRole('button', { name: 'Today' });
const navLink = (name: string) => {
  const [link] = screen.getAllByRole('link', { name });
  if (!link) throw new Error(`There is no "${name}" link`);
  return link;
};

describe('the month grid', () => {
  it('opens on the current month', async () => {
    await renderFixture();

    expect(monthHeading()).toHaveTextContent('June 2025');
    expect(grid()).toHaveAccessibleName('Charges in June 2025');
  });

  it('has a column for every day of the week, named in full for screen readers', async () => {
    await renderFixture();
    const headers = within(grid()).getAllByRole('columnheader');

    expect(headers.map((header) => header.textContent)).toEqual([
      'SunSunday',
      'MonMonday',
      'TueTuesday',
      'WedWednesday',
      'ThuThursday',
      'FriFriday',
      'SatSaturday',
    ]);
    for (const header of headers) {
      expect(header.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('lays the days out in weeks, with every charge still to come on its day', async () => {
    await renderFixture();

    // 1 June 2025 was a Sunday. The Guardian is billed in pounds, which has no rate, so
    // the 30th gives no total rather than one that leaves something out.
    expect(gridRows()).toEqual([
      ['1', '2', '3', '4', '5', '6', '7'],
      ['8', '9', '10', '11', '12', '13', '14'],
      [
        'Today, Sunday, June 15: 1 charge, $4.50. Sunday paper15Sunday paper',
        '16',
        'Tuesday, June 17: 1 charge, $11.00. Spotify17Spotify',
        '18',
        'Thursday, June 19: 1 charge, $17.99. Netflix19Netflix',
        '20',
        'Saturday, June 21: 1 charge, $25.00. The Times21The Times',
      ],
      [
        'Sunday, June 22: 1 charge, $4.50. Sunday paper22Sunday paper',
        '23',
        'Tuesday, June 24: 1 charge, $13.99. Disney+24Disney+',
        '25',
        '26',
        '27',
        '28',
      ],
      [
        'Sunday, June 29: 1 charge, $4.50. Sunday paper29Sunday paper',
        'Monday, June 30: 2 charges. iCloud+ and The Guardian30iCloud+The Guardian',
        '',
        '',
        '',
        '',
        '',
      ],
    ]);
  });

  it('makes a button of every day that has charges, and of no other day', async () => {
    await renderFixture();

    expect(dayButtons()).toHaveLength(8);
    expect(dayButtons().map((button) => button.getAttribute('type'))).toEqual(
      Array(8).fill('button'),
    );
  });

  it('names a day button by its date and charges, and hides the drawing from screen readers', async () => {
    await renderFixture();
    const day = dayButton('Thursday, June 19: 1 charge, $17.99. Netflix');

    // The drawn part repeats the day number and the name for people who can see it.
    const drawing = within(day).getByText('Netflix').closest('[aria-hidden="true"]');
    expect(drawing).not.toBeNull();
    expect(drawing).toHaveTextContent('19Netflix');
    expect(day).not.toHaveAttribute('aria-label');
  });

  it('marks today', async () => {
    await renderFixture();
    const current = within(grid())
      .getAllByRole('cell')
      .filter((cell) => cell.getAttribute('aria-current') === 'date');

    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(/^Today, Sunday, June 15/);
  });

  it('says "today" on a day without charges too', async () => {
    await renderCalendarWith([makeSubscription({ name: 'Netflix', nextChargeDate: '2025-06-19' })]);
    const current = within(grid())
      .getAllByRole('cell')
      .find((cell) => cell.getAttribute('aria-current') === 'date');

    expect(current).toHaveTextContent('Today, 15');
    expect(current && within(current).queryByRole('button')).toBeNull();
  });

  it('shows nothing on the days that have passed', async () => {
    // Charged on the 5th and stored as it was before June's charge: not rolled forward yet.
    await renderCalendarWith([
      makeSubscription({ name: 'Xbox Game Pass', nextChargeDate: '2025-06-05' }),
      makeSubscription({ name: 'Netflix', nextChargeDate: '2025-06-19' }),
    ]);

    expect(dayButtons()).toHaveLength(1);
    expect(dayButton('Thursday, June 19: 1 charge, $10.00. Netflix')).toBeInTheDocument();
    expect(
      screen.getByText('The calendar shows the charges still to come, so it starts today.'),
    ).toBeInTheDocument();
  });

  it('leaves out paused and cancelled subscriptions', async () => {
    await renderFixture();

    // City Gym (paused) would be due on 20 June and Dropbox (cancelled) on 1 July.
    expect(grid()).not.toHaveTextContent('City Gym');
    await userEvent.setup().click(nextMonth());
    expect(grid()).not.toHaveTextContent('Dropbox');
  });

  it('says how much is still to come this month', async () => {
    await renderFixture();

    // Nine charges, and the same total as the dashboard's bar for June.
    expect(monthSummary()).toBe(
      `9 charges still to come · ${formatMoney(
        DASHBOARD_EXPECTED.months[0]?.totalCents ?? 0,
        'USD',
      )}, not counting charges in GBP`,
    );
    expect(monthSummary()).toContain('$84.47');
  });

  it('draws at most three charges by name in a day, and says how many more there are', async () => {
    await renderCalendarWith(
      ['Apple', 'Banana', 'Cherry', 'Damson'].map((name) =>
        makeSubscription({ name, nextChargeDate: '2025-06-20' }),
      ),
    );
    const day = dayButton('Friday, June 20: 4 charges, $40.00. Apple, Banana, Cherry, and Damson');

    expect(within(day).getByText('+2 more')).toBeInTheDocument();
    expect(within(day).queryByText('Cherry')).not.toBeInTheDocument();
    // Narrow screens get a dot per charge instead: three dots and "+1".
    expect(within(day).getByText('+1')).toBeInTheDocument();
  });

  it('draws all three when a day has exactly three', async () => {
    await renderCalendarWith(
      ['Apple', 'Banana', 'Cherry'].map((name) =>
        makeSubscription({ name, nextChargeDate: '2025-06-20' }),
      ),
    );
    const day = dayButton(/^Friday, June 20: 3 charges/);

    expect(within(day).getByText('Cherry')).toBeInTheDocument();
    expect(within(day).queryByText(/more/)).not.toBeInTheDocument();
    expect(within(day).queryByText(/^\+/)).not.toBeInTheDocument();
  });

  it('starts the week on Monday where weeks do', async () => {
    vi.spyOn(calendarLib, 'firstDayOfWeek').mockReturnValue(1);
    await renderFixture();

    expect(
      within(grid())
        .getAllByRole('columnheader')
        .map((header) => header.lastElementChild?.textContent),
    ).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    // 1 June 2025, a Sunday, is then the last day of the first row.
    expect(gridRows()[0]).toEqual(['', '', '', '', '', '', '1']);
    expect(gridRows()).toHaveLength(6);
  });
});

describe('picking a day', () => {
  it('starts with the next day that has a charge, which here is today', async () => {
    await renderFixture();

    expect(detailsHeading()).toBe('Sunday, June 15');
    expect(details()).toHaveTextContent('today · 1 charge · $4.50');
    expect(detailRows()).toEqual([['Sunday paper', 'News', '$4.50']]);
    expect(pressedDays()).toHaveLength(1);
    expect(pressedDays()[0]).toMatch(/^Today, Sunday, June 15/);
  });

  it('starts with a later day when nothing is due today', async () => {
    await renderCalendarWith([makeSubscription({ name: 'Netflix', nextChargeDate: '2025-06-19' })]);

    expect(detailsHeading()).toBe('Thursday, June 19');
    expect(details()).toHaveTextContent('in 4 days · 1 charge · $10.00');
  });

  it('lists the charges of the day that is clicked', async () => {
    const user = userEvent.setup();
    await renderFixture();

    await user.click(dayButton(/^Thursday, June 19/));

    expect(detailsHeading()).toBe('Thursday, June 19');
    expect(details()).toHaveTextContent('in 4 days · 1 charge · $17.99');
    expect(detailRows()).toEqual([['Netflix', 'Streaming', '$17.99']]);
    expect(within(details()).getByRole('list')).toHaveAccessibleName(
      'Charges on Thursday, June 19',
    );
  });

  it('shows which day is picked', async () => {
    const user = userEvent.setup();
    await renderFixture();

    await user.click(dayButton(/^Tuesday, June 24/));

    expect(pressedDays()).toHaveLength(1);
    expect(pressedDays()[0]).toMatch(/^Tuesday, June 24/);
    expect(dayButton(/^Today, Sunday, June 15/)).toHaveAttribute('aria-pressed', 'false');
  });

  it('lists every charge of a day with several, A to Z, and adds them up', async () => {
    const user = userEvent.setup();
    await renderCalendarWith([
      makeSubscription({
        name: 'Netflix',
        category: 'Streaming',
        amountCents: 1799,
        nextChargeDate: '2025-06-20',
      }),
      makeSubscription({
        name: 'Audible',
        category: 'Other',
        amountCents: 1495,
        nextChargeDate: '2025-06-20',
      }),
    ]);

    await user.click(dayButton('Friday, June 20: 2 charges, $32.94. Audible and Netflix'));

    expect(details()).toHaveTextContent('in 5 days · 2 charges · $32.94');
    expect(detailRows()).toEqual([
      ['Audible', 'Other', '$14.95'],
      ['Netflix', 'Streaming', '$17.99'],
    ]);
  });

  it('shows a charge in another currency as it is billed, with what that comes to', async () => {
    const user = userEvent.setup();
    await renderFixture();

    await user.click(dayButton(/^Tuesday, June 17/));

    expect(detailRows()).toEqual([['Spotify', 'Music', '€10.00about $11.00']]);
    expect(details()).toHaveTextContent('in 2 days · 1 charge · $11.00');
  });

  it('marks a charge without an exchange rate and says the total leaves it out', async () => {
    const user = userEvent.setup();
    await renderFixture();

    await user.click(dayButton(/^Monday, June 30/));

    expect(detailRows()).toEqual([
      ['iCloud+', 'Cloud', '$2.99'],
      ['The Guardian', 'News', '£5.00not in the total'],
    ]);
    expect(details()).toHaveTextContent('in 15 days · 2 charges · $2.99');
    expect(within(details()).getByText(/The total leaves out charges in GBP/)).toBeInTheDocument();
  });

  it('can be done with the keyboard', async () => {
    const user = userEvent.setup();
    await renderFixture();

    dayButton(/^Saturday, June 21/).focus();
    await user.keyboard('{Enter}');
    expect(detailsHeading()).toBe('Saturday, June 21');

    await user.tab();
    expect(dayButton(/^Sunday, June 22/)).toHaveFocus();
    await user.keyboard(' ');
    expect(detailsHeading()).toBe('Sunday, June 22');
    // Days without charges are not stops: the next one after the 22nd is the 24th.
    await user.tab();
    expect(dayButton(/^Tuesday, June 24/)).toHaveFocus();
  });

  it('tells screen readers which day is now listed', async () => {
    await renderFixture();
    const announced = within(details()).getByRole('heading', { level: 2 }).parentElement;

    expect(announced).toHaveAttribute('aria-live', 'polite');
    expect(announced).toHaveAttribute('aria-atomic', 'true');
    expect(announced).toHaveTextContent('Sunday, June 15today · 1 charge · $4.50');
  });

  it('opens a subscription from the day’s list', async () => {
    const user = userEvent.setup();
    await renderFixture();
    await user.click(dayButton(/^Thursday, June 19/));

    await user.click(within(details()).getByRole('link', { name: 'Netflix' }));

    expect(await screen.findByRole('form', { name: 'Edit subscription' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Netflix');
  });

  it('moves on to the next day with a charge when the picked one loses its last charge', async () => {
    const user = userEvent.setup();
    const netflix = makeSubscription({ name: 'Netflix', nextChargeDate: '2025-06-19' });
    const disney = makeSubscription({ name: 'Disney+', nextChargeDate: '2025-06-24' });
    await renderCalendarWith([netflix, disney]);
    expect(detailsHeading()).toBe('Thursday, June 19');
    await user.click(dayButton(/^Thursday, June 19/));

    await repository.setSubscriptionStatus(netflix.id, 'paused');

    await waitFor(() => expect(detailsHeading()).toBe('Tuesday, June 24'));
    expect(dayButtons()).toHaveLength(1);
  });
});

describe('moving through the months', () => {
  it('goes to the next month and shows its charges', async () => {
    const user = userEvent.setup();
    await renderFixture();

    await user.click(nextMonth());

    expect(monthHeading()).toHaveTextContent('July 2025');
    expect(grid()).toHaveAccessibleName('Charges in July 2025');
    expect(dayDescriptions()).toEqual([
      'Saturday, July 5: 1 charge, $19.99. Xbox Game Pass',
      'Sunday, July 6: 1 charge, $4.50. Sunday paper',
      'Sunday, July 13: 1 charge, $4.50. Sunday paper',
      'Tuesday, July 15: 1 charge, $45.00. Phone plan',
      'Thursday, July 17: 1 charge, $11.00. Spotify',
      'Saturday, July 19: 2 charges, $42.99. Netflix and The Times',
      'Sunday, July 20: 1 charge, $4.50. Sunday paper',
      'Thursday, July 24: 1 charge, $13.99. Disney+',
      'Sunday, July 27: 1 charge, $4.50. Sunday paper',
      'Wednesday, July 30: 1 charge. The Guardian',
      'Thursday, July 31: 1 charge, $2.99. iCloud+',
    ]);
  });

  it('shows a later month in full, without "still to come"', async () => {
    const user = userEvent.setup();
    await renderFixture();

    await user.click(nextMonth());

    expect(monthSummary()).toBe('12 charges · $153.96, not counting charges in GBP');
    expect(screen.queryByText(/so it starts today/)).not.toBeInTheDocument();
    expect(
      within(grid())
        .getAllByRole('cell')
        .filter((cell) => cell.hasAttribute('aria-current')),
    ).toEqual([]);
  });

  it('adds up every one of the next twelve months as the dashboard’s chart does', async () => {
    const user = userEvent.setup();
    await renderFixture();

    for (const { month, totalCents } of DASHBOARD_EXPECTED.months) {
      expect(monthHeading()).toHaveTextContent(formatMonth(month));
      expect(monthSummary()).toContain(` · ${formatMoney(totalCents, 'USD')},`);
      await user.click(nextMonth());
    }
    expect(monthHeading()).toHaveTextContent('June 2026');
  });

  it('picks the first day with a charge in the month it arrives in', async () => {
    const user = userEvent.setup();
    await renderFixture();
    await user.click(dayButton(/^Tuesday, June 24/));

    await user.click(nextMonth());

    expect(detailsHeading()).toBe('Saturday, July 5');
    expect(details()).toHaveTextContent('in 20 days · 1 charge · $19.99');
    expect(pressedDays()).toHaveLength(1);
  });

  it('starts over with the next charge when it comes back to a month', async () => {
    const user = userEvent.setup();
    await renderFixture();
    await user.click(dayButton(/^Tuesday, June 24/));

    await user.click(nextMonth());
    await user.click(previousMonth());

    expect(detailsHeading()).toBe('Sunday, June 15');
  });

  it('cannot go back before the current month', async () => {
    const user = userEvent.setup();
    await renderFixture();
    expect(previousMonth()).toHaveAttribute('aria-disabled', 'true');
    expect(todayButton()).toHaveAttribute('aria-disabled', 'true');

    await user.click(nextMonth());
    expect(previousMonth()).toHaveAttribute('aria-disabled', 'false');
    expect(todayButton()).toHaveAttribute('aria-disabled', 'false');

    await user.click(previousMonth());
    expect(monthHeading()).toHaveTextContent('June 2025');
    expect(previousMonth()).toHaveAttribute('aria-disabled', 'true');
  });

  it('does nothing when a button that is unavailable is pressed all the same', async () => {
    const user = userEvent.setup();
    await renderFixture();
    await user.click(dayButton(/^Tuesday, June 24/));

    await user.click(previousMonth());
    expect(monthHeading()).toHaveTextContent('June 2025');
    expect(detailsHeading()).toBe('Tuesday, June 24');

    await user.click(todayButton());
    expect(monthHeading()).toHaveTextContent('June 2025');
    expect(detailsHeading()).toBe('Tuesday, June 24');
  });

  it('keeps the keyboard on a button that has just made itself unavailable', async () => {
    const user = userEvent.setup();
    await renderFixture();
    await user.click(nextMonth());

    todayButton().focus();
    await user.keyboard('{Enter}');
    expect(monthHeading()).toHaveTextContent('June 2025');
    expect(todayButton()).toHaveFocus();

    await user.click(nextMonth());
    previousMonth().focus();
    await user.keyboard('{Enter}');
    expect(monthHeading()).toHaveTextContent('June 2025');
    expect(previousMonth()).toHaveFocus();
    // They are not switched off for the keyboard, only marked as unavailable.
    expect(previousMonth()).not.toBeDisabled();
  });

  it('comes straight back to the current month with "Today"', async () => {
    const user = userEvent.setup();
    await renderFixture();
    for (let presses = 0; presses < 7; presses += 1) await user.click(nextMonth());
    expect(monthHeading()).toHaveTextContent('January 2026');

    await user.click(todayButton());

    expect(monthHeading()).toHaveTextContent('June 2025');
    expect(detailsHeading()).toBe('Sunday, June 15');
  });

  it('announces the month it has moved to', async () => {
    await renderFixture();
    expect(monthHeading()).toHaveAttribute('aria-live', 'polite');
  });

  it('can be turned ten years ahead and no further', async () => {
    await renderFixture();

    for (let presses = 0; presses < 119; presses += 1) fireEvent.click(nextMonth());
    expect(monthHeading()).toHaveTextContent('May 2035');
    expect(nextMonth()).toHaveAttribute('aria-disabled', 'false');

    fireEvent.click(nextMonth());
    expect(monthHeading()).toHaveTextContent('June 2035');
    expect(nextMonth()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(nextMonth());
    expect(monthHeading()).toHaveTextContent('June 2035');
    // Still worked out correctly that far ahead: the phone plan is due every third month.
    fireEvent.click(previousMonth());
    fireEvent.click(previousMonth());
    expect(monthHeading()).toHaveTextContent('April 2035');
    expect(
      dayButton(/^Sunday, April 15: 2 charges, \$49\.50\. Phone plan and Sunday paper/),
    ).toBeInTheDocument();
  });

  it('is still on the same month and day after a visit to another screen', async () => {
    const user = userEvent.setup();
    await renderFixture();
    await user.click(nextMonth());
    await user.click(dayButton(/^Tuesday, July 15/));

    await user.click(navLink('Dashboard'));
    expect(pageHeading()).toBe('Dashboard');
    await user.click(navLink('Calendar'));

    expect(monthHeading()).toHaveTextContent('July 2025');
    expect(detailsHeading()).toBe('Tuesday, July 15');
  });

  it('opens on the current month again when the app is opened again', async () => {
    const user = userEvent.setup();
    const first = await renderFixture();
    await user.click(nextMonth());
    first.unmount();

    renderApp('/calendar');

    expect(await screen.findByRole('table')).toHaveAccessibleName('Charges in June 2025');
  });

  it('moves on by itself when the month on show has passed', async () => {
    const user = userEvent.setup();
    await renderFixture();
    await user.click(nextMonth());
    expect(monthHeading()).toHaveTextContent('July 2025');

    // The app is left open until August.
    vi.setSystemTime(new Date(2025, 7, 2, 12, 0, 0));
    fireEvent(window, new Event('focus'));

    await waitFor(() => expect(monthHeading()).toHaveTextContent('August 2025'));
    expect(previousMonth()).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('a month without charges', () => {
  const office = makeSubscription({
    name: 'Microsoft 365',
    amountCents: 12999,
    cycle: 'yearly',
    nextChargeDate: '2025-08-18',
  });

  it('says so, in the grid’s summary and where the day’s charges would be', async () => {
    await renderCalendarWith([office]);

    expect(monthSummary()).toBe('No more charges this month');
    expect(dayButtons()).toEqual([]);
    expect(screen.getByRole('heading', { level: 2, name: 'Nothing due' })).toBeInTheDocument();
    expect(screen.getByText('No more charges are due in June 2025.')).toBeInTheDocument();
  });

  it('words it differently for a later month, which is shown in full', async () => {
    const user = userEvent.setup();
    await renderCalendarWith([office]);

    await user.click(nextMonth());

    expect(monthSummary()).toBe('No charges this month');
    expect(screen.getByText('No charges are due in July 2025.')).toBeInTheDocument();
  });

  it('finds the charge in the month it falls in', async () => {
    const user = userEvent.setup();
    await renderCalendarWith([office]);

    await user.click(nextMonth());
    await user.click(nextMonth());

    expect(monthSummary()).toBe('1 charge · $129.99');
    expect(detailsHeading()).toBe('Monday, August 18');
    expect(detailRows()).toEqual([['Microsoft 365', 'Other', '$129.99']]);
  });
});

describe('exporting to a calendar app', () => {
  /** Stands in for the browser's download, and hands back what would have been saved. */
  function catchDownloads() {
    const spy = vi.spyOn(download, 'downloadTextFile').mockImplementation(() => undefined);
    return () => {
      const [call, ...others] = spy.mock.calls;
      if (!call || others.length > 0) {
        throw new Error(`Expected one download, got ${spy.mock.calls.length}`);
      }
      const [fileName, file, mimeType] = call;
      return { fileName, mimeType, calendar: parseIcs(file) };
    };
  }

  const exportPanel = () => screen.getByRole('region', { name: 'Add to your calendar' });
  const whatToExport = () => screen.getByRole('combobox', { name: 'Subscriptions to export' });
  const downloadButton = () => screen.getByRole('button', { name: 'Download calendar file' });

  it('downloads every active subscription as one calendar file', async () => {
    const user = userEvent.setup();
    const saved = catchDownloads();
    await renderFixture();

    await user.click(downloadButton());

    const { fileName, mimeType, calendar } = saved();
    expect(fileName).toBe('renewly-subscriptions.ics');
    expect(mimeType).toBe('text/calendar;charset=utf-8');
    expect(text(calendar, 'X-WR-CALNAME')).toBe('Renewly');
    const events = blocks(calendar, 'VEVENT');
    expect(events).toHaveLength(DASHBOARD_EXPECTED.activeCount);
    expect(events.map((event) => text(event, 'SUMMARY'))).toContain('Netflix: $17.99');
    for (const event of events) {
      expect(property(event, 'RRULE').value).toMatch(/^FREQ=/);
      expect(blocks(event, 'VALARM')).toHaveLength(1);
    }
  });

  it('says that the file is on its way', async () => {
    const user = userEvent.setup();
    catchDownloads();
    await renderFixture();

    await user.click(downloadButton());

    expect(within(exportPanel()).getByRole('status')).toHaveTextContent(
      'renewly-subscriptions.ics is on its way to your downloads. Open it to add all 10 subscriptions to your calendar.',
    );
  });

  it('offers every active subscription by name, A to Z', async () => {
    await renderFixture();

    expect(
      within(whatToExport())
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'All active (10)',
      'Disney+',
      'iCloud+',
      'Microsoft 365',
      'Netflix',
      'Phone plan',
      'Spotify',
      'Sunday paper',
      'The Guardian',
      'The Times',
      'Xbox Game Pass',
    ]);
    expect(whatToExport()).toHaveValue('');
  });

  it('downloads a single subscription', async () => {
    const user = userEvent.setup();
    const saved = catchDownloads();
    await renderFixture();
    const [netflix] = dashboardSubscriptions();

    await user.selectOptions(whatToExport(), 'Netflix');
    await user.click(downloadButton());

    const { fileName, calendar } = saved();
    expect(fileName).toBe('renewly-netflix.ics');
    expect(text(calendar, 'X-WR-CALNAME')).toBe('Renewly: Netflix');
    const events = blocks(calendar, 'VEVENT');
    expect(events).toHaveLength(1);
    expect(events[0] && property(events[0], 'UID').value).toBe(`${netflix?.id}@renewly`);
    expect(within(exportPanel()).getByRole('status')).toHaveTextContent(
      'renewly-netflix.ics is on its way to your downloads. Open it to add Netflix to your calendar.',
    );
  });

  it('starts every event on its next charge and stamps it with the time of the export', async () => {
    const user = userEvent.setup();
    const saved = catchDownloads();
    await renderFixture();

    await user.selectOptions(whatToExport(), 'Microsoft 365');
    await user.click(downloadButton());

    const [event] = blocks(saved().calendar, 'VEVENT');
    if (!event) throw new Error('No event');
    expect(property(event, 'DTSTART').value).toBe('20250818');
    expect(property(event, 'RRULE').value).toBe('FREQ=YEARLY');
    // The clock is frozen at noon, local time, on 15 June 2025.
    const stamp = new Date(2025, 5, 15, 12, 0, 0).toISOString().replace(/[-:]|\.\d+/g, '');
    expect(property(event, 'DTSTAMP').value).toBe(stamp);
  });

  it('starts an event on the next real charge when a stored date has fallen behind', async () => {
    const user = userEvent.setup();
    const saved = catchDownloads();
    // The app has not got round to moving the stored date on yet.
    vi.spyOn(repository, 'rollForwardSubscriptions').mockResolvedValue(0);
    await renderCalendarWith([
      makeSubscription({ name: 'Xbox Game Pass', nextChargeDate: '2025-06-05' }),
    ]);

    await user.click(downloadButton());

    const [event] = blocks(saved().calendar, 'VEVENT');
    expect(event && property(event, 'DTSTART').value).toBe('20250705');
  });

  it('sets the reminder in the file from the settings', async () => {
    const user = userEvent.setup();
    const saved = catchDownloads();
    await renderCalendarWith(
      dashboardSubscriptions(),
      settingsSchema.parse({ reminderDaysBefore: 7 }),
    );
    expect(exportPanel()).toHaveTextContent('with a reminder 7 days before, at 9 in the morning');

    await user.click(downloadButton());

    for (const event of blocks(saved().calendar, 'VEVENT')) {
      const [alarm] = blocks(event, 'VALARM');
      expect(alarm && property(alarm, 'TRIGGER').value).toBe('-P6DT15H');
    }
  });

  it.each([
    [0, 'with a reminder on the day itself, at 9 in the morning'],
    [1, 'with a reminder the day before, at 9 in the morning'],
    [3, 'with a reminder 3 days before, at 9 in the morning'],
  ])(
    'says when the reminder comes when it is set to %i days',
    async (reminderDaysBefore, words) => {
      await renderCalendarWith(
        dashboardSubscriptions(),
        settingsSchema.parse({ reminderDaysBefore }),
      );
      expect(exportPanel()).toHaveTextContent(words);
    },
  );

  it('exports what is saved now, not what was there when the screen opened', async () => {
    const user = userEvent.setup();
    const saved = catchDownloads();
    const netflix = makeSubscription({ name: 'Netflix', nextChargeDate: '2025-06-19' });
    const disney = makeSubscription({ name: 'Disney+', nextChargeDate: '2025-06-24' });
    await renderCalendarWith([netflix, disney]);
    await user.selectOptions(whatToExport(), 'Netflix');

    // Paused elsewhere: Netflix is no longer there to pick, so the choice is "all" again.
    await repository.setSubscriptionStatus(netflix.id, 'paused');
    await waitFor(() => expect(whatToExport()).toHaveValue(''));
    expect(within(whatToExport()).getAllByRole('option')).toHaveLength(2);
    await user.click(downloadButton());

    const { fileName, calendar } = saved();
    expect(fileName).toBe('renewly-subscriptions.ics');
    expect(blocks(calendar, 'VEVENT').map((event) => text(event, 'SUMMARY'))).toEqual([
      'Disney+: $10.00',
    ]);
    expect(within(exportPanel()).getByRole('status')).toHaveTextContent(
      'Open it to add your subscription to your calendar.',
    );
  });

  it('takes the message away when something else is chosen', async () => {
    const user = userEvent.setup();
    catchDownloads();
    await renderFixture();
    await user.click(downloadButton());
    expect(within(exportPanel()).getByRole('status')).not.toBeEmptyDOMElement();

    await user.selectOptions(whatToExport(), 'Spotify');

    expect(within(exportPanel()).getByRole('status')).toBeEmptyDOMElement();
  });

  it('works from the keyboard', async () => {
    const user = userEvent.setup();
    const saved = catchDownloads();
    await renderFixture();

    downloadButton().focus();
    await user.keyboard('{Enter}');

    expect(saved().fileName).toBe('renewly-subscriptions.ics');
  });

  it('stays on the page when the form is sent', async () => {
    catchDownloads();
    await renderFixture();
    const form = downloadButton().closest('form');
    if (!form) throw new Error('The download button is not in a form');

    // False means the browser was told not to send the form anywhere, which would reload the app.
    expect(fireEvent.submit(form)).toBe(false);
  });

  it('says so when the file cannot be made', async () => {
    const user = userEvent.setup();
    const downloaded = vi.spyOn(download, 'downloadTextFile').mockImplementation(() => undefined);
    vi.spyOn(icsLib, 'buildIcs').mockImplementation(() => {
      throw new RangeError('broken');
    });
    await renderFixture();

    await user.click(downloadButton());

    expect(within(exportPanel()).getByRole('alert')).toHaveTextContent(
      'Could not make the calendar file. Try again.',
    );
    expect(downloaded).not.toHaveBeenCalled();
  });
});

describe('with nothing to show', () => {
  it('says so when there are no subscriptions, and offers the two ways to start', async () => {
    renderApp('/calendar');

    const empty = await screen.findByRole('region', { name: 'No subscriptions yet' });
    expect(
      within(empty).getByRole('link', { name: 'Add your first subscription' }),
    ).toHaveAttribute('href', '/subscriptions/new');
    expect(within(empty).getByRole('link', { name: 'Try it with demo data' })).toHaveAttribute(
      'href',
      '/welcome',
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Download calendar file' }),
    ).not.toBeInTheDocument();
  });

  it('says so when everything is paused or cancelled', async () => {
    await db.subscriptions.bulkAdd([
      makeSubscription({ status: 'paused', nextChargeDate: '2025-06-20' }),
      makeSubscription({ status: 'cancelled', nextChargeDate: '2025-06-21' }),
    ]);
    renderApp('/calendar');

    const nothing = await screen.findByRole('region', { name: 'Nothing is active' });
    expect(within(nothing).getByRole('link', { name: 'list of subscriptions' })).toHaveAttribute(
      'href',
      '/subscriptions',
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('draws the calendar as soon as a subscription is added, without a reload', async () => {
    renderApp('/calendar');
    await screen.findByRole('region', { name: 'No subscriptions yet' });

    await db.subscriptions.add(makeSubscription({ name: 'Netflix', nextChargeDate: '2025-06-19' }));

    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(detailsHeading()).toBe('Thursday, June 19');
  });
});

describe('while reading, and when reading fails', () => {
  it('says that it is loading until the calendar is there', async () => {
    await db.subscriptions.add(makeSubscription({ nextChargeDate: '2025-06-19' }));
    renderApp('/calendar');

    expect(screen.getByText('Loading your calendar…')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    await screen.findByRole('table');
    expect(screen.queryByText('Loading your calendar…')).not.toBeInTheDocument();
  });

  it('says so when the subscriptions cannot be read', async () => {
    vi.spyOn(repository, 'listSubscriptions').mockRejectedValue(new Error('no database'));
    renderApp('/calendar');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not read your subscriptions from this browser.',
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
