import { describe, expect, it } from 'vitest';
import { makeSubscription } from '../test/factories';
import type { CurrencySettings } from './normalize';
import { CATEGORIES, type Subscription } from './schemas';
import {
  DEFAULT_FILTERS,
  filterSubscriptions,
  isCategory,
  isFiltered,
  isSortOption,
  matchesSearch,
  selectSubscriptions,
  SORT_LABELS,
  SORT_OPTIONS,
  sortSubscriptions,
} from './subscriptionList';

const USD: CurrencySettings = { baseCurrency: 'USD', exchangeRates: {} };
const names = (subscriptions: Subscription[]) => subscriptions.map(({ name }) => name);

describe('sort options', () => {
  it('are next charge, cost and name, as the spec lists them', () => {
    expect(SORT_OPTIONS).toEqual(['nextCharge', 'cost', 'name']);
    expect(SORT_OPTIONS.map((option) => SORT_LABELS[option])).toEqual([
      'Next charge',
      'Cost',
      'Name',
    ]);
  });

  it('start with the soonest charge, every category and no search', () => {
    expect(DEFAULT_FILTERS).toEqual({ query: '', category: null, sort: 'nextCharge' });
  });
});

describe('isCategory and isSortOption', () => {
  it('recognise the real values', () => {
    expect(CATEGORIES.every(isCategory)).toBe(true);
    expect(SORT_OPTIONS.every(isSortOption)).toBe(true);
  });

  it.each(['', 'streaming', 'Food', 'all', null, undefined, 3])('reject %j', (value) => {
    expect(isCategory(value)).toBe(false);
    expect(isSortOption(value)).toBe(false);
  });
});

describe('matchesSearch', () => {
  const netflix = makeSubscription({
    name: 'Netflix Premium',
    category: 'Streaming',
    paymentLabel: 'Visa ending 4242',
    notes: 'Shared with Dana',
  });

  it.each(['', '   '])('matches everything for the empty search "%s"', (query) => {
    expect(matchesSearch(netflix, query)).toBe(true);
  });

  it.each([
    ['part of the name', 'netfl'],
    ['the name in capitals', 'NETFLIX'],
    ['a later word of the name', 'premium'],
    ['the category', 'streaming'],
    ['the payment label', 'visa'],
    ['digits from the payment label', '4242'],
    ['the notes', 'dana'],
    ['words from different fields', 'premium visa'],
    ['words in any order', 'dana netflix'],
    ['words with extra spaces', '  netflix   visa  '],
  ])('finds a subscription by %s', (_label, query) => {
    expect(matchesSearch(netflix, query)).toBe(true);
  });

  it.each([
    ['something else', 'spotify'],
    ['one word that matches and one that does not', 'netflix mastercard'],
    ['letters that only match across two fields', 'premiumstreaming'],
  ])('does not match %s', (_label, query) => {
    expect(matchesSearch(netflix, query)).toBe(false);
  });

  it('ignores accents on either side', () => {
    const pokemon = makeSubscription({ name: 'Pokémon HOME' });
    expect(matchesSearch(pokemon, 'pokemon')).toBe(true);
    expect(matchesSearch(pokemon, 'POKÉMON')).toBe(true);
    expect(matchesSearch(makeSubscription({ name: 'Cafe Zeit' }), 'café')).toBe(true);
  });

  it('does not search amounts, dates or links', () => {
    const plain = makeSubscription({
      name: 'Gym',
      amountCents: 4242,
      nextChargeDate: '2025-07-01',
      cancelUrl: 'https://example.com/cancel',
    });
    expect(matchesSearch(plain, '42')).toBe(false);
    expect(matchesSearch(plain, '2025')).toBe(false);
    expect(matchesSearch(plain, 'example')).toBe(false);
  });
});

describe('filterSubscriptions', () => {
  const netflix = makeSubscription({ name: 'Netflix', category: 'Streaming' });
  const disney = makeSubscription({ name: 'Disney+', category: 'Streaming' });
  const spotify = makeSubscription({ name: 'Spotify', category: 'Music' });
  const gym = makeSubscription({ name: 'City Gym', category: 'Fitness', status: 'paused' });
  const all = [netflix, disney, spotify, gym];

  it('keeps everything when nothing is being filtered', () => {
    expect(filterSubscriptions(all, { query: '', category: null })).toEqual(all);
  });

  it('keeps only the chosen category', () => {
    expect(names(filterSubscriptions(all, { query: '', category: 'Streaming' }))).toEqual([
      'Netflix',
      'Disney+',
    ]);
    expect(filterSubscriptions(all, { query: '', category: 'Insurance' })).toEqual([]);
  });

  it('keeps only what the search finds', () => {
    expect(names(filterSubscriptions(all, { query: 'y', category: null }))).toEqual([
      'Disney+',
      'Spotify',
      'City Gym',
    ]);
  });

  it('applies the category and the search together', () => {
    expect(names(filterSubscriptions(all, { query: 'n', category: 'Streaming' }))).toEqual([
      'Netflix',
      'Disney+',
    ]);
    expect(filterSubscriptions(all, { query: 'spotify', category: 'Streaming' })).toEqual([]);
  });

  it('includes paused and cancelled subscriptions', () => {
    expect(names(filterSubscriptions(all, { query: 'gym', category: null }))).toEqual(['City Gym']);
  });

  it('does not change the list it is given', () => {
    const before = [...all];
    filterSubscriptions(all, { query: 'net', category: 'Streaming' });
    expect(all).toEqual(before);
  });
});

