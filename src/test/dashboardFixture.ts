import type { IsoDate } from '../lib/dates';
import type { Category } from '../lib/schemas';
import { settingsSchema, type Settings, type Subscription } from '../lib/schemas';
import { makeSubscription, testUuid } from './factories';

/**
 * One set of subscriptions with every figure the dashboard shows worked out by hand.
 *
 * The lib tests (`dashboard.test.ts`, `upcoming.test.ts`) check the logic against these
 * figures, and the dashboard's component test checks that the screen shows the very same
 * ones. That is how "figures match lib tests" is kept true.
 */

/** A Sunday. Every date below is written out with this day as "today". */
export const DASHBOARD_TODAY: IsoDate = '2025-06-15';

/** Base currency USD, with a rate for the euro and none for the pound. */
export const DASHBOARD_SETTINGS: Settings = settingsSchema.parse({
  baseCurrency: 'USD',
  exchangeRates: { EUR: 1.1 },
});

const ids = {
  netflix: testUuid(9001),
  disney: testUuid(9002),
  spotify: testUuid(9003),
  sundayPaper: testUuid(9004),
  microsoft: testUuid(9005),
  phonePlan: testUuid(9006),
  times: testUuid(9007),
  cityGym: testUuid(9008),
  dropbox: testUuid(9009),
  guardian: testUuid(9010),
  icloud: testUuid(9011),
  xbox: testUuid(9012),
} as const;

/**
 * Twelve subscriptions: ten active, one paused, one cancelled.
 *
 *                                                          per month   per year
 *   Netflix         Streaming  $17.99 monthly                  17.99     215.88
 *   Disney+         Streaming  $13.99 monthly                  13.99     167.88
 *   Spotify         Music      €10.00 monthly (x 1.1)          11.00     132.00
 *   Sunday paper    News       $4.50 weekly (x 52)             19.50     234.00
 *   Microsoft 365   Software   $129.99 yearly                  10.83     129.99
 *   Phone plan      Utilities  $45.00 quarterly (x 4)          15.00     180.00
 *   The Times       News       $25.00 every 28 days (x 13)     27.08     325.00
 *   iCloud+         Cloud      $2.99 monthly                    2.99      35.88
 *   Xbox Game Pass  Gaming     $19.99 monthly                  19.99     239.88
 *   The Guardian    News       £5.00 monthly: no rate for GBP, so in no figure
 *   City Gym        Fitness    $39.00 monthly: paused, so in no figure
 *   Dropbox         Cloud      $119.88 yearly: cancelled, so in no figure
 *                                                             ------    -------
 *                                                             138.37    1660.51
 */
export function dashboardSubscriptions(): Subscription[] {
  return [
    makeSubscription({
      id: ids.netflix,
      name: 'Netflix',
      category: 'Streaming',
      amountCents: 1799,
      cycle: 'monthly',
      nextChargeDate: '2025-06-19',
    }),
    makeSubscription({
      id: ids.disney,
      name: 'Disney+',
      category: 'Streaming',
      amountCents: 1399,
      cycle: 'monthly',
      nextChargeDate: '2025-06-24',
    }),
    makeSubscription({
      id: ids.spotify,
      name: 'Spotify',
      category: 'Music',
      amountCents: 1000,
      currency: 'EUR',
      cycle: 'monthly',
      nextChargeDate: '2025-06-17',
    }),
    makeSubscription({
      id: ids.sundayPaper,
      name: 'Sunday paper',
      category: 'News',
      amountCents: 450,
      cycle: 'weekly',
      // Due today: the first day of every period below.
      nextChargeDate: '2025-06-15',
    }),
    makeSubscription({
      id: ids.microsoft,
      name: 'Microsoft 365',
      category: 'Software',
      amountCents: 12999,
      cycle: 'yearly',
      nextChargeDate: '2025-08-18',
    }),
    makeSubscription({
      id: ids.phonePlan,
      name: 'Phone plan',
      category: 'Utilities',
      amountCents: 4500,
      cycle: 'quarterly',
      // Exactly 30 days away: the last day that "the next 30 days" includes.
      nextChargeDate: '2025-07-15',
    }),
    makeSubscription({
      id: ids.times,
      name: 'The Times',
      category: 'News',
      amountCents: 2500,
      cycle: 'custom',
      intervalDays: 28,
      nextChargeDate: '2025-06-21',
    }),
    makeSubscription({
      id: ids.cityGym,
      name: 'City Gym',
      category: 'Fitness',
      amountCents: 3900,
      cycle: 'monthly',
      nextChargeDate: '2025-06-20',
      status: 'paused',
    }),
    makeSubscription({
      id: ids.dropbox,
      name: 'Dropbox',
      category: 'Cloud',
      amountCents: 11988,
      cycle: 'yearly',
      nextChargeDate: '2025-07-01',
      status: 'cancelled',
    }),
    makeSubscription({
      id: ids.guardian,
      name: 'The Guardian',
      category: 'News',
      amountCents: 500,
      currency: 'GBP',
      cycle: 'monthly',
      nextChargeDate: '2025-06-30',
    }),
    makeSubscription({
      id: ids.icloud,
      name: 'iCloud+',
      category: 'Cloud',
      amountCents: 299,
      cycle: 'monthly',
      // Billed on the 31st, so on the last day of shorter months.
      nextChargeDate: '2025-06-30',
      startDate: '2024-01-31',
    }),
    makeSubscription({
      id: ids.xbox,
      name: 'Xbox Game Pass',
      category: 'Gaming',
      amountCents: 1999,
      cycle: 'monthly',
      // June's charge has already been taken, so the first one still to come is in July.
      nextChargeDate: '2025-07-05',
    }),
  ];
}

