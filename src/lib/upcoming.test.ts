import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_EXPECTED,
  DASHBOARD_SETTINGS,
  DASHBOARD_TODAY,
  dashboardSubscriptions,
} from '../test/dashboardFixture';
import { makeSubscription } from '../test/factories';
import { januaryOffsetMinutes, setTimeZone, TIME_ZONES } from '../test/timeZones';
import type { CurrencySettings } from './normalize';
import type { Subscription } from './schemas';
import { chargeInBase, chargesBetween, totalCharges, upcoming, type Charge } from './upcoming';

const TODAY = '2025-06-15';
const USD: CurrencySettings = { baseCurrency: 'USD', exchangeRates: {} };

/** Each charge as "date name", which is enough to see what is listed and in what order. */
const dated = (charges: readonly Charge[]) => charges.map(({ date, name }) => `${date} ${name}`);

const netflix = makeSubscription({
  name: 'Netflix',
  category: 'Streaming',
  amountCents: 1799,
  cycle: 'monthly',
  nextChargeDate: '2025-06-19',
});
const paper = makeSubscription({
  name: 'Sunday paper',
  category: 'News',
  amountCents: 450,
  cycle: 'weekly',
  nextChargeDate: '2025-06-15',
});

describe('upcoming', () => {
  it('lists a charge with everything a screen needs to show it', () => {
    expect(upcoming([netflix], 30, TODAY)).toEqual([
      {
        subscriptionId: netflix.id,
        name: 'Netflix',
        category: 'Streaming',
        date: '2025-06-19',
        amountCents: 1799,
        currency: 'USD',
      },
    ]);
  });

  it('lists a weekly subscription once for every week in the period', () => {
    expect(dated(upcoming([paper], 30, TODAY))).toEqual([
      '2025-06-15 Sunday paper',
      '2025-06-22 Sunday paper',
      '2025-06-29 Sunday paper',
      '2025-07-06 Sunday paper',
      '2025-07-13 Sunday paper',
    ]);
  });

  it('lists a short custom cycle several times too', () => {
    const vitamins = makeSubscription({
      name: 'Vitamins',
      cycle: 'custom',
      intervalDays: 10,
      nextChargeDate: '2025-06-20',
    });
    expect(dated(upcoming([vitamins], 30, TODAY))).toEqual([
      '2025-06-20 Vitamins',
      '2025-06-30 Vitamins',
      '2025-07-10 Vitamins',
    ]);
  });

  it('lists a monthly subscription twice when two of its charges fall in the period', () => {
    const due = makeSubscription({ name: 'Rent', cycle: 'monthly', nextChargeDate: TODAY });
    expect(dated(upcoming([due], 30, TODAY))).toEqual(['2025-06-15 Rent', '2025-07-15 Rent']);
    expect(dated(upcoming([due], 29, TODAY))).toEqual(['2025-06-15 Rent']);
  });

  it('counts today and the day exactly N days away, and nothing after that', () => {
    const dueOn = (name: string, nextChargeDate: string) =>
      makeSubscription({ name, cycle: 'yearly', nextChargeDate });
    const all = [
      dueOn('Day 31', '2025-07-16'),
      dueOn('Day 30', '2025-07-15'),
      dueOn('Day 29', '2025-07-14'),
      dueOn('Day 1', '2025-06-16'),
      dueOn('Day 0', '2025-06-15'),
    ];

    expect(dated(upcoming(all, 30, TODAY))).toEqual([
      '2025-06-15 Day 0',
      '2025-06-16 Day 1',
      '2025-07-14 Day 29',
      '2025-07-15 Day 30',
    ]);
    expect(dated(upcoming(all, 1, TODAY))).toEqual(['2025-06-15 Day 0', '2025-06-16 Day 1']);
    expect(dated(upcoming(all, 0, TODAY))).toEqual(['2025-06-15 Day 0']);
  });

  it('leaves out paused and cancelled subscriptions', () => {
    const paused = makeSubscription({
      name: 'Gym',
      status: 'paused',
      nextChargeDate: '2025-06-20',
    });
    const cancelled = makeSubscription({
      name: 'Dropbox',
      status: 'cancelled',
      nextChargeDate: '2025-06-21',
    });
    expect(dated(upcoming([paused, netflix, cancelled], 30, TODAY))).toEqual([
      '2025-06-19 Netflix',
    ]);
  });

  it('puts the soonest charge first, whatever order the subscriptions come in', () => {
    const spotify = makeSubscription({ name: 'Spotify', nextChargeDate: '2025-06-17' });
    expect(dated(upcoming([netflix, paper, spotify], 7, TODAY))).toEqual([
      '2025-06-15 Sunday paper',
      '2025-06-17 Spotify',
      '2025-06-19 Netflix',
      '2025-06-22 Sunday paper',
    ]);
  });

  it('orders charges on the same day by name, ignoring case and accents', () => {
    const sameDay = (name: string) => makeSubscription({ name, nextChargeDate: '2025-06-20' });
    const charges = upcoming(
      [sameDay('zoom'), sameDay('Évian'), sameDay('apple TV'), sameDay('Disney+')],
      30,
      TODAY,
    );
    expect(charges.map(({ name }) => name)).toEqual(['apple TV', 'Disney+', 'Évian', 'zoom']);
  });

  it('orders numbers in names by their value, so "Plan 9" comes before "Plan 10"', () => {
    const sameDay = (name: string) => makeSubscription({ name, nextChargeDate: '2025-06-20' });
    const charges = upcoming([sameDay('Plan 10'), sameDay('Plan 9')], 30, TODAY);
    expect(charges.map(({ name }) => name)).toEqual(['Plan 9', 'Plan 10']);
  });

  it('treats names that differ only in case or accents as the same name', () => {
    // Neither spelling is "first": the order is settled by the id alone.
    const upper = makeSubscription({ name: 'NETFLIX', nextChargeDate: '2025-06-20' });
    const lower = makeSubscription({ name: 'netflix', nextChargeDate: '2025-06-20' });
    const accent = makeSubscription({ name: 'Nétflix', nextChargeDate: '2025-06-20' });
    const names = (subscriptions: Subscription[]) =>
      upcoming(subscriptions, 30, TODAY).map(({ name }) => name);

    expect(names([accent, lower, upper])).toEqual(['NETFLIX', 'netflix', 'Nétflix']);
    expect(names([lower, upper, accent])).toEqual(['NETFLIX', 'netflix', 'Nétflix']);
  });

  it('keeps two subscriptions with the same name on the same day in a stable order', () => {
    const first = makeSubscription({ name: 'Netflix', nextChargeDate: '2025-06-20' });
    const second = makeSubscription({ name: 'Netflix', nextChargeDate: '2025-06-20' });
    const ids = (subscriptions: Subscription[]) =>
      upcoming(subscriptions, 30, TODAY).map(({ subscriptionId }) => subscriptionId);

    expect(ids([first, second])).toEqual(ids([second, first]));
    expect(ids([first, second])).toHaveLength(2);
  });

  it('is month-end safe: a plan billed on the 31st is due on the last day of February', () => {
    const plan = makeSubscription({
      name: 'Gym',
      cycle: 'monthly',
      nextChargeDate: '2025-01-31',
      startDate: '2024-01-31',
    });
    expect(dated(upcoming([plan], 60, '2025-01-31'))).toEqual([
      '2025-01-31 Gym',
      '2025-02-28 Gym',
      '2025-03-31 Gym',
    ]);
  });

  it('starts from the next real charge when a stored date has fallen behind', () => {
    const stale = makeSubscription({ name: 'Old', cycle: 'monthly', nextChargeDate: '2025-01-20' });
    expect(dated(upcoming([stale], 30, TODAY))).toEqual(['2025-06-20 Old']);
  });

  it('is empty when there are no subscriptions, or nothing is due', () => {
    const later = makeSubscription({ cycle: 'yearly', nextChargeDate: '2025-08-18' });
    expect(upcoming([], 30, TODAY)).toEqual([]);
    expect(upcoming([later], 30, TODAY)).toEqual([]);
  });

  it('does not change the list it is given', () => {
    const subscriptions = Object.freeze([netflix, paper]);
    const copy = structuredClone(subscriptions);
    upcoming(subscriptions, 30, TODAY);
    expect(subscriptions).toEqual(copy);
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'throws a RangeError when days is %s',
    (days) => {
      expect(() => upcoming([netflix], days, TODAY)).toThrow(RangeError);
    },
  );

  it('throws a RangeError when today is not a date', () => {
    expect(() => upcoming([netflix], 30, 'today')).toThrow(RangeError);
  });

  it('lists the charges of the dashboard fixture, worked out by hand', () => {
    const charges = upcoming(dashboardSubscriptions(), 30, DASHBOARD_TODAY);
    expect(
      charges.map(({ date, name, amountCents, currency }) => [date, name, amountCents, currency]),
    ).toEqual(DASHBOARD_EXPECTED.upcoming);
  });

  describe.each(TIME_ZONES)('in the %s time zone', (timeZone, offsetMinutes) => {
    it('gives the same answers as everywhere else', () => {
      setTimeZone(timeZone);
      expect(januaryOffsetMinutes()).toBe(offsetMinutes);

      expect(
        upcoming(dashboardSubscriptions(), 30, DASHBOARD_TODAY).map(({ date, name }) => [
          date,
          name,
        ]),
      ).toEqual(DASHBOARD_EXPECTED.upcoming.map(([date, name]) => [date, name]));
      // Thirty days that cross a clock change in the US (9 Mar) and in Europe (30 Mar).
      expect(
        dated(upcoming([{ ...netflix, nextChargeDate: '2025-04-02' }], 30, '2025-03-03')),
      ).toEqual(['2025-04-02 Netflix']);
      expect(
        dated(upcoming([{ ...netflix, nextChargeDate: '2025-04-03' }], 30, '2025-03-03')),
      ).toEqual([]);
    });
  });
});

describe('chargesBetween', () => {
  it('lists every charge from the first day to the last, both included', () => {
    expect(dated(chargesBetween([netflix, paper], '2025-06-19', '2025-06-29'))).toEqual([
      '2025-06-19 Netflix',
      '2025-06-22 Sunday paper',
      '2025-06-29 Sunday paper',
    ]);
  });

  it('never lists a charge before a subscription’s next charge date', () => {
    expect(dated(chargesBetween([netflix], '2025-01-01', '2025-07-31'))).toEqual([
      '2025-06-19 Netflix',
      '2025-07-19 Netflix',
    ]);
  });

  it('is empty when the period ends before it starts', () => {
    expect(chargesBetween([netflix, paper], '2025-07-01', '2025-06-01')).toEqual([]);
  });

  it('prices every charge at what the subscription costs now', () => {
    const raised = makeSubscription({
      name: 'Spotify',
      amountCents: 1199,
      cycle: 'monthly',
      nextChargeDate: '2025-06-17',
      priceHistory: [{ date: '2025-01-17', amountCents: 999 }],
    });
    expect(
      chargesBetween([raised], '2025-06-15', '2025-08-31').map(({ amountCents }) => amountCents),
    ).toEqual([1199, 1199, 1199]);
  });
});

describe('chargeInBase', () => {
  const rates: CurrencySettings = { baseCurrency: 'USD', exchangeRates: { EUR: 1.1, JPY: 0.0067 } };

  it('keeps an amount in the base currency exactly as it is', () => {
    expect(chargeInBase({ amountCents: 1799, currency: 'USD' }, rates)).toBe(1799);
  });

  it('converts with the rate entered for the currency, rounding halves up', () => {
    expect(chargeInBase({ amountCents: 1000, currency: 'EUR' }, rates)).toBe(1100);
    expect(chargeInBase({ amountCents: 999, currency: 'EUR' }, rates)).toBe(1099); // 1098.9
    expect(chargeInBase({ amountCents: 1001, currency: 'EUR' }, rates)).toBe(1101); // 1101.1
    expect(chargeInBase({ amountCents: 150000, currency: 'JPY' }, rates)).toBe(1005);
    expect(
      chargeInBase(
        { amountCents: 5, currency: 'EUR' },
        { baseCurrency: 'USD', exchangeRates: { EUR: 0.5 } },
      ),
    ).toBe(3); // 2.5
  });

  it('is null when there is no usable rate, rather than a guess', () => {
    expect(chargeInBase({ amountCents: 500, currency: 'GBP' }, rates)).toBeNull();
    expect(chargeInBase({ amountCents: 500, currency: 'EUR' }, USD)).toBeNull();
  });
});

describe('totalCharges', () => {
  const rates: CurrencySettings = { baseCurrency: 'USD', exchangeRates: { EUR: 1.1 } };
  const charge = (amountCents: number, currency = 'USD') => ({ amountCents, currency });

  it('adds up charges in the base currency', () => {
    expect(totalCharges([charge(1799), charge(450), charge(450)], USD)).toEqual({
      baseCurrency: 'USD',
      totalCents: 2699,
      missingRates: [],
    });
  });

  it('is zero for no charges', () => {
    expect(totalCharges([], USD)).toEqual({ baseCurrency: 'USD', totalCents: 0, missingRates: [] });
  });

  it('converts other currencies before adding them', () => {
    expect(totalCharges([charge(1799), charge(1000, 'EUR')], rates).totalCents).toBe(2899);
  });

  it('rounds each charge on its own, so the rows of a list add up to its total', () => {
    // Three charges of 1.5 cents each: 2 + 2 + 2, not round(4.5) = 5.
    const half: CurrencySettings = { baseCurrency: 'USD', exchangeRates: { EUR: 0.5 } };
    const charges = [charge(3, 'EUR'), charge(3, 'EUR'), charge(3, 'EUR')];

    expect(totalCharges(charges, half).totalCents).toBe(6);
    expect(charges.map((each) => chargeInBase(each, half))).toEqual([2, 2, 2]);
  });

  it('leaves out a currency without a rate and reports it, once, in order', () => {
    const charges = [
      charge(1799),
      charge(500, 'GBP'),
      charge(700, 'CAD'),
      charge(500, 'GBP'),
      charge(1000, 'EUR'),
    ];
    expect(totalCharges(charges, rates)).toEqual({
      baseCurrency: 'USD',
      totalCents: 2899,
      missingRates: ['CAD', 'GBP'],
    });
  });

  it('adds up the next 30 days of the dashboard fixture, worked out by hand', () => {
    const charges = upcoming(dashboardSubscriptions(), 30, DASHBOARD_TODAY);
    expect(totalCharges(charges, DASHBOARD_SETTINGS)).toEqual({
      baseCurrency: 'USD',
      totalCents: DASHBOARD_EXPECTED.upcomingTotalCents,
      missingRates: DASHBOARD_EXPECTED.upcomingMissingRates,
    });
  });
});