describe('sortSubscriptions', () => {
  describe('by name', () => {
    it('goes from A to Z, ignoring case and accents', () => {
      const list = ['spotify', 'Netflix', 'Äpfel Abo', 'apple Music', 'Zoom', 'adobe'].map((name) =>
        makeSubscription({ name }),
      );
      expect(names(sortSubscriptions(list, 'name', USD))).toEqual([
        'adobe',
        'Äpfel Abo',
        'apple Music',
        'Netflix',
        'spotify',
        'Zoom',
      ]);
    });

    it('puts numbers in counting order', () => {
      const list = ['Plan 10', 'Plan 2', 'Plan 1'].map((name) => makeSubscription({ name }));
      expect(names(sortSubscriptions(list, 'name', USD))).toEqual(['Plan 1', 'Plan 2', 'Plan 10']);
    });

    it('mixes every status together', () => {
      const list = [
        makeSubscription({ name: 'C', status: 'active' }),
        makeSubscription({ name: 'A', status: 'cancelled' }),
        makeSubscription({ name: 'B', status: 'paused' }),
      ];
      expect(names(sortSubscriptions(list, 'name', USD))).toEqual(['A', 'B', 'C']);
    });

    it('keeps two subscriptions with the same name in a fixed order', () => {
      const first = makeSubscription({ name: 'Netflix' });
      const second = makeSubscription({ name: 'Netflix' });
      expect(sortSubscriptions([second, first], 'name', USD)).toEqual([first, second]);
      expect(sortSubscriptions([first, second], 'name', USD)).toEqual([first, second]);
    });
  });

  describe('by next charge', () => {
    it('puts the soonest charge first', () => {
      const list = [
        makeSubscription({ name: 'Later', nextChargeDate: '2025-08-01' }),
        makeSubscription({ name: 'Soonest', nextChargeDate: '2025-06-16' }),
        makeSubscription({ name: 'Next year', nextChargeDate: '2026-01-05' }),
        makeSubscription({ name: 'Soon', nextChargeDate: '2025-06-30' }),
      ];
      expect(names(sortSubscriptions(list, 'nextCharge', USD))).toEqual([
        'Soonest',
        'Soon',
        'Later',
        'Next year',
      ]);
    });

    it('orders charges on the same day by name', () => {
      const list = ['b', 'C', 'a'].map((name) =>
        makeSubscription({ name, nextChargeDate: '2025-07-01' }),
      );
      expect(names(sortSubscriptions(list, 'nextCharge', USD))).toEqual(['a', 'b', 'C']);
    });

    it('puts paused and cancelled subscriptions last, by name, whatever their date', () => {
      const list = [
        makeSubscription({ name: 'Paused Z', status: 'paused', nextChargeDate: '2025-01-01' }),
        makeSubscription({ name: 'Active', nextChargeDate: '2025-12-01' }),
        makeSubscription({ name: 'Cancelled', status: 'cancelled', nextChargeDate: '2024-01-01' }),
        makeSubscription({ name: 'Paused A', status: 'paused', nextChargeDate: '2025-09-09' }),
      ];
      expect(names(sortSubscriptions(list, 'nextCharge', USD))).toEqual([
        'Active',
        'Cancelled',
        'Paused A',
        'Paused Z',
      ]);
    });
  });

  describe('by cost', () => {
    it('puts the most expensive per month first, whatever the billing cycle', () => {
      const list = [
        makeSubscription({ name: 'Monthly 15', amountCents: 1500, cycle: 'monthly' }),
        makeSubscription({ name: 'Yearly 120', amountCents: 12000, cycle: 'yearly' }), // 10 a month
        makeSubscription({ name: 'Weekly 5', amountCents: 500, cycle: 'weekly' }), // 21.67 a month
        makeSubscription({ name: 'Quarterly 60', amountCents: 6000, cycle: 'quarterly' }), // 20
        makeSubscription({
          name: 'Every 28 days 25',
          amountCents: 2500,
          cycle: 'custom',
          intervalDays: 28,
        }), // 27.08 a month
      ];
      expect(names(sortSubscriptions(list, 'cost', USD))).toEqual([
        'Every 28 days 25',
        'Weekly 5',
        'Quarterly 60',
        'Monthly 15',
        'Yearly 120',
      ]);
    });

    it('compares other currencies through their exchange rate', () => {
      const settings: CurrencySettings = {
        baseCurrency: 'USD',
        exchangeRates: { EUR: 1.1, JPY: 0.0067 },
      };
      const list = [
        makeSubscription({ name: 'USD 10', amountCents: 1000, currency: 'USD' }),
        makeSubscription({ name: 'EUR 10', amountCents: 1000, currency: 'EUR' }), // 11.00
        makeSubscription({ name: 'JPY 1200', amountCents: 120000, currency: 'JPY' }), // 8.04
      ];
      expect(names(sortSubscriptions(list, 'cost', settings))).toEqual([
        'EUR 10',
        'USD 10',
        'JPY 1200',
      ]);
    });

    it('falls back to the amount as it stands when a currency has no rate', () => {
      const list = [
        makeSubscription({ name: 'USD 10', amountCents: 1000, currency: 'USD' }),
        makeSubscription({ name: 'CAD 12', amountCents: 1200, currency: 'CAD' }),
        makeSubscription({ name: 'USD 15', amountCents: 1500, currency: 'USD' }),
      ];
      expect(names(sortSubscriptions(list, 'cost', USD))).toEqual(['USD 15', 'CAD 12', 'USD 10']);
    });

    it('orders equal costs by name', () => {
      const list = ['b', 'a', 'c'].map((name) => makeSubscription({ name, amountCents: 999 }));
      expect(names(sortSubscriptions(list, 'cost', USD))).toEqual(['a', 'b', 'c']);
    });

    it('puts paused and cancelled subscriptions last, most expensive first among them', () => {
      const list = [
        makeSubscription({ name: 'Paused 99', amountCents: 9900, status: 'paused' }),
        makeSubscription({ name: 'Active 5', amountCents: 500 }),
        makeSubscription({ name: 'Cancelled 200', amountCents: 20000, status: 'cancelled' }),
        makeSubscription({ name: 'Active 50', amountCents: 5000 }),
      ];
      expect(names(sortSubscriptions(list, 'cost', USD))).toEqual([
        'Active 50',
        'Active 5',
        'Cancelled 200',
        'Paused 99',
      ]);
    });
  });

  it.each(SORT_OPTIONS)('returns a new list and leaves the given one alone (%s)', (sort) => {
    const list = [
      makeSubscription({ name: 'B', amountCents: 1, nextChargeDate: '2025-09-01' }),
      makeSubscription({ name: 'A', amountCents: 2, nextChargeDate: '2025-08-01' }),
    ];
    const before = [...list];

    const sorted = sortSubscriptions(list, sort, USD);

    expect(sorted).not.toBe(list);
    expect(list).toEqual(before);
    expect(sorted).toHaveLength(2);
  });

  it.each(SORT_OPTIONS)('copes with an empty list (%s)', (sort) => {
    expect(sortSubscriptions([], sort, USD)).toEqual([]);
  });
});

