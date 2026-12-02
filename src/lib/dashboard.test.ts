import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_EXPECTED,
  DASHBOARD_SETTINGS,
  DASHBOARD_TODAY,
  dashboardSubscriptions,
} from '../test/dashboardFixture';
import { makeSubscription } from '../test/factories';
import { januaryOffsetMinutes, setTimeZone, TIME_ZONES } from '../test/timeZones';
import {
  buildDashboard,
  formatShare,
  PROJECTION_MONTHS,
  projectMonths,
  spendByCategory,
  UPCOMING_DAYS,
} from './dashboard';
import { buildDemoSubscriptions } from './demoData';
import { normalize, type CurrencySettings } from './normalize';
import { CATEGORIES } from './schemas';

const TODAY = '2025-06-15';
const USD: CurrencySettings = { baseCurrency: 'USD', exchangeRates: {} };

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

describe('spendByCategory', () => {
  it('adds up the monthly cost of each category, biggest first', () => {
    const subscriptions = [
      makeSubscription({ category: 'Music', amountCents: 1199 }),
      makeSubscription({ category: 'Streaming', amountCents: 1799 }),
      makeSubscription({ category: 'Streaming', amountCents: 1399 }),
      makeSubscription({ category: 'Cloud', amountCents: 299 }),
    ];
    expect(
      spendByCategory(subscriptions, USD).map(({ category, monthlyCents }) => [
        category,
        monthlyCents,
      ]),
    ).toEqual([
      ['Streaming', 3198],
      ['Music', 1199],
      ['Cloud', 299],
    ]);
  });

  it('counts every billing cycle at its monthly cost', () => {
    const subscriptions = [
      makeSubscription({ category: 'Software', amountCents: 12000, cycle: 'yearly' }),
      makeSubscription({ category: 'News', amountCents: 450, cycle: 'weekly' }),
      makeSubscription({ category: 'Utilities', amountCents: 4500, cycle: 'quarterly' }),
      makeSubscription({
        category: 'Other',
        amountCents: 2500,
        cycle: 'custom',
        intervalDays: 28,
      }),
    ];
    expect(
      spendByCategory(subscriptions, USD).map(({ category, monthlyCents }) => [
        category,
        monthlyCents,
      ]),
    ).toEqual([
      ['Other', 2708],
      ['News', 1950],
      ['Utilities', 1500],
      ['Software', 1000],
    ]);
  });

  it('gives each category its share of the total', () => {
    const shares = spendByCategory(
      [
        makeSubscription({ category: 'Music', amountCents: 2500 }),
        makeSubscription({ category: 'Cloud', amountCents: 7500 }),
      ],
      USD,
    );
    expect(shares).toEqual([
      { category: 'Cloud', monthlyCents: 7500, share: 0.75 },
      { category: 'Music', monthlyCents: 2500, share: 0.25 },
    ]);
  });

  it('gives the only category a share of exactly 1', () => {
    expect(
      spendByCategory([makeSubscription({ category: 'Gaming', amountCents: 1 })], USD),
    ).toEqual([{ category: 'Gaming', monthlyCents: 1, share: 1 }]);
  });

  it('leaves out paused and cancelled subscriptions', () => {
    const subscriptions = [
      makeSubscription({ category: 'Fitness', amountCents: 3900, status: 'paused' }),
      makeSubscription({ category: 'Cloud', amountCents: 999, status: 'cancelled' }),
      makeSubscription({ category: 'Cloud', amountCents: 299 }),
    ];
    expect(spendByCategory(subscriptions, USD)).toEqual([
      { category: 'Cloud', monthlyCents: 299, share: 1 },
    ]);
  });

  it('converts other currencies, and leaves out one without a rate', () => {
    const subscriptions = [
      makeSubscription({ category: 'Music', amountCents: 1000, currency: 'EUR' }),
      makeSubscription({ category: 'News', amountCents: 500, currency: 'GBP' }),
      makeSubscription({ category: 'News', amountCents: 900 }),
    ];
    const rates: CurrencySettings = { baseCurrency: 'USD', exchangeRates: { EUR: 1.1 } };
    expect(spendByCategory(subscriptions, rates)).toEqual([
      { category: 'Music', monthlyCents: 1100, share: 0.55 },
      { category: 'News', monthlyCents: 900, share: 0.45 },
    ]);
  });

  it('does not list a category that costs nothing', () => {
    const subscriptions = [
      makeSubscription({ category: 'Other', amountCents: 0 }),
      makeSubscription({ category: 'Music', amountCents: 999 }),
    ];
    expect(spendByCategory(subscriptions, USD).map(({ category }) => category)).toEqual(['Music']);
  });

  it('is empty when nothing is active or everything is free', () => {
    expect(spendByCategory([], USD)).toEqual([]);
    expect(spendByCategory([makeSubscription({ status: 'paused' })], USD)).toEqual([]);
    expect(spendByCategory([makeSubscription({ amountCents: 0 })], USD)).toEqual([]);
  });

  it('keeps categories that cost the same in the order of the category list', () => {
    const subscriptions = [...CATEGORIES]
      .reverse()
      .map((category) => makeSubscription({ category, amountCents: 500 }));
    expect(spendByCategory(subscriptions, USD).map(({ category }) => category)).toEqual([
      ...CATEGORIES,
    ]);
  });

  it('always adds up to the monthly total from normalize, with shares that add up to 1', () => {
    const lists = [
      dashboardSubscriptions(),
      buildDemoSubscriptions(TODAY, 'USD', new Date(2025, 5, 15)),
      [
        makeSubscription({ category: 'News', amountCents: 333, cycle: 'yearly' }),
        makeSubscription({ category: 'News', amountCents: 1001, cycle: 'quarterly' }),
        makeSubscription({ category: 'Music', amountCents: 777, cycle: 'weekly' }),
        makeSubscription({ category: 'Cloud', amountCents: 55, cycle: 'custom', intervalDays: 9 }),
      ],
    ];
    for (const subscriptions of lists) {
      const categories = spendByCategory(subscriptions, DASHBOARD_SETTINGS);
      const { totals } = normalize(subscriptions, DASHBOARD_SETTINGS);

      expect(sum(categories.map(({ monthlyCents }) => monthlyCents))).toBe(totals.monthlyCents);
      expect(sum(categories.map(({ share }) => share))).toBeCloseTo(1, 12);
    }
  });

  it('breaks the dashboard fixture down as worked out by hand', () => {
    const categories = spendByCategory(dashboardSubscriptions(), DASHBOARD_SETTINGS);
    expect(
      categories.map(({ category, monthlyCents, share }) => ({
        category,
        monthlyCents,
        percent: formatShare(share, 'en-US'),
      })),
    ).toEqual(DASHBOARD_EXPECTED.categories);
  });
});