/** One charge in the next 30 days: when, whose, and how much in its own currency. */
type ExpectedCharge = [date: IsoDate, name: string, amountCents: number, currency: string];

/** The figures, worked out by hand from the list above. Amounts are in cents. */
export const DASHBOARD_EXPECTED = {
  subscriptionCount: 12,
  activeCount: 10,
  /** 1799 + 1399 + 1100 + 1950 + 1083 + 1500 + 2708 + 299 + 1999 */
  monthlyCents: 13837,
  /** 21588 + 16788 + 13200 + 23400 + 12999 + 18000 + 32500 + 3588 + 23988 */
  yearlyCents: 166051,
  missingRates: ['GBP'],
  unconvertedCount: 1,

  /**
   * 15 June to 15 July, both included. The Sunday paper comes five times; the other
   * monthly plans come once, because their next charge after June's is past 15 July.
   */
  upcoming: [
    ['2025-06-15', 'Sunday paper', 450, 'USD'],
    ['2025-06-17', 'Spotify', 1000, 'EUR'],
    ['2025-06-19', 'Netflix', 1799, 'USD'],
    ['2025-06-21', 'The Times', 2500, 'USD'],
    ['2025-06-22', 'Sunday paper', 450, 'USD'],
    ['2025-06-24', 'Disney+', 1399, 'USD'],
    ['2025-06-29', 'Sunday paper', 450, 'USD'],
    ['2025-06-30', 'iCloud+', 299, 'USD'],
    ['2025-06-30', 'The Guardian', 500, 'GBP'],
    ['2025-07-05', 'Xbox Game Pass', 1999, 'USD'],
    ['2025-07-06', 'Sunday paper', 450, 'USD'],
    ['2025-07-13', 'Sunday paper', 450, 'USD'],
    ['2025-07-15', 'Phone plan', 4500, 'USD'],
  ] satisfies ExpectedCharge[] as ExpectedCharge[],
  /** 5 x 450 + 1100 (Spotify) + 1799 + 2500 + 1399 + 299 + 1999 + 4500. No Guardian. */
  upcomingTotalCents: 15846,
  upcomingMissingRates: ['GBP'],

  /** Biggest first. The amounts add up to `monthlyCents` and the shares to 100%. */
  categories: [
    { category: 'News', monthlyCents: 4658, percent: '34%' }, // 1950 + 2708
    { category: 'Streaming', monthlyCents: 3198, percent: '23%' }, // 1799 + 1399
    { category: 'Gaming', monthlyCents: 1999, percent: '14%' },
    { category: 'Utilities', monthlyCents: 1500, percent: '11%' },
    { category: 'Music', monthlyCents: 1100, percent: '8%' },
    { category: 'Software', monthlyCents: 1083, percent: '8%' },
    { category: 'Cloud', monthlyCents: 299, percent: '2%' },
  ] satisfies { category: Category; monthlyCents: number; percent: string }[],

  /**
   * Charges from 15 June 2025 to 31 May 2026, month by month.
   *
   * Every month has Netflix, Disney+, Spotify and iCloud+: 1799 + 1399 + 1100 + 299 = 4597.
   * Xbox Game Pass (1999) joins from July. The Sunday paper (450) comes on 3 Sundays in
   * what is left of June, then 4 or 5 a month. The Times (2500) comes every 28 days: once
   * a month, twice in January (the 3rd and the 31st). The phone plan (4500) falls in July,
   * October, January and April, and Microsoft 365 (12999) in August.
   */
  months: [
    { month: '2025-06-01', totalCents: 8447 }, // 4597 + 3 x 450 + 2500
    { month: '2025-07-01', totalCents: 15396 }, // 4597 + 1999 + 4 x 450 + 2500 + 4500
    { month: '2025-08-01', totalCents: 24345 }, // 4597 + 1999 + 5 x 450 + 2500 + 12999
    { month: '2025-09-01', totalCents: 10896 }, // 4597 + 1999 + 4 x 450 + 2500
    { month: '2025-10-01', totalCents: 15396 }, // 4597 + 1999 + 4 x 450 + 2500 + 4500
    { month: '2025-11-01', totalCents: 11346 }, // 4597 + 1999 + 5 x 450 + 2500
    { month: '2025-12-01', totalCents: 10896 }, // 4597 + 1999 + 4 x 450 + 2500
    { month: '2026-01-01', totalCents: 17896 }, // 4597 + 1999 + 4 x 450 + 2 x 2500 + 4500
    { month: '2026-02-01', totalCents: 10896 }, // 4597 + 1999 + 4 x 450 + 2500
    { month: '2026-03-01', totalCents: 11346 }, // 4597 + 1999 + 5 x 450 + 2500
    { month: '2026-04-01', totalCents: 15396 }, // 4597 + 1999 + 4 x 450 + 2500 + 4500
    { month: '2026-05-01', totalCents: 11346 }, // 4597 + 1999 + 5 x 450 + 2500
  ] satisfies { month: IsoDate; totalCents: number }[],
};
