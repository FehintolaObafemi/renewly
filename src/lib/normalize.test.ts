import { describe, expect, it } from 'vitest';
import { makeSubscription } from '../test/factories';
import {
  chargesPerYear,
  normalize,
  normalizeSubscription,
  rateToBase,
  type Billing,
  type CurrencySettings,
} from './normalize';
import type { Subscription } from './schemas';

const USD: CurrencySettings = { baseCurrency: 'USD', exchangeRates: {} };
const USD_WITH_RATES: CurrencySettings = {
  baseCurrency: 'USD',
  exchangeRates: { EUR: 1.1, GBP: 1.25, JPY: 0.0067, CHF: 2.3 },
};

/** Monthly and yearly cost in the subscription's own currency, as [monthly, yearly]. */
function cost(billing: Billing): [number, number] {
  const result = normalizeSubscription({ id: 'x', currency: 'USD', ...billing }, USD);
  return [result.monthlyCents, result.yearlyCents];
}

describe('chargesPerYear', () => {
  it.each([
    ['weekly', 52],
    ['monthly', 12],
    ['quarterly', 4],
    ['yearly', 1],
  ] as const)('counts %s as %i charges a year', (cycle, expected) => {
    expect(chargesPerYear({ cycle })).toBe(expected);
  });

  it.each([
    [1, 365],
    [10, 36.5],
    [30, 365 / 30],
    [73, 5],
    [365, 1],
    [730, 0.5],
  ])('counts a custom cycle of %i days against a 365-day year', (intervalDays, expected) => {
    expect(chargesPerYear({ cycle: 'custom', intervalDays })).toBeCloseTo(expected, 12);
  });

  it.each([
    [7, 52],
    [14, 26],
    [28, 13],
    [91, 4],
  ])('counts a custom cycle of %i days in whole weeks', (intervalDays, expected) => {
    expect(chargesPerYear({ cycle: 'custom', intervalDays })).toBe(expected);
  });

  it('ignores intervalDays unless the cycle is custom', () => {
    expect(chargesPerYear({ cycle: 'monthly', intervalDays: 10 })).toBe(12);
  });

  it.each([undefined, 0, -30, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'throws a RangeError for a custom cycle with intervalDays %s',
    (intervalDays) => {
      expect(() => chargesPerYear({ cycle: 'custom', intervalDays })).toThrow(RangeError);
    },
  );
});

describe('rateToBase', () => {
  it('is exactly 1 for the base currency, whatever the table says', () => {
    expect(rateToBase('USD', USD)).toBe(1);
    expect(rateToBase('USD', { baseCurrency: 'USD', exchangeRates: { USD: 5 } })).toBe(1);
  });

  it('reads the rate entered for another currency', () => {
    expect(rateToBase('EUR', USD_WITH_RATES)).toBe(1.1);
    expect(rateToBase('JPY', USD_WITH_RATES)).toBe(0.0067);
  });

  it('is null when no rate has been entered', () => {
    expect(rateToBase('CAD', USD_WITH_RATES)).toBeNull();
    expect(rateToBase('EUR', USD)).toBeNull();
  });

  it.each([0, -1.1, Number.NaN, Number.POSITIVE_INFINITY])(
    'is null for the unusable rate %s',
    (rate) => {
      expect(rateToBase('EUR', { baseCurrency: 'USD', exchangeRates: { EUR: rate } })).toBeNull();
    },
  );

  it('is not fooled by names that every object inherits', () => {
    expect(rateToBase('constructor', USD)).toBeNull();
    expect(rateToBase('toString', USD)).toBeNull();
  });
});

describe('normalizeSubscription', () => {
  describe('cost per cycle', () => {
    it.each([
      ['monthly', 1599, 1599, 19188],
      ['monthly', 999, 999, 11988],
      ['yearly', 9900, 825, 9900],
      ['yearly', 10000, 833, 10000],
      ['yearly', 10006, 834, 10006],
      ['quarterly', 3000, 1000, 12000],
      ['quarterly', 1000, 333, 4000],
      ['weekly', 1000, 4333, 52000],
      ['weekly', 999, 4329, 51948],
    ] as const)('%s at %i cents is %i a month and %i a year', (cycle, amountCents, m, y) => {
      expect(cost({ cycle, amountCents })).toEqual([m, y]);
    });

    it.each([
      [30, 1000, 1014, 12167],
      [10, 250, 760, 9125],
      [365, 1000, 83, 1000],
      [730, 3000, 125, 1500],
      [1, 100, 3042, 36500],
      [7, 1000, 4333, 52000],
      [14, 1000, 2167, 26000],
      [28, 1000, 1083, 13000],
    ])(
      'every %i days at %i cents is %i a month and %i a year',
      (intervalDays, amountCents, m, y) => {
        expect(cost({ cycle: 'custom', intervalDays, amountCents })).toEqual([m, y]);
      },
    );

    it('costs the same for "every 7 days" as for "weekly"', () => {
      for (const amountCents of [1, 99, 250, 999, 1250, 123456]) {
        expect(cost({ cycle: 'custom', intervalDays: 7, amountCents })).toEqual(
          cost({ cycle: 'weekly', amountCents }),
        );
      }
    });

    it('keeps a monthly amount exactly as entered', () => {
      for (const amountCents of [1, 7, 333, 999, 1099, 4999, 99999]) {
        expect(cost({ cycle: 'monthly', amountCents })).toEqual([amountCents, amountCents * 12]);
      }
    });

    it('is zero for a free plan', () => {
      expect(cost({ cycle: 'weekly', amountCents: 0 })).toEqual([0, 0]);
    });

    it('throws a RangeError for a custom cycle without a usable intervalDays', () => {
      expect(() => cost({ cycle: 'custom', amountCents: 1000 })).toThrow(RangeError);
      expect(() => cost({ cycle: 'custom', amountCents: 1000, intervalDays: 0 })).toThrow(
        RangeError,
      );
    });
  });

  describe('rounding', () => {
    it.each([
      [5, 0],
      [6, 1],
      [17, 1],
      [18, 2],
      [30, 3],
    ])('rounds a yearly %i cents to %i a month, halves going up', (amountCents, monthly) => {
      expect(cost({ cycle: 'yearly', amountCents })[0]).toBe(monthly);
    });

    it('works the monthly figure out from the exact yearly cost, not the rounded one', () => {
      // 28 cents every 1825 days is 5.6 a year, so 0.47 a month. Rounding the year to 6
      // first would make the month 0.50 and show 1 cent instead of 0.
      expect(cost({ cycle: 'custom', intervalDays: 1825, amountCents: 28 })).toEqual([0, 6]);
    });

    it('always returns whole cents', () => {
      const cycles = [
        { cycle: 'weekly' },
        { cycle: 'quarterly' },
        { cycle: 'yearly' },
        { cycle: 'custom', intervalDays: 30 },
        { cycle: 'custom', intervalDays: 11 },
      ] as const;
      for (const cycle of cycles) {
        for (const amountCents of [1, 99, 101, 999, 1001, 12345]) {
          const result = normalizeSubscription(
            { id: 'x', currency: 'EUR', amountCents, ...cycle },
            USD_WITH_RATES,
          );
          for (const figure of [
            result.monthlyCents,
            result.yearlyCents,
            result.monthlyBaseCents,
            result.yearlyBaseCents,
          ]) {
            expect(Number.isInteger(figure)).toBe(true);
          }
        }
      }
    });
  });

  describe('base currency', () => {
    it('passes a base-currency subscription straight through', () => {
      const netflix = makeSubscription({ amountCents: 1549, cycle: 'monthly', currency: 'USD' });
      expect(normalizeSubscription(netflix, USD_WITH_RATES)).toEqual({
        id: netflix.id,
        currency: 'USD',
        monthlyCents: 1549,
        yearlyCents: 18588,
        monthlyBaseCents: 1549,
        yearlyBaseCents: 18588,
      });
    });

    it('converts with the rate entered for the currency', () => {
      const eur = makeSubscription({ amountCents: 1000, cycle: 'monthly', currency: 'EUR' });
      expect(normalizeSubscription(eur, USD_WITH_RATES)).toMatchObject({
        currency: 'EUR',
        monthlyCents: 1000,
        yearlyCents: 12000,
        monthlyBaseCents: 1100,
        yearlyBaseCents: 13200,
      });

      const gbp = makeSubscription({ amountCents: 9999, cycle: 'yearly', currency: 'GBP' });
      expect(normalizeSubscription(gbp, USD_WITH_RATES)).toMatchObject({
        monthlyCents: 833,
        yearlyCents: 9999,
        monthlyBaseCents: 1042,
        yearlyBaseCents: 12499,
      });
    });

    it('treats every currency as hundredths, including ones without minor units', () => {
      // ¥1,500 a month is stored as 150000 and is worth $10.05 at 0.0067.
      const yen = makeSubscription({ amountCents: 150000, cycle: 'monthly', currency: 'JPY' });
      expect(normalizeSubscription(yen, USD_WITH_RATES)).toMatchObject({
        monthlyBaseCents: 1005,
        yearlyBaseCents: 12060,
      });
    });

    it('rounds once, after converting, not before', () => {
      // 100 a year is 8.33 a month; at 2.3 that is 19.17, whereas 8 x 2.3 would give 18.
      const chf = makeSubscription({ amountCents: 100, cycle: 'yearly', currency: 'CHF' });
      expect(normalizeSubscription(chf, USD_WITH_RATES)).toMatchObject({
        monthlyCents: 8,
        monthlyBaseCents: 19,
        yearlyBaseCents: 230,
      });
    });

    it('works with a base currency other than USD', () => {
      const settings: CurrencySettings = { baseCurrency: 'EUR', exchangeRates: { USD: 0.9 } };
      const usd = makeSubscription({ amountCents: 1000, cycle: 'monthly', currency: 'USD' });
      const eur = makeSubscription({ amountCents: 500, cycle: 'monthly', currency: 'EUR' });
      expect(normalizeSubscription(usd, settings)).toMatchObject({
        monthlyBaseCents: 900,
        yearlyBaseCents: 10800,
      });
      expect(normalizeSubscription(eur, settings)).toMatchObject({
        monthlyBaseCents: 500,
        yearlyBaseCents: 6000,
      });
    });

    it('returns null base figures when the currency has no rate', () => {
      const cad = makeSubscription({ amountCents: 1000, cycle: 'monthly', currency: 'CAD' });
      expect(normalizeSubscription(cad, USD_WITH_RATES)).toEqual({
        id: cad.id,
        currency: 'CAD',
        monthlyCents: 1000,
        yearlyCents: 12000,
        monthlyBaseCents: null,
        yearlyBaseCents: null,
      });
    });
  });

  it('prices a subscription whatever its status', () => {
    const paused = makeSubscription({ amountCents: 1200, cycle: 'yearly', status: 'paused' });
    expect(normalizeSubscription(paused, USD)).toMatchObject({
      monthlyCents: 100,
      yearlyCents: 1200,
    });
  });
});

describe('normalize', () => {
  it('returns zero totals when there are no subscriptions', () => {
    expect(normalize([], USD)).toEqual({
      baseCurrency: 'USD',
      items: [],
      totals: { monthlyCents: 0, yearlyCents: 0 },
      missingRates: [],
    });
  });

  it('adds up a realistic set of subscriptions', () => {
    const subscriptions = [
      makeSubscription({ name: 'Netflix', amountCents: 1549, cycle: 'monthly' }),
      makeSubscription({ name: 'Spotify', amountCents: 1199, cycle: 'monthly' }),
      makeSubscription({ name: 'iCloud+', amountCents: 299, cycle: 'monthly' }),
      makeSubscription({ name: 'Amazon Prime', amountCents: 13900, cycle: 'yearly' }),
      makeSubscription({ name: 'Climbing gym', amountCents: 1250, cycle: 'weekly' }),
      makeSubscription({ name: 'Domain', amountCents: 3000, cycle: 'custom', intervalDays: 730 }),
    ];
    const result = normalize(subscriptions, USD);

    expect(result.items.map((item) => [item.monthlyBaseCents, item.yearlyBaseCents])).toEqual([
      [1549, 18588],
      [1199, 14388],
      [299, 3588],
      [1158, 13900],
      [5417, 65000],
      [125, 1500],
    ]);
    expect(result.totals).toEqual({ monthlyCents: 9747, yearlyCents: 116964 });
    expect(result.missingRates).toEqual([]);
  });

  it('leaves paused and cancelled subscriptions out of the items and the totals', () => {
    const active = makeSubscription({ amountCents: 1000, cycle: 'monthly', status: 'active' });
    const paused = makeSubscription({ amountCents: 5000, cycle: 'monthly', status: 'paused' });
    const cancelled = makeSubscription({
      amountCents: 99900,
      cycle: 'yearly',
      status: 'cancelled',
    });
    const result = normalize([paused, active, cancelled], USD);

    expect(result.items.map((item) => item.id)).toEqual([active.id]);
    expect(result.totals).toEqual({ monthlyCents: 1000, yearlyCents: 12000 });
  });

  it('is all zeros when nothing is active', () => {
    const result = normalize(
      [makeSubscription({ status: 'paused' }), makeSubscription({ status: 'cancelled' })],
      USD,
    );
    expect(result.items).toEqual([]);
    expect(result.totals).toEqual({ monthlyCents: 0, yearlyCents: 0 });
  });

  it('keeps the items in the order the subscriptions were given', () => {
    const subscriptions = [
      makeSubscription({ name: 'C' }),
      makeSubscription({ name: 'A', status: 'paused' }),
      makeSubscription({ name: 'B' }),
    ];
    const [first, , third] = subscriptions;
    expect(normalize(subscriptions, USD).items.map((item) => item.id)).toEqual([
      first?.id,
      third?.id,
    ]);
  });

  it('totals the rounded rows, so a list always adds up to its total', () => {
    // Three plans at 100.00 a year are 8.33 a month each: the rows show 8.33 x 3 = 24.99,
    // and so does the total, even though 300.00 / 12 is 25.00.
    const subscriptions = [1, 2, 3].map(() =>
      makeSubscription({ amountCents: 10000, cycle: 'yearly' }),
    );
    const result = normalize(subscriptions, USD);

    expect(result.items.map((item) => item.monthlyBaseCents)).toEqual([833, 833, 833]);
    expect(result.totals).toEqual({ monthlyCents: 2499, yearlyCents: 30000 });
  });

  it('converts every currency into the base currency before adding up', () => {
    const result = normalize(
      [
        makeSubscription({ amountCents: 1599, cycle: 'monthly', currency: 'USD' }),
        makeSubscription({ amountCents: 1000, cycle: 'monthly', currency: 'EUR' }),
        makeSubscription({ amountCents: 9999, cycle: 'yearly', currency: 'GBP' }),
      ],
      USD_WITH_RATES,
    );

    expect(result.baseCurrency).toBe('USD');
    expect(result.items.map((item) => item.monthlyBaseCents)).toEqual([1599, 1100, 1042]);
    expect(result.items.map((item) => item.yearlyBaseCents)).toEqual([19188, 13200, 12499]);
    expect(result.totals).toEqual({ monthlyCents: 3741, yearlyCents: 44887 });
    expect(result.missingRates).toEqual([]);
  });

  it('reports currencies without a rate and keeps them out of the totals', () => {
    const usd = makeSubscription({ amountCents: 1000, cycle: 'monthly', currency: 'USD' });
    const sek = makeSubscription({ amountCents: 98000, cycle: 'monthly', currency: 'SEK' });
    const cad1 = makeSubscription({ amountCents: 1299, cycle: 'monthly', currency: 'CAD' });
    const cad2 = makeSubscription({ amountCents: 4900, cycle: 'yearly', currency: 'CAD' });
    const result = normalize([usd, sek, cad1, cad2], USD_WITH_RATES);

    expect(result.missingRates).toEqual(['CAD', 'SEK']);
    expect(result.totals).toEqual({ monthlyCents: 1000, yearlyCents: 12000 });
    expect(result.items).toHaveLength(4);
    expect(result.items[2]).toEqual({
      id: cad1.id,
      currency: 'CAD',
      monthlyCents: 1299,
      yearlyCents: 15588,
      monthlyBaseCents: null,
      yearlyBaseCents: null,
    });
  });

  it('does not report a missing rate for a currency only paused plans use', () => {
    const result = normalize(
      [makeSubscription({ currency: 'CAD', status: 'paused' }), makeSubscription()],
      USD,
    );
    expect(result.missingRates).toEqual([]);
  });

  it('follows the base currency in the settings', () => {
    const subscriptions = [
      makeSubscription({ amountCents: 1000, cycle: 'monthly', currency: 'USD' }),
      makeSubscription({ amountCents: 500, cycle: 'monthly', currency: 'EUR' }),
    ];
    const result = normalize(subscriptions, { baseCurrency: 'EUR', exchangeRates: { USD: 0.9 } });

    expect(result.baseCurrency).toBe('EUR');
    expect(result.totals).toEqual({ monthlyCents: 1400, yearlyCents: 16800 });
  });

  it('stays exact with very large amounts', () => {
    const big = makeSubscription({ amountCents: 123_456_789_00, cycle: 'weekly' });
    expect(normalize([big, big], USD).totals).toEqual({
      monthlyCents: 2 * 53_497_941_900,
      yearlyCents: 2 * 641_975_302_800,
    });
  });

  it('does not change the subscriptions or the settings it is given', () => {
    const subscriptions = [
      makeSubscription({ currency: 'EUR' }),
      makeSubscription({ status: 'paused' }),
    ];
    const settings: CurrencySettings = { baseCurrency: 'USD', exchangeRates: { EUR: 1.1 } };
    const before = structuredClone({ subscriptions, settings });

    Object.freeze(subscriptions);
    subscriptions.forEach((subscription) => Object.freeze(subscription));
    Object.freeze(settings);
    Object.freeze(settings.exchangeRates);
    normalize(subscriptions, settings);

    expect({ subscriptions, settings }).toEqual(before);
  });

  it('throws a RangeError for an active custom plan that has lost its intervalDays', () => {
    const broken = { ...makeSubscription(), cycle: 'custom' } as Subscription;
    expect(() => normalize([broken], USD)).toThrow(RangeError);
  });
});