describe('projectMonths', () => {
  const months = (subscriptions: Parameters<typeof projectMonths>[0], today = TODAY, count = 12) =>
    projectMonths(subscriptions, USD, today, count).map(({ totalCents }) => totalCents);

  it('covers twelve calendar months, starting with the one today is in', () => {
    expect(projectMonths([], USD, TODAY).map(({ month }) => month)).toEqual([
      '2025-06-01',
      '2025-07-01',
      '2025-08-01',
      '2025-09-01',
      '2025-10-01',
      '2025-11-01',
      '2025-12-01',
      '2026-01-01',
      '2026-02-01',
      '2026-03-01',
      '2026-04-01',
      '2026-05-01',
    ]);
    expect(PROJECTION_MONTHS).toBe(12);
  });

  it('is all zeros when there is nothing to charge', () => {
    expect(months([])).toEqual(Array(12).fill(0));
    expect(months([makeSubscription({ status: 'paused', nextChargeDate: '2025-06-20' })])).toEqual(
      Array(12).fill(0),
    );
  });

  it('puts a monthly plan in every month', () => {
    const netflix = makeSubscription({ amountCents: 1799, nextChargeDate: '2025-06-19' });
    expect(months([netflix])).toEqual(Array(12).fill(1799));
  });

  it('counts only what is still to come in the current month', () => {
    // Charged on the 5th: June's charge was ten days ago.
    const xbox = makeSubscription({ amountCents: 1999, nextChargeDate: '2025-07-05' });
    expect(months([xbox])).toEqual([0, ...Array<number>(11).fill(1999)]);
  });

  it('counts a charge that is due today', () => {
    const today = makeSubscription({ amountCents: 500, cycle: 'yearly', nextChargeDate: TODAY });
    expect(months([today])).toEqual([500, ...Array<number>(11).fill(0)]);
  });

  it('puts a yearly plan in the one month it is charged', () => {
    const office = makeSubscription({
      amountCents: 12999,
      cycle: 'yearly',
      nextChargeDate: '2025-08-18',
    });
    expect(months([office])).toEqual([0, 0, 12999, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('puts a quarterly plan in every third month', () => {
    const phone = makeSubscription({
      amountCents: 4500,
      cycle: 'quarterly',
      nextChargeDate: '2025-07-15',
    });
    expect(months([phone])).toEqual([0, 4500, 0, 0, 4500, 0, 0, 4500, 0, 0, 4500, 0]);
  });

  it('counts a weekly plan four or five times a month', () => {
    // Sundays from 15 June 2025: 3 left in June, then 4, 5, 4, 4, 5, 4, 4, 4, 5, 4, 5.
    const paper = makeSubscription({ amountCents: 100, cycle: 'weekly', nextChargeDate: TODAY });
    expect(months([paper])).toEqual([300, 400, 500, 400, 400, 500, 400, 400, 400, 500, 400, 500]);
  });

  it('counts a plan charged every 28 days twice in a month that holds two charges', () => {
    // 21 Jun, 19 Jul, 16 Aug, 13 Sep, 11 Oct, 8 Nov, 6 Dec, 3 Jan, 31 Jan, 28 Feb, 28 Mar, ...
    const times = makeSubscription({
      amountCents: 2500,
      cycle: 'custom',
      intervalDays: 28,
      nextChargeDate: '2025-06-21',
    });
    expect(months([times])).toEqual([
      2500, 2500, 2500, 2500, 2500, 2500, 2500, 5000, 2500, 2500, 2500, 2500,
    ]);
  });

  it('includes the last day of the last month, and nothing after it', () => {
    const lastDay = makeSubscription({
      amountCents: 700,
      cycle: 'yearly',
      nextChargeDate: '2026-05-31',
    });
    const dayAfter = makeSubscription({
      amountCents: 900,
      cycle: 'yearly',
      nextChargeDate: '2026-06-01',
    });
    expect(months([lastDay, dayAfter])).toEqual([...Array<number>(11).fill(0), 700]);
  });

  it('keeps a plan billed on the 31st inside every month', () => {
    const plan = makeSubscription({
      amountCents: 1000,
      nextChargeDate: '2025-01-31',
      startDate: '2024-01-31',
    });
    expect(months([plan], '2025-01-31')).toEqual(Array(12).fill(1000));
  });

  it('starts with the current month on its last day and on its first', () => {
    const daily = makeSubscription({
      amountCents: 1,
      cycle: 'custom',
      intervalDays: 1,
      nextChargeDate: '2025-06-01',
    });
    // One cent a day: the bars count the days that are left, then whole months.
    expect(months([daily], '2025-06-30', 3)).toEqual([1, 31, 31]);
    expect(months([daily], '2025-06-01', 3)).toEqual([30, 31, 31]);
    // A leap February, and a day before the plan's very first charge.
    expect(months([{ ...daily, nextChargeDate: '2024-01-01' }], '2024-02-10', 2)).toEqual([20, 31]);
    expect(months([daily], '2025-05-20', 2)).toEqual([0, 30]);
  });

  it('crosses the end of the year', () => {
    const projection = projectMonths([], USD, '2025-11-30', 3);
    expect(projection.map(({ month }) => month)).toEqual([
      '2025-11-01',
      '2025-12-01',
      '2026-01-01',
    ]);
  });

  it('converts other currencies charge by charge, and leaves out one without a rate', () => {
    const rates: CurrencySettings = { baseCurrency: 'USD', exchangeRates: { EUR: 1.1 } };
    const subscriptions = [
      makeSubscription({ amountCents: 999, currency: 'EUR', nextChargeDate: '2025-06-17' }),
      makeSubscription({ amountCents: 500, currency: 'GBP', nextChargeDate: '2025-06-30' }),
    ];
    expect(
      projectMonths(subscriptions, rates, TODAY, 2).map(({ totalCents }) => totalCents),
    ).toEqual([1099, 1099]);
  });

  it('takes any whole number of months from 1 up', () => {
    const netflix = makeSubscription({ amountCents: 1799, nextChargeDate: '2025-06-19' });
    expect(months([netflix], TODAY, 1)).toEqual([1799]);
    expect(months([netflix], TODAY, 24)).toHaveLength(24);
  });

  it.each([0, -1, 1.5, Number.NaN])('throws a RangeError when months is %s', (count) => {
    expect(() => projectMonths([], USD, TODAY, count)).toThrow(RangeError);
  });

  it('throws a RangeError when today is not a date', () => {
    expect(() => projectMonths([], USD, 'today')).toThrow(RangeError);
  });

  it('projects the dashboard fixture as worked out by hand', () => {
    expect(projectMonths(dashboardSubscriptions(), DASHBOARD_SETTINGS, DASHBOARD_TODAY)).toEqual(
      DASHBOARD_EXPECTED.months,
    );
  });

  describe.each(TIME_ZONES)('in the %s time zone', (timeZone, offsetMinutes) => {
    it('gives the same answers as everywhere else', () => {
      setTimeZone(timeZone);
      expect(januaryOffsetMinutes()).toBe(offsetMinutes);

      expect(projectMonths(dashboardSubscriptions(), DASHBOARD_SETTINGS, DASHBOARD_TODAY)).toEqual(
        DASHBOARD_EXPECTED.months,
      );
    });
  });
});

describe('buildDashboard', () => {
  it('works out every figure of the dashboard fixture as it was worked out by hand', () => {
    const summary = buildDashboard(dashboardSubscriptions(), DASHBOARD_SETTINGS, DASHBOARD_TODAY);

    expect(summary.baseCurrency).toBe('USD');
    expect(summary.subscriptionCount).toBe(DASHBOARD_EXPECTED.subscriptionCount);
    expect(summary.activeCount).toBe(DASHBOARD_EXPECTED.activeCount);
    expect(summary.monthlyCents).toBe(DASHBOARD_EXPECTED.monthlyCents);
    expect(summary.yearlyCents).toBe(DASHBOARD_EXPECTED.yearlyCents);
    expect(summary.missingRates).toEqual(DASHBOARD_EXPECTED.missingRates);
    expect(summary.unconvertedCount).toBe(DASHBOARD_EXPECTED.unconvertedCount);

    expect(summary.upcoming.days).toBe(30);
    expect(
      summary.upcoming.charges.map(({ date, name, amountCents, currency }) => [
        date,
        name,
        amountCents,
        currency,
      ]),
    ).toEqual(DASHBOARD_EXPECTED.upcoming);
    expect(summary.upcoming.totalCents).toBe(DASHBOARD_EXPECTED.upcomingTotalCents);
    expect(summary.upcoming.missingRates).toEqual(DASHBOARD_EXPECTED.upcomingMissingRates);

    expect(
      summary.categories.map(({ category, monthlyCents }) => ({ category, monthlyCents })),
    ).toEqual(
      DASHBOARD_EXPECTED.categories.map(({ category, monthlyCents }) => ({
        category,
        monthlyCents,
      })),
    );
    expect(summary.months).toEqual(DASHBOARD_EXPECTED.months);
  });

  it('takes its totals and its active count straight from normalize', () => {
    const subscriptions = dashboardSubscriptions();
    const summary = buildDashboard(subscriptions, DASHBOARD_SETTINGS, DASHBOARD_TODAY);
    const costs = normalize(subscriptions, DASHBOARD_SETTINGS);

    expect(summary.monthlyCents).toBe(costs.totals.monthlyCents);
    expect(summary.yearlyCents).toBe(costs.totals.yearlyCents);
    expect(summary.activeCount).toBe(costs.items.length);
    expect(summary.missingRates).toEqual(costs.missingRates);
  });

  it('looks 30 days and 12 months ahead', () => {
    const summary = buildDashboard([], USD, TODAY);
    expect(UPCOMING_DAYS).toBe(30);
    expect(summary.upcoming.days).toBe(30);
    expect(summary.months).toHaveLength(12);
  });

  it('is all zeros and empty lists when there are no subscriptions', () => {
    expect(buildDashboard([], USD, TODAY)).toEqual({
      baseCurrency: 'USD',
      subscriptionCount: 0,
      activeCount: 0,
      monthlyCents: 0,
      yearlyCents: 0,
      missingRates: [],
      unconvertedCount: 0,
      upcoming: { days: 30, charges: [], totalCents: 0, missingRates: [] },
      categories: [],
      months: projectMonths([], USD, TODAY),
    });
  });

  it('counts paused and cancelled subscriptions as subscriptions, but in no figure', () => {
    const summary = buildDashboard(
      [
        makeSubscription({ status: 'paused', nextChargeDate: '2025-06-20' }),
        makeSubscription({ status: 'cancelled', nextChargeDate: '2025-06-21' }),
      ],
      USD,
      TODAY,
    );
    expect(summary.subscriptionCount).toBe(2);
    expect(summary.activeCount).toBe(0);
    expect(summary.monthlyCents).toBe(0);
    expect(summary.upcoming.charges).toEqual([]);
    expect(summary.categories).toEqual([]);
    expect(summary.months.every(({ totalCents }) => totalCents === 0)).toBe(true);
  });

  it('counts an active subscription without a rate as active, and says it is left out', () => {
    const summary = buildDashboard(
      [
        makeSubscription({ amountCents: 500, currency: 'GBP', nextChargeDate: '2025-08-30' }),
        makeSubscription({ amountCents: 700, currency: 'GBP', nextChargeDate: '2025-06-30' }),
        makeSubscription({ amountCents: 900, currency: 'CAD', nextChargeDate: '2025-09-30' }),
        makeSubscription({ amountCents: 1000, nextChargeDate: '2025-06-20' }),
      ],
      USD,
      TODAY,
    );
    expect(summary.activeCount).toBe(4);
    expect(summary.unconvertedCount).toBe(3);
    expect(summary.missingRates).toEqual(['CAD', 'GBP']);
    expect(summary.monthlyCents).toBe(1000);
    // Only the pound has a charge in the next 30 days, so only it is missing from that total.
    expect(summary.upcoming.missingRates).toEqual(['GBP']);
    expect(summary.upcoming.totalCents).toBe(1000);
  });

  it('agrees with the demo data’s totals', () => {
    const demo = buildDemoSubscriptions(TODAY, 'USD', new Date(2025, 5, 15));
    const summary = buildDashboard(demo, USD, TODAY);

    // The same figures demoData.test.ts works out by hand.
    expect(summary.monthlyCents).toBe(23929);
    expect(summary.yearlyCents).toBe(287155);
    expect(summary.activeCount).toBe(13);
    expect(summary.subscriptionCount).toBe(15);
    expect(sum(summary.categories.map(({ monthlyCents }) => monthlyCents))).toBe(23929);
  });
});

describe('formatShare', () => {
  it.each([
    [0.3366, '34%'],
    [0.5, '50%'],
    [1, '100%'],
    [0.0216, '2%'],
    [0.005, '1%'],
    [0, '0%'],
  ])('writes %f as %s', (share, expected) => {
    expect(formatShare(share, 'en-US')).toBe(expected);
  });

  it('never calls something that costs money 0%', () => {
    expect(formatShare(0.0049, 'en-US')).toBe('<1%');
    expect(formatShare(0.000001, 'en-US')).toBe('<1%');
  });

  it('follows the given locale', () => {
    expect(formatShare(0.34, 'de-DE')).toMatch(/^34\s%$/);
    expect(formatShare(0.001, 'de-DE')).toMatch(/^<1\s%$/);
  });
});
