import { addDays } from 'date-fns';
import { parseIsoDate, toIsoDate, type IsoDate } from './dates';
import { rateToBase, type CurrencySettings } from './normalize';
import { chargeDatesBetween } from './rollForward';
import type { Category, Subscription } from './schemas';

/** One time that a subscription takes money: a single date on the calendar. */
export interface Charge {
  subscriptionId: string;
  name: string;
  category: Category;
  date: IsoDate;
  /** What is charged that day, in the subscription's own currency. */
  amountCents: number;
  currency: string;
}

const nameCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** Earliest first. On the same day: A to Z, and the id settles ties so the order is stable. */
function byDateThenName(a: Charge, b: Charge): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return (
    nameCollator.compare(a.name, b.name) ||
    (a.subscriptionId < b.subscriptionId ? -1 : a.subscriptionId > b.subscriptionId ? 1 : 0)
  );
}

/**
 * Every charge of every active subscription from `from` to `to`, both days included,
 * earliest first. A plan that is charged several times in that period appears several
 * times. Paused and cancelled subscriptions charge nothing, so they are left out.
 *
 * Each charge is priced at what the subscription costs now; a future price change cannot
 * be known. Charges are counted from each subscription's `nextChargeDate`: nothing before
 * it is listed (see `chargeDatesBetween`).
 */
export function chargesBetween(
  subscriptions: readonly Subscription[],
  from: IsoDate,
  to: IsoDate,
): Charge[] {
  const charges: Charge[] = [];
  for (const subscription of subscriptions) {
    if (subscription.status !== 'active') continue;
    for (const date of chargeDatesBetween(subscription, from, to)) {
      charges.push({
        subscriptionId: subscription.id,
        name: subscription.name,
        category: subscription.category,
        date,
        amountCents: subscription.amountCents,
        currency: subscription.currency,
      });
    }
  }
  return charges.sort(byDateThenName);
}

/**
 * Every charge due within the next `days` days: from `today` up to and including the day
 * `days` days from now. A charge due today counts, and so does one due exactly `days` days
 * away. A weekly subscription can appear several times. `upcoming(subscriptions, 0, today)`
 * is what is charged today.
 *
 * Throws a RangeError unless `days` is a whole number, 0 or more.
 */
export function upcoming(
  subscriptions: readonly Subscription[],
  days: number,
  today: IsoDate,
): Charge[] {
  if (!Number.isInteger(days) || days < 0) {
    throw new RangeError('days must be a whole number, 0 or more');
  }
  const lastDay = toIsoDate(addDays(parseIsoDate(today), days));
  return chargesBetween(subscriptions, today, lastDay);
}

/**
 * What one charge comes to in the base currency, in whole cents (halves round up), or null
 * when the settings hold no usable exchange rate for its currency.
 */
export function chargeInBase(
  charge: Pick<Charge, 'amountCents' | 'currency'>,
  settings: CurrencySettings,
): number | null {
  const rate = rateToBase(charge.currency, settings);
  return rate === null ? null : Math.round(charge.amountCents * rate);
}

export interface ChargeTotal {
  baseCurrency: string;
  /**
   * The charges added up in the base currency, in whole cents. Each charge is converted
   * and rounded on its own (see `chargeInBase`), so a list of rows adds up to its total.
   * Charges in a currency listed in `missingRates` are left out.
   */
  totalCents: number;
  /** Currencies among the charges that have no usable exchange rate, sorted. */
  missingRates: string[];
}

/** Adds charges up in the base currency. A currency without a rate is reported, never guessed. */
export function totalCharges(
  charges: readonly Pick<Charge, 'amountCents' | 'currency'>[],
  settings: CurrencySettings,
): ChargeTotal {
  let totalCents = 0;
  const missingRates = new Set<string>();
  for (const charge of charges) {
    const baseCents = chargeInBase(charge, settings);
    if (baseCents === null) missingRates.add(charge.currency);
    else totalCents += baseCents;
  }
  return {
    baseCurrency: settings.baseCurrency,
    totalCents,
    missingRates: [...missingRates].sort(),
  };
}
