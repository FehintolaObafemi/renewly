import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, SETTINGS_KEY } from '../db/db';
import * as repository from '../db/subscriptionRepository';
import { formatMonth, formatShortDate } from '../lib/dates';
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

beforeEach(async () => {
  await resetDatabase();
  // The day the dashboard fixture is written for (DASHBOARD_TODAY).
  freezeToday(2025, 6, 15);
});

afterEach(() => {
  vi.useRealTimers();
});

/** Opens the dashboard on these subscriptions and waits until their figures are shown. */
async function renderDashboardWith(subscriptions: Subscription[], settings?: Settings) {
  await db.subscriptions.bulkAdd(subscriptions);
  if (settings) await db.settings.put(settings, SETTINGS_KEY);
  const view = renderApp('/');
  await screen.findByText('Monthly total');
  return view;
}

const renderFixture = () => renderDashboardWith(dashboardSubscriptions(), DASHBOARD_SETTINGS);

/** The value shown under one of the headline labels, such as "Monthly total". */
function figure(label: string): string {
  return screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent ?? '';
}

/** The line of explanation under a headline figure. */
function figureHint(label: string): string {
  const value = screen.getByText(label, { selector: 'dt' }).nextElementSibling;
  return value?.nextElementSibling?.textContent ?? '';
}

const section = (name: string) => screen.getByRole('region', { name });

const chargeList = () => screen.getByRole('list', { name: 'Charges in the next 30 days' });
const chargeRows = () => within(chargeList()).getAllByRole('listitem');

/** The row of the "Next 30 days" list for this subscription's charge on this date. */
function chargeRow(name: string, date: string): HTMLElement {
  const row = chargeRows().find(
    (item) =>
      within(item).getByRole('link').textContent === name &&
      item.querySelector('time')?.dateTime === date,
  );
  if (!row) throw new Error(`There is no charge for "${name}" on ${date}`);
  return row;
}

/** Each category in the legend as [name, amount, share], in the order shown. */
function legendRows(): string[][] {
  return within(section('Spending by category'))
    .getAllByRole('listitem')
    .map((item) =>
      [...item.children].filter((cell) => cell.textContent !== '').map((cell) => cell.textContent),
    );
}

/** Opens the table under the bar chart and returns its rows as [month, amount]. */
async function projectionRows(): Promise<string[][]> {
  const projection = section('Next 12 months');
  const summary = within(projection).getByText('Month-by-month figures');
  if (!summary.closest('details')?.open) await userEvent.setup().click(summary);
  const [, ...rows] = within(projection).getAllByRole('row');
  return rows.map((row) => [...row.children].map((cell) => cell.textContent));
}