describe('selectSubscriptions', () => {
  it('filters first, then sorts what is left', () => {
    const list = [
      makeSubscription({ name: 'Netflix', category: 'Streaming', amountCents: 1799 }),
      makeSubscription({ name: 'Spotify', category: 'Music', amountCents: 1199 }),
      makeSubscription({ name: 'Disney+', category: 'Streaming', amountCents: 1399 }),
      makeSubscription({
        name: 'Hulu',
        category: 'Streaming',
        amountCents: 999,
        status: 'cancelled',
      }),
      makeSubscription({ name: 'YouTube Premium', category: 'Streaming', amountCents: 2299 }),
    ];

    const shown = selectSubscriptions(
      list,
      { query: 'u', category: 'Streaming', sort: 'cost' },
      USD,
    );

    expect(names(shown)).toEqual(['YouTube Premium', 'Hulu']);
  });
});

describe('isFiltered', () => {
  it('is false for the whole list, however it is sorted', () => {
    expect(isFiltered(DEFAULT_FILTERS)).toBe(false);
    expect(isFiltered({ ...DEFAULT_FILTERS, sort: 'cost' })).toBe(false);
    expect(isFiltered({ ...DEFAULT_FILTERS, query: '   ' })).toBe(false);
  });

  it('is true when searching or showing one category', () => {
    expect(isFiltered({ ...DEFAULT_FILTERS, query: 'net' })).toBe(true);
    expect(isFiltered({ ...DEFAULT_FILTERS, category: 'Music' })).toBe(true);
  });
});
