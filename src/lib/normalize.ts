import type { Cycle, Settings, Subscription } from './schemas';

/** The parts of a subscription that decide what it costs. */
export interface Billing {
  amountCents: number;
  cycle: Cycle;
  /** Days between charges. Required when `cycle` is "custom", ignored otherwise. */
  intervalDays?: number | undefined;
}

/** The parts of the settings needed to convert money into the base currency. */
export type CurrencySettings = Pick<Settings, 'baseCurrency' | 'exchangeRates'>;

/** What one subscription costs per month and per year. All amounts are whole cents. */
export interface NormalizedCost {
  id: string;
  /** The currency the subscription is billed in. */
  currency: string;
  /** Cost in the subscription's own currency. */
  monthlyCents: number;
  yearlyCents: number;
  /** Cost in the base currency, or null when no exchange rate is known for `currency`. */
  monthlyBaseCents: number | null;
  yearlyBaseCents: number | null;
}

export interface NormalizedCosts {
  baseCurrency: string;
  /** One entry per active subscription, in the order given. */
  items: NormalizedCost[];
  /**
   * Totals in the base currency, in whole cents. Each total is the sum of the rounded
   * per-subscription figures in `items`, so a list of rows always adds up to its total.
   * Subscriptions listed in `missingRates` are left out.
   */
  totals: { monthlyCents: number; yearlyCents: number };
  /** Currencies of active subscriptions that have no usable exchange rate, sorted. */
  missingRates: string[];
}

const MONTHS_PER_YEAR = 12;
const WEEKS_PER_YEAR = 52;
const DAYS_PER_WEEK = 7;
const DAYS_PER_YEAR = 365;

type BillingCycle = Pick<Billing, 'cycle' | 'intervalDays'>;

/** Charges per year as a fraction, so money is multiplied before it is divided. */
function yearlyFrequency(billing: BillingCycle): { charges: number; per: number } {
  switch (billing.cycle) {
    case 'weekly':
      return { charges: WEEKS_PER_YEAR, per: 1 };
    case 'monthly':
      return { charges: MONTHS_PER_YEAR, per: 1 };
    case 'quarterly':
      return { charges: 4, per: 1 };
    case 'yearly':
      return { charges: 1, per: 1 };
    case 'custom': {
      const { intervalDays } = billing;
      if (intervalDays === undefined || !Number.isInteger(intervalDays) || intervalDays < 1) {
        throw new RangeError('A custom cycle needs intervalDays to be a whole number, 1 or more');
      }
      // Whole weeks follow the 52-weeks-a-year convention, so "every 7 days" costs the same
      // as "weekly" and "every 14 days" is 26 charges a year. Anything else uses 365 days.
      const daysPerYear =
        intervalDays % DAYS_PER_WEEK === 0 ? WEEKS_PER_YEAR * DAYS_PER_WEEK : DAYS_PER_YEAR;
      return { charges: daysPerYear, per: intervalDays };
    }
  }
}

/**
 * How many times a year a billing cycle charges: weekly 52, monthly 12, quarterly 4,
 * yearly 1. A custom cycle charges 365 / intervalDays times, except that whole weeks count
 * as weeks (every 14 days is 26 times a year, every 28 days is 13).
 */
export function chargesPerYear(billing: BillingCycle): number {
  const { charges, per } = yearlyFrequency(billing);
  return charges / per;
}

/**
 * What one unit of `currency` is worth in the base currency, or null when the settings
 * hold no usable rate for it. The base currency itself is always worth exactly 1.
 */
export function rateToBase(currency: string, settings: CurrencySettings): number | null {
  if (currency === settings.baseCurrency) return 1;
  const rate: unknown = settings.exchangeRates[currency];
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : null;
}

/**
 * Monthly and yearly cost of one subscription, in its own currency and in the base
 * currency. Works for any status: use it to show what a paused plan would cost.
 * Each figure is rounded to whole cents once, at the very end (halves round up).
 */
export function normalizeSubscription(
  subscription: Pick<Subscription, 'id' | 'currency'> & Billing,
  settings: CurrencySettings,
): NormalizedCost {
  const { charges, per } = yearlyFrequency(subscription);
  const yearly = (subscription.amountCents * charges) / per;
  const monthly = (subscription.amountCents * charges) / (per * MONTHS_PER_YEAR);
  const rate = rateToBase(subscription.currency, settings);
  return {
    id: subscription.id,
    currency: subscription.currency,
    monthlyCents: Math.round(monthly),
    yearlyCents: Math.round(yearly),
    monthlyBaseCents: rate === null ? null : Math.round(monthly * rate),
    yearlyBaseCents: rate === null ? null : Math.round(yearly * rate),
  };
}

/**
 * Monthly and yearly cost of every active subscription, plus totals in the base currency.
 * Paused and cancelled subscriptions are left out entirely. A subscription in a currency
 * with no exchange rate keeps its own-currency figures, gets null base figures, is left out
 * of the totals and has its currency reported in `missingRates` so the UI can say so.
 */
export function normalize(
  subscriptions: readonly Subscription[],
  settings: CurrencySettings,
): NormalizedCosts {
  const items = subscriptions
    .filter((subscription) => subscription.status === 'active')
    .map((subscription) => normalizeSubscription(subscription, settings));

  const totals = { monthlyCents: 0, yearlyCents: 0 };
  const missingRates = new Set<string>();
  for (const item of items) {
    if (item.monthlyBaseCents === null || item.yearlyBaseCents === null) {
      missingRates.add(item.currency);
    } else {
      totals.monthlyCents += item.monthlyBaseCents;
      totals.yearlyCents += item.yearlyBaseCents;
    }
  }

  return {
    baseCurrency: settings.baseCurrency,
    items,
    totals,
    missingRates: [...missingRates].sort(),
  };
}