describe('with no subscriptions', () => {
  it('says so and offers the two ways to start', async () => {
    renderApp('/');

    const empty = await screen.findByRole('region', { name: 'No subscriptions yet' });
    expect(
      within(empty).getByRole('link', { name: 'Add your first subscription' }),
    ).toHaveAttribute('href', '/subscriptions/new');
    expect(within(empty).getByRole('link', { name: 'Try it with demo data' })).toHaveAttribute(
      'href',
      '/welcome',
    );
  });

  it('shows no figures, lists or charts that would all read zero', async () => {
    const { container } = renderApp('/');
    await screen.findByRole('region', { name: 'No subscriptions yet' });

    expect(screen.queryByText('Monthly total')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Next 30 days' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Spending by category' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Next 12 months' })).not.toBeInTheDocument();
    expect(container.querySelector('.recharts-wrapper')).toBeNull();
  });

  it('goes to the add form from the empty state and from the page header', async () => {
    const user = userEvent.setup();
    renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Add your first subscription' }));
    expect(pageHeading()).toBe('Add subscription');

    await user.click(await screen.findByRole('link', { name: 'Cancel' }));
    await user.click(screen.getAllByRole('link', { name: 'Dashboard' })[0]!);
    await user.click(screen.getByRole('link', { name: 'Add subscription' }));
    expect(pageHeading()).toBe('Add subscription');
  });

  it('fills in as soon as a subscription is added, without a reload', async () => {
    renderApp('/');
    await screen.findByRole('region', { name: 'No subscriptions yet' });

    await db.subscriptions.add(
      makeSubscription({ name: 'Netflix', amountCents: 1799, nextChargeDate: '2025-06-19' }),
    );

    expect(await screen.findByText('Monthly total')).toBeInTheDocument();
    expect(figure('Monthly total')).toBe('$17.99');
    expect(screen.queryByRole('region', { name: 'No subscriptions yet' })).not.toBeInTheDocument();
  });
});

describe('the figures, which are the ones the lib tests work out by hand', () => {
  it('shows the monthly total, the yearly total and the number of active subscriptions', async () => {
    await renderFixture();

    expect(figure('Monthly total')).toBe(formatMoney(DASHBOARD_EXPECTED.monthlyCents, 'USD'));
    expect(figure('Yearly total')).toBe(formatMoney(DASHBOARD_EXPECTED.yearlyCents, 'USD'));
    expect(figure('Active subscriptions')).toBe(String(DASHBOARD_EXPECTED.activeCount));

    // The same three figures, written out as a person reads them.
    expect(figure('Monthly total')).toBe('$138.37');
    expect(figure('Yearly total')).toBe('$1,660.51');
    expect(figure('Active subscriptions')).toBe('10');
  });

  it('says how many subscriptions are not active', async () => {
    await renderFixture();
    expect(figureHint('Active subscriptions')).toBe('2 more paused or cancelled');
  });

  it('lists every charge of the next 30 days, soonest first', async () => {
    const user = userEvent.setup();
    await renderFixture();
    await user.click(screen.getByRole('button', { name: 'Show all 13 charges' }));

    const listed = chargeRows().map((row) => [
      row.querySelector('time')?.dateTime,
      within(row).getByRole('link').textContent,
    ]);
    expect(listed).toEqual(DASHBOARD_EXPECTED.upcoming.map(([date, name]) => [date, name]));

    for (const [date, name, amountCents, currency] of DASHBOARD_EXPECTED.upcoming) {
      const row = chargeRow(name, date);
      expect(row).toHaveTextContent(formatMoney(amountCents, currency));
      expect(within(row).getByText(formatShortDate(date))).toBeInTheDocument();
    }
  });

  it('adds the next 30 days up', async () => {
    await renderFixture();
    const upcoming = section('Next 30 days');

    expect(within(upcoming).getByText('Total').nextElementSibling).toHaveTextContent(
      formatMoney(DASHBOARD_EXPECTED.upcomingTotalCents, 'USD'),
    );
    expect(within(upcoming).getByText('Total').nextElementSibling).toHaveTextContent('$158.46');
    expect(within(upcoming).getByText('13 charges')).toBeInTheDocument();
  });

  it('breaks the monthly total down by category, biggest first', async () => {
    await renderFixture();

    expect(legendRows()).toEqual(
      DASHBOARD_EXPECTED.categories.map(({ category, monthlyCents, percent }) => [
        category,
        formatMoney(monthlyCents, 'USD'),
        percent,
      ]),
    );
    expect(legendRows()[0]).toEqual(['News', '$46.58', '34%']);
  });

  it('projects the charges of the next 12 months', async () => {
    await renderFixture();

    const rows = await projectionRows();
    expect(rows).toEqual(
      DASHBOARD_EXPECTED.months.map(({ month, totalCents }, index) => [
        index === 0 ? `${formatMonth(month)} (from today)` : formatMonth(month),
        formatMoney(totalCents, 'USD'),
      ]),
    );
    expect(rows[0]).toEqual(['June 2025 (from today)', '$84.47']);
    expect(rows[2]).toEqual(['August 2025', '$243.45']);
    expect(rows).toHaveLength(12);
  });

  it('shows the demo data’s totals', async () => {
    await repository.loadDemoData();
    renderApp('/');
    await screen.findByText('Monthly total');

    // 239.29 a month and 2,871.55 a year, as demoData.test.ts works out by hand.
    expect(figure('Monthly total')).toBe('$239.29');
    expect(figure('Yearly total')).toBe('$2,871.55');
    expect(figure('Active subscriptions')).toBe('13');
    expect(figureHint('Active subscriptions')).toBe('2 more paused or cancelled');
  });
});

describe('the next 30 days', () => {
  it('says when each charge is due, counted from today', async () => {
    const user = userEvent.setup();
    await renderFixture();
    await user.click(screen.getByRole('button', { name: 'Show all 13 charges' }));

    expect(chargeRow('Sunday paper', '2025-06-15')).toHaveTextContent('Sun, Jun 15 · today');
    expect(chargeRow('Spotify', '2025-06-17')).toHaveTextContent('Tue, Jun 17 · in 2 days');
    expect(chargeRow('Phone plan', '2025-07-15')).toHaveTextContent('Tue, Jul 15 · in 30 days');
  });

  it('lists a weekly subscription once for every week', async () => {
    const user = userEvent.setup();
    await renderFixture();
    await user.click(screen.getByRole('button', { name: 'Show all 13 charges' }));

    expect(within(chargeList()).getAllByRole('link', { name: 'Sunday paper' })).toHaveLength(5);
  });

  it('leaves out paused and cancelled subscriptions', async () => {
    const user = userEvent.setup();
    await renderFixture();
    await user.click(screen.getByRole('button', { name: 'Show all 13 charges' }));

    // City Gym (paused) would be due on 20 June and Dropbox (cancelled) on 1 July.
    expect(within(chargeList()).queryByText('City Gym')).not.toBeInTheDocument();
    expect(within(chargeList()).queryByText('Dropbox')).not.toBeInTheDocument();
  });

  it('shows a charge in another currency as it is billed, with what that comes to', async () => {
    await renderFixture();

    const spotify = chargeRow('Spotify', '2025-06-17');
    expect(spotify).toHaveTextContent('€10.00');
    expect(spotify).toHaveTextContent('about $11.00');
    expect(chargeRow('Netflix', '2025-06-19')).not.toHaveTextContent('about');
  });

  it('marks a charge without an exchange rate and says the total leaves it out', async () => {
    const user = userEvent.setup();
    await renderFixture();
    await user.click(screen.getByRole('button', { name: 'Show all 13 charges' }));

    const guardian = chargeRow('The Guardian', '2025-06-30');
    expect(guardian).toHaveTextContent('£5.00');
    expect(guardian).toHaveTextContent('not in the total');
    expect(
      within(section('Next 30 days')).getByText(/The total leaves out charges in GBP/),
    ).toBeInTheDocument();
  });

  it('says nothing about exchange rates when every charge is in the total', async () => {
    await renderDashboardWith([
      makeSubscription({ name: 'Netflix', nextChargeDate: '2025-06-19' }),
      // Not due until August, so the pound is missing from the totals but not from this one.
      makeSubscription({
        name: 'The Guardian',
        currency: 'GBP',
        cycle: 'yearly',
        nextChargeDate: '2025-08-30',
      }),
    ]);

    expect(within(section('Next 30 days')).queryByText(/leaves out/)).not.toBeInTheDocument();
  });

  it('shows the first 8 charges until asked for all of them', async () => {
    const user = userEvent.setup();
    await renderFixture();

    expect(chargeRows()).toHaveLength(8);
    expect(within(chargeRows()[7]!).getByRole('link')).toHaveTextContent('iCloud+');
    const showAll = screen.getByRole('button', { name: 'Show all 13 charges' });
    expect(showAll).toHaveAttribute('aria-expanded', 'false');
    expect(showAll).toHaveAttribute('aria-controls', chargeList().id);

    await user.click(showAll);
    expect(chargeRows()).toHaveLength(13);
    const showFewer = screen.getByRole('button', { name: 'Show fewer' });
    expect(showFewer).toHaveAttribute('aria-expanded', 'true');
    expect(showFewer).toHaveFocus();

    await user.click(showFewer);
    expect(chargeRows()).toHaveLength(8);
    // The total always covers every charge, shown or not.
    expect(within(section('Next 30 days')).getByText('$158.46')).toBeInTheDocument();
  });

  it('unfolds with the keyboard', async () => {
    const user = userEvent.setup();
    await renderFixture();

    screen.getByRole('button', { name: 'Show all 13 charges' }).focus();
    await user.keyboard('{Enter}');

    expect(chargeRows()).toHaveLength(13);
  });

  it('offers no "Show all" when there are 8 charges or fewer', async () => {
    await renderDashboardWith(
      [1, 2, 3, 4, 5, 6, 7, 8].map((day) =>
        makeSubscription({ name: `Plan ${day}`, nextChargeDate: `2025-06-2${day}` }),
      ),
    );

    expect(chargeRows()).toHaveLength(8);
    expect(screen.queryByRole('button', { name: /^Show/ })).not.toBeInTheDocument();
  });

  it('opens a subscription from its charge', async () => {
    const user = userEvent.setup();
    await renderFixture();
    const [netflix] = dashboardSubscriptions();

    const link = within(chargeRow('Netflix', '2025-06-19')).getByRole('link', { name: 'Netflix' });
    expect(link).toHaveAttribute('href', `/subscriptions/${netflix?.id}`);
    await user.click(link);

    expect(await screen.findByRole('form', { name: 'Edit subscription' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Netflix');
  });

  it('says so when nothing is due', async () => {
    await renderDashboardWith([
      makeSubscription({
        name: 'Microsoft 365',
        amountCents: 12999,
        cycle: 'yearly',
        nextChargeDate: '2025-08-18',
      }),
    ]);
    const upcoming = section('Next 30 days');

    expect(within(upcoming).getByText('Nothing is due in the next 30 days.')).toBeInTheDocument();
    expect(within(upcoming).getByText('0 charges')).toBeInTheDocument();
    expect(within(upcoming).getByText('Total').nextElementSibling).toHaveTextContent('$0.00');
    expect(within(upcoming).queryByRole('list')).not.toBeInTheDocument();
    // It still counts towards the totals: 129.99 a year is 10.83 a month.
    expect(figure('Monthly total')).toBe('$10.83');
  });

  it('counts a single charge in the singular', async () => {
    await renderDashboardWith([makeSubscription({ nextChargeDate: '2025-06-19' })]);
    expect(within(section('Next 30 days')).getByText('1 charge')).toBeInTheDocument();
  });
});

describe('spending by category', () => {
  it('leaves out categories that only hold paused, cancelled or unconverted subscriptions', async () => {
    await renderFixture();
    const names = legendRows().map(([name]) => name);

    // City Gym is the only Fitness subscription and it is paused.
    expect(names).not.toContain('Fitness');
    expect(names).toEqual([
      'News',
      'Streaming',
      'Gaming',
      'Utilities',
      'Music',
      'Software',
      'Cloud',
    ]);
  });

  it('draws one slice per category, in the same order and colour as the list', async () => {
    const { container } = await renderFixture();

    const slices = await waitFor(() => {
      const found = [...container.querySelectorAll('.recharts-pie-sector path')];
      expect(found).toHaveLength(DASHBOARD_EXPECTED.categories.length);
      return found;
    });
    expect(slices.map((slice) => slice.getAttribute('name'))).toEqual(
      DASHBOARD_EXPECTED.categories.map(({ category }) => category),
    );
    expect(slices[0]).toHaveAttribute('fill', 'var(--category-news)');

    const swatches = within(section('Spending by category'))
      .getAllByRole('listitem')
      .map((item) => (item.firstElementChild as HTMLElement).style.backgroundColor);
    expect(swatches).toEqual(slices.map((slice) => slice.getAttribute('fill')));
  });

  it('repeats the monthly total in the middle of the donut', async () => {
    await renderFixture();
    const breakdown = section('Spending by category');

    expect(within(breakdown).getByText('$138.37')).toBeInTheDocument();
    expect(within(breakdown).getByText('$138.37').closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('says so when there is no spending to chart', async () => {
    const { container } = await renderDashboardWith([
      makeSubscription({ name: 'Free tier', amountCents: 0, nextChargeDate: '2025-06-19' }),
    ]);

    expect(
      within(section('Spending by category')).getByText('There is no spending to break down yet.'),
    ).toBeInTheDocument();
    expect(
      within(section('Next 12 months')).getByText('No charges are expected in the next 12 months.'),
    ).toBeInTheDocument();
    expect(container.querySelector('.recharts-wrapper')).toBeNull();
    // The free plan is still an active subscription with a charge date.
    expect(figure('Active subscriptions')).toBe('1');
    expect(chargeRows()).toHaveLength(1);
  });
});

describe('the next 12 months', () => {
  it('draws one bar per month, as tall as the month is expensive', async () => {
    const { container } = await renderFixture();

    const bars = await waitFor(() => {
      const found = [...container.querySelectorAll('.recharts-bar-rectangle path')];
      expect(found).toHaveLength(12);
      return found;
    });
    const heights = bars.map((bar) => Number(bar.getAttribute('height')));
    const [june = 0] = heights;
    DASHBOARD_EXPECTED.months.forEach(({ totalCents }, index) => {
      expect((heights[index] ?? 0) / june).toBeCloseTo(
        totalCents / (DASHBOARD_EXPECTED.months[0]?.totalCents ?? 1),
        3,
      );
    });
  });

  it('explains that the current month is only what is left of it', async () => {
    await renderFixture();

    expect(
      within(section('Next 12 months')).getByText(/June 2025 counts from today\./),
    ).toBeInTheDocument();
  });

  it('keeps the table of figures folded away until it is asked for', async () => {
    const user = userEvent.setup();
    await renderFixture();
    const details = within(section('Next 12 months'))
      .getByText('Month-by-month figures')
      .closest('details');

    expect(details).not.toHaveAttribute('open');
    await user.click(within(section('Next 12 months')).getByText('Month-by-month figures'));
    expect(details).toHaveAttribute('open');
    expect(within(section('Next 12 months')).getByRole('table')).toBeInTheDocument();
    expect(
      within(section('Next 12 months'))
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['Month', 'Charges due']);
  });
});

describe('charts and assistive technology', () => {
  it('hides both charts, and gives the keyboard nothing to stop on inside them', async () => {
    const { container } = await renderFixture();

    const charts = await waitFor(() => {
      const found = [...container.querySelectorAll('.recharts-wrapper')];
      expect(found).toHaveLength(2);
      return found;
    });
    for (const chart of charts) {
      expect(chart.closest('[aria-hidden="true"]')).not.toBeNull();
      const stops = [...chart.querySelectorAll('[tabindex]')].filter(
        (element) => element.getAttribute('tabindex') !== '-1',
      );
      expect(stops).toEqual([]);
    }
  });

  it('gives every chart a text version: the list of categories and the table of months', async () => {
    await renderFixture();

    expect(legendRows()).toHaveLength(7);
    expect(await projectionRows()).toHaveLength(12);
  });
});

describe('subscriptions that cannot be converted', () => {
  it('says how many are left out, in which currency, and where rates will go', async () => {
    await renderFixture();

    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('1 active subscription is not counted in these figures.');
    expect(note).toHaveTextContent('It is billed in GBP, and there is no exchange rate to USD');
    expect(within(note).getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      '/settings',
    );
  });

  it('names every currency when there are several', async () => {
    await renderDashboardWith([
      makeSubscription({ name: 'Netflix', nextChargeDate: '2025-06-19' }),
      makeSubscription({ currency: 'GBP', nextChargeDate: '2025-06-20' }),
      makeSubscription({ currency: 'GBP', nextChargeDate: '2025-06-21' }),
      makeSubscription({ currency: 'CAD', nextChargeDate: '2025-06-22' }),
    ]);

    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('3 active subscriptions are not counted in these figures.');
    expect(note).toHaveTextContent(
      'They are billed in CAD and GBP, and there is no exchange rate to USD for them yet.',
    );
    expect(figure('Active subscriptions')).toBe('4');
    expect(figure('Monthly total')).toBe('$10.00');
  });

  it('counts the subscriptions, not the currencies', async () => {
    await renderDashboardWith([
      makeSubscription({ name: 'Netflix', nextChargeDate: '2025-06-19' }),
      makeSubscription({ currency: 'GBP', nextChargeDate: '2025-06-20' }),
      makeSubscription({ currency: 'GBP', nextChargeDate: '2025-06-21' }),
    ]);

    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('2 active subscriptions are not counted in these figures.');
    expect(note).toHaveTextContent(
      'They are billed in GBP, and there is no exchange rate to USD for it yet.',
    );
  });

  it('says nothing when every subscription is in the totals', async () => {
    await renderDashboardWith([
      makeSubscription({ nextChargeDate: '2025-06-19' }),
      makeSubscription({ currency: 'GBP', status: 'paused' }),
    ]);

    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('adds everything up in the base currency from the settings', async () => {
    await renderDashboardWith(
      [
        makeSubscription({ name: 'Spotify', amountCents: 1000, currency: 'EUR' }),
        makeSubscription({ name: 'Netflix', amountCents: 1100, currency: 'USD' }),
      ],
      settingsSchema.parse({ baseCurrency: 'EUR', exchangeRates: { USD: 0.5 } }),
    );

    // 10.00 + 11.00 x 0.5
    expect(figure('Monthly total')).toBe('€15.50');
    expect(figure('Yearly total')).toBe('€186.00');
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});

describe('when nothing is active', () => {
  it('says so, shows the totals as zero and points to the list', async () => {
    const { container } = await renderDashboardWith([
      makeSubscription({ name: 'City Gym', status: 'paused', nextChargeDate: '2025-06-20' }),
      makeSubscription({ name: 'Dropbox', status: 'cancelled', nextChargeDate: '2025-07-01' }),
    ]);

    const nothing = screen.getByRole('region', { name: 'Nothing is active' });
    expect(nothing).toHaveTextContent(
      'All 2 of your subscriptions are paused or cancelled, so nothing is due.',
    );
    expect(within(nothing).getByRole('link', { name: 'list of subscriptions' })).toHaveAttribute(
      'href',
      '/subscriptions',
    );
    expect(figure('Monthly total')).toBe('$0.00');
    expect(figure('Yearly total')).toBe('$0.00');
    expect(figure('Active subscriptions')).toBe('0');
    expect(figureHint('Active subscriptions')).toBe('2 more paused or cancelled');
    expect(screen.queryByRole('region', { name: 'Next 30 days' })).not.toBeInTheDocument();
    expect(container.querySelector('.recharts-wrapper')).toBeNull();
  });

  it('words it for a single subscription', async () => {
    await renderDashboardWith([makeSubscription({ status: 'paused' })]);

    expect(screen.getByRole('region', { name: 'Nothing is active' })).toHaveTextContent(
      'Your subscription is paused or cancelled, so nothing is due.',
    );
  });
});

describe('keeping up with changes', () => {
  it('drops a subscription from every figure the moment it is paused', async () => {
    const netflix = makeSubscription({
      name: 'Netflix',
      category: 'Streaming',
      amountCents: 1799,
      nextChargeDate: '2025-06-19',
    });
    const spotify = makeSubscription({
      name: 'Spotify',
      category: 'Music',
      amountCents: 1199,
      nextChargeDate: '2025-06-17',
    });
    await renderDashboardWith([netflix, spotify]);
    expect(figure('Monthly total')).toBe('$29.98');
    expect(figureHint('Active subscriptions')).toBe('None paused or cancelled');

    await repository.setSubscriptionStatus(netflix.id, 'paused');

    await waitFor(() => expect(figure('Monthly total')).toBe('$11.99'));
    expect(figure('Yearly total')).toBe('$143.88');
    expect(figure('Active subscriptions')).toBe('1');
    expect(figureHint('Active subscriptions')).toBe('1 more paused or cancelled');
    expect(chargeRows()).toHaveLength(1);
    expect(legendRows()).toEqual([['Music', '$11.99', '100%']]);
  });

  it('adds up what is saved, including a price changed in the form', async () => {
    const user = userEvent.setup();
    const netflix = makeSubscription({
      name: 'Netflix',
      amountCents: 1549,
      nextChargeDate: '2025-06-19',
    });
    await renderDashboardWith([netflix]);
    expect(figure('Monthly total')).toBe('$15.49');

    await user.click(within(chargeList()).getByRole('link', { name: 'Netflix' }));
    const amount = await screen.findByRole('textbox', { name: 'Amount' });
    await user.clear(amount);
    await user.type(amount, '17.99');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('list', { name: 'Subscriptions' });
    await user.click(screen.getAllByRole('link', { name: 'Dashboard' })[0]!);

    await screen.findByText('Monthly total');
    expect(figure('Monthly total')).toBe('$17.99');
    expect(figure('Yearly total')).toBe('$215.88');
  });
});

describe('while reading, and when reading fails', () => {
  it('says that it is loading until the figures are there', async () => {
    await db.subscriptions.add(makeSubscription({ nextChargeDate: '2025-06-19' }));
    renderApp('/');

    expect(screen.getByRole('status')).toHaveTextContent('Loading your dashboard…');
    expect(screen.queryByText('Monthly total')).not.toBeInTheDocument();

    await screen.findByText('Monthly total');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('says so when the subscriptions cannot be read', async () => {
    vi.spyOn(repository, 'listSubscriptions').mockRejectedValue(new Error('no database'));
    renderApp('/');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not read your subscriptions from this browser.',
    );
    expect(screen.queryByText('Monthly total')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'No subscriptions yet' })).not.toBeInTheDocument();
  });
});
