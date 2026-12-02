import { addMonths, endOfMonth, startOfMonth } from 'date-fns';
import { parseIsoDate, toIsoDate, type IsoDate } from './dates';
import { normalize, type CurrencySettings } from './normalize';
import { CATEGORIES, type Category, type Subscription } from './schemas';
import { chargeInBase, chargesBetween, totalCharges, upcoming, type Charge } from './upcoming';

/** How far ahead the dashboard's list of coming charges looks. */
export const UPCOMING_DAYS = 30;
/** How many calendar months the dashboard's projection covers, the current one included. */
export const PROJECTION_MONTHS = 12;

/** What one category costs per month, and how much of all spending that is. */
export interface CategorySpend {
  category: Category;
  /** Monthly cost of the category's active subscriptions, in base-currency cents. */
  monthlyCents: number;
  /** This category's part of the total, from 0 to 1. The shares add up to 1. */
  share: number;
}

/**
 * Monthly spending per category, biggest first (equal amounts keep the order of
 * `CATEGORIES`). The figures are the per-subscription monthly costs from `normalize`, so
 * they add up to its monthly total exactly. Like that total, they leave out paused and
 * cancelled subscriptions and currencies without an exchange rate. A category that costs
 * nothing is not listed.
 */
export function spendByCategory(
  subscriptions: readonly Subscription[],
  settings: CurrencySettings,
): CategorySpend[] {
  const categoryOf = new Map(
    subscriptions.map((subscription) => [subscription.id, subscription.category]),
  );
  const { items, totals } = normalize(subscriptions, settings);

  const spend = new Map<Category, number>();
  for (const item of items) {
    const category = categoryOf.get(item.id);
    if (category === undefined || item.monthlyBaseCents === null) continue;
    spend.set(category, (spend.get(category) ?? 0) + item.monthlyBaseCents);
  }

  return CATEGORIES.map((category) => ({ category, monthlyCents: spend.get(category) ?? 0 }))
    .filter(({ monthlyCents }) => monthlyCents > 0)
    .sort((a, b) => b.monthlyCents - a.monthlyCents)
    .map((entry) => ({ ...entry, share: entry.monthlyCents / totals.monthlyCents }));
}

/** What is due to be charged in one calendar month. */
export interface MonthProjection {
  /** The first day of the month, as `YYYY-MM-01`. */
  month: IsoDate;
  /** Every charge that falls in the month, added up in base-currency cents. */
  totalCents: number;
}

/** The `YYYY-MM` part of a date: the month it falls in. */
function monthKey(date: IsoDate): string {
  return date.slice(0, 7);
}

/**
 * The charges still to come, added up per calendar month: `months` months, starting with
 * the month `today` is in. That first month only counts charges from `today` onwards, so
 * it is usually smaller than the months that follow.
 *
 * Unlike `normalize`, which spreads every plan evenly over the year, this puts each charge
 * in the month it really falls in: a yearly plan shows up once, as one tall month. Charges
 * are converted and rounded one by one, as in `totalCharges`, and a currency without an
 * exchange rate is left out.
 *
 * Throws a RangeError unless `months` is a whole number, 1 or more.
 */
export function projectMonths(
  subscriptions: readonly Subscription[],
  settings: CurrencySettings,
  today: IsoDate,
  months: number = PROJECTION_MONTHS,
): MonthProjection[] {
  if (!Number.isInteger(months) || months < 1) {
    throw new RangeError('months must be a whole number, 1 or more');
  }
  const firstMonth = startOfMonth(parseIsoDate(today));
  const projection: MonthProjection[] = [];
  const byMonth = new Map<string, MonthProjection>();
  for (let index = 0; index < months; index += 1) {
    const entry = { month: toIsoDate(addMonths(firstMonth, index)), totalCents: 0 };
    projection.push(entry);
    byMonth.set(monthKey(entry.month), entry);
  }

  const lastDay = toIsoDate(endOfMonth(addMonths(firstMonth, months - 1)));
  for (const charge of chargesBetween(subscriptions, today, lastDay)) {
    const entry = byMonth.get(monthKey(charge.date));
    const baseCents = chargeInBase(charge, settings);
    if (entry !== undefined && baseCents !== null) entry.totalCents += baseCents;
  }
  return projection;
}

/** Every figure on the dashboard, worked out in one place so the screen only displays. */
export interface DashboardSummary {
  baseCurrency: string;
  /** Every subscription there is, whatever its status. */
  subscriptionCount: number;
  /** Subscriptions that are active, including any left out of the totals for want of a rate. */
  activeCount: number;
  /** What the active subscriptions cost per month and per year, from `normalize`. */
  monthlyCents: number;
  yearlyCents: number;
  /** Currencies of active subscriptions that no figure here includes, sorted. */
  missingRates: string[];
  /** How many active subscriptions are billed in one of `missingRates`. */
  unconvertedCount: number;
  /** Every charge in the next `days` days, with its total in the base currency. */
  upcoming: {
    days: number;
    charges: Charge[];
    totalCents: number;
    /** Currencies among these charges that the total leaves out. */
    missingRates: string[];
  };
  /** Monthly spending per category. Adds up to `monthlyCents`. */
  categories: CategorySpend[];
  /** The charges still to come in each of the next twelve calendar months. */
  months: MonthProjection[];
}

/** Works out everything the dashboard shows from the subscriptions as they stand on `today`. */
export function buildDashboard(
  subscriptions: readonly Subscription[],
  settings: CurrencySettings,
  today: IsoDate,
): DashboardSummary {
  const costs = normalize(subscriptions, settings);
  const charges = upcoming(subscriptions, UPCOMING_DAYS, today);
  const upcomingTotal = totalCharges(charges, settings);

  return {
    baseCurrency: costs.baseCurrency,
    subscriptionCount: subscriptions.length,
    activeCount: costs.items.length,
    monthlyCents: costs.totals.monthlyCents,
    yearlyCents: costs.totals.yearlyCents,
    missingRates: costs.missingRates,
    unconvertedCount: costs.items.filter((item) => item.monthlyBaseCents === null).length,
    upcoming: {
      days: UPCOMING_DAYS,
      charges,
      totalCents: upcomingTotal.totalCents,
      missingRates: upcomingTotal.missingRates,
    },
    categories: spendByCategory(subscriptions, settings),
    months: projectMonths(subscriptions, settings, today, PROJECTION_MONTHS),
  };
}

/**
 * A share from 0 to 1 as a whole percentage: "34%". A share too small to round up to 1%
 * reads "<1%" rather than "0%", so that something that costs money never looks free.
 * Pass `locale` to fix the format (tests do); leave it out to follow the device.
 */
export function formatShare(share: number, locale?: string): string {
  const format = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  return share > 0 && share < 0.005 ? `<${format.format(0.01)}` : format.format(share);
}
