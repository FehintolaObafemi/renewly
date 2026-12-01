import { describe, expect, it } from 'vitest';
import { testUuid } from '../test/factories';
import {
  CATEGORIES,
  CYCLES,
  defaultSettings,
  settingsSchema,
  STATUSES,
  subscriptionSchema,
  THEMES,
} from './schemas';

/** A complete, valid subscription exactly as it would be stored. */
const netflix = {
  id: testUuid(1),
  name: 'Netflix',
  amountCents: 1549,
  currency: 'USD',
  cycle: 'monthly',
  nextChargeDate: '2025-07-04',
  startDate: '2021-03-04',
  category: 'Streaming',
  paymentLabel: 'Visa ending 4242',
  cancelUrl: 'https://www.netflix.com/cancelplan',
  notes: 'Shared with family',
  trialEndsOn: '2021-04-04',
  status: 'active',
  usage: 4,
  priceHistory: [{ date: '2023-10-18', amountCents: 1399 }],
  createdAt: '2025-01-01T09:30:00.000Z',
  updatedAt: '2025-06-01T18:45:12.345Z',
} as const;

/** The paths of every problem found in `input`, such as "intervalDays" or "priceHistory.0.date". */
function invalidPaths(input: unknown): string[] {
  const result = subscriptionSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
}

describe('the lists the data model is built from', () => {
  it('match the spec', () => {
    expect(CYCLES).toEqual(['weekly', 'monthly', 'quarterly', 'yearly', 'custom']);
    expect(CATEGORIES).toEqual([
      'Streaming',
      'Software',
      'Music',
      'News',
      'Cloud',
      'Fitness',
      'Gaming',
      'Utilities',
      'Insurance',
      'Other',
    ]);
    expect(STATUSES).toEqual(['active', 'paused', 'cancelled']);
    expect(THEMES).toEqual(['system', 'light', 'dark']);
  });
});

describe('subscriptionSchema', () => {
  it('accepts a complete subscription and returns it unchanged', () => {
    expect(subscriptionSchema.parse(netflix)).toEqual(netflix);
  });

  it('fills in the fields that may be left out', () => {
    const { paymentLabel, cancelUrl, notes, priceHistory, trialEndsOn, usage, ...required } =
      netflix;
    void [paymentLabel, cancelUrl, notes, priceHistory, trialEndsOn, usage];

    const parsed = subscriptionSchema.parse(required);
    expect(parsed).toEqual({
      ...required,
      paymentLabel: '',
      cancelUrl: '',
      notes: '',
      priceHistory: [],
    });
    expect(parsed).not.toHaveProperty('trialEndsOn');
    expect(parsed).not.toHaveProperty('usage');
  });

  it.each([
    'id',
    'name',
    'amountCents',
    'currency',
    'cycle',
    'nextChargeDate',
    'startDate',
    'category',
    'status',
    'createdAt',
    'updatedAt',
  ] as const)('requires %s', (field) => {
    const { [field]: removed, ...rest } = netflix;
    void removed;
    expect(invalidPaths(rest)).toEqual([field]);
  });

  it('drops fields it does not know about', () => {
    expect(subscriptionSchema.parse({ ...netflix, colour: 'red' })).toEqual(netflix);
  });

  it('trims the name, payment label and cancel link', () => {
    const parsed = subscriptionSchema.parse({
      ...netflix,
      name: '  Netflix  ',
      paymentLabel: ' Visa ',
      cancelUrl: ' https://www.netflix.com/cancelplan ',
    });
    expect(parsed.name).toBe('Netflix');
    expect(parsed.paymentLabel).toBe('Visa');
    expect(parsed.cancelUrl).toBe('https://www.netflix.com/cancelplan');
  });

  it.each([
    ['id', 'not-a-uuid'],
    ['id', ''],
    ['name', ''],
    ['name', '   '],
    ['name', 'x'.repeat(81)],
    ['amountCents', -1],
    ['amountCents', 9.99],
    ['amountCents', '1549'],
    ['amountCents', Number.NaN],
    ['amountCents', Number.POSITIVE_INFINITY],
    ['currency', 'usd'],
    ['currency', 'US'],
    ['currency', 'USDT'],
    ['currency', '$'],
    ['cycle', 'daily'],
    ['cycle', 'Monthly'],
    ['nextChargeDate', '2025-02-30'],
    ['nextChargeDate', '04/07/2025'],
    ['nextChargeDate', '2025-07-04T00:00:00Z'],
    ['startDate', '2021-3-4'],
    ['startDate', ''],
    ['category', 'Food'],
    ['category', 'streaming'],
    ['paymentLabel', 'x'.repeat(61)],
    ['paymentLabel', null],
    ['notes', 'x'.repeat(2001)],
    ['trialEndsOn', 'soon'],
    ['trialEndsOn', null],
    ['status', 'deleted'],
    ['usage', 0],
    ['usage', 6],
    ['usage', 2.5],
    ['createdAt', '2025-01-01'],
    ['createdAt', 1735723800000],
    ['updatedAt', 'yesterday'],
  ])('rejects %s = %j', (field, value) => {
    expect(invalidPaths({ ...netflix, [field]: value })).toEqual([field]);
  });

  it.each([1, 2, 3, 4, 5])('accepts a usage rating of %i', (usage) => {
    expect(subscriptionSchema.safeParse({ ...netflix, usage }).success).toBe(true);
  });

  it('accepts a free plan', () => {
    expect(subscriptionSchema.safeParse({ ...netflix, amountCents: 0 }).success).toBe(true);
  });

  describe('intervalDays', () => {
    it('is required for a custom cycle', () => {
      expect(invalidPaths({ ...netflix, cycle: 'custom' })).toEqual(['intervalDays']);
      expect(
        subscriptionSchema.parse({ ...netflix, cycle: 'custom', intervalDays: 45 }).intervalDays,
      ).toBe(45);
    });

    it.each(['weekly', 'monthly', 'quarterly', 'yearly'])('is not allowed for %s', (cycle) => {
      expect(invalidPaths({ ...netflix, cycle, intervalDays: 30 })).toEqual(['intervalDays']);
    });

    it.each([0, -1, 1.5, 3661, '30'])('rejects %j', (intervalDays) => {
      expect(invalidPaths({ ...netflix, cycle: 'custom', intervalDays })).toEqual(['intervalDays']);
    });

    it.each([1, 3660])('accepts %i', (intervalDays) => {
      const custom = { ...netflix, cycle: 'custom', intervalDays };
      expect(subscriptionSchema.safeParse(custom).success).toBe(true);
    });
  });

  describe('cancelUrl', () => {
    it.each([
      '',
      'https://www.netflix.com/cancelplan',
      'http://example.com',
      'https://account.example.co.uk:8443/billing/cancel?plan=pro&step=2#confirm',
    ])('accepts "%s"', (cancelUrl) => {
      expect(subscriptionSchema.safeParse({ ...netflix, cancelUrl }).success).toBe(true);
    });

    it.each([
      'javascript:alert(document.cookie)',
      'JAVASCRIPT:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      'mailto:cancel@example.com',
      'ftp://example.com/cancel',
      'www.netflix.com/cancelplan',
      'netflix',
      '//example.com/cancel',
      'https://',
    ])('rejects "%s"', (cancelUrl) => {
      expect(invalidPaths({ ...netflix, cancelUrl })).toEqual(['cancelUrl']);
    });

    it('rejects a link longer than 2000 characters', () => {
      const prefix = 'https://example.com/';
      const longest = prefix + 'x'.repeat(2000 - prefix.length);
      expect(subscriptionSchema.safeParse({ ...netflix, cancelUrl: longest }).success).toBe(true);
      expect(invalidPaths({ ...netflix, cancelUrl: `${longest}x` })).toEqual(['cancelUrl']);
    });
  });

  describe('priceHistory', () => {
    it('accepts several entries', () => {
      const priceHistory = [
        { date: '2022-01-15', amountCents: 1299 },
        { date: '2023-10-18', amountCents: 1399 },
      ];
      expect(subscriptionSchema.parse({ ...netflix, priceHistory }).priceHistory).toEqual(
        priceHistory,
      );
    });

    it('points at the entry that is wrong', () => {
      const priceHistory = [
        { date: '2022-01-15', amountCents: 1299 },
        { date: '2023-13-01', amountCents: 1399 },
        { date: '2024-01-01', amountCents: -5 },
        { date: '2024-06-01' },
      ];
      expect(invalidPaths({ ...netflix, priceHistory })).toEqual([
        'priceHistory.1.date',
        'priceHistory.2.amountCents',
        'priceHistory.3.amountCents',
      ]);
    });

    it('must be a list', () => {
      expect(invalidPaths({ ...netflix, priceHistory: {} })).toEqual(['priceHistory']);
    });
  });

  it('reports every problem at once', () => {
    const paths = invalidPaths({ ...netflix, name: '', currency: 'usd', usage: 9 });
    expect(paths.sort()).toEqual(['currency', 'name', 'usage']);
  });

  it.each([null, undefined, 'Netflix', 42, []])('rejects %j instead of an object', (input) => {
    expect(subscriptionSchema.safeParse(input).success).toBe(false);
  });
});

describe('settingsSchema', () => {
  it('starts a new user with the defaults from the spec', () => {
    expect(settingsSchema.parse({})).toEqual({
      baseCurrency: 'USD',
      exchangeRates: {},
      reminderDaysBefore: 3,
      theme: 'system',
      onboarded: false,
      notifiedKeys: [],
    });
  });

  it('accepts complete settings and returns them unchanged', () => {
    const settings = {
      baseCurrency: 'EUR',
      exchangeRates: { USD: 0.92, GBP: 1.17 },
      reminderDaysBefore: 7,
      theme: 'dark',
      onboarded: true,
      notifiedKeys: [`${testUuid(1)}:2025-07-04`],
    };
    expect(settingsSchema.parse(settings)).toEqual(settings);
  });

  it('fills in only what is missing', () => {
    expect(settingsSchema.parse({ baseCurrency: 'GBP', onboarded: true })).toEqual({
      ...defaultSettings(),
      baseCurrency: 'GBP',
      onboarded: true,
    });
  });

  it.each([
    ['baseCurrency', 'usd'],
    ['baseCurrency', 'EURO'],
    ['reminderDaysBefore', -1],
    ['reminderDaysBefore', 1.5],
    ['reminderDaysBefore', 31],
    ['reminderDaysBefore', '3'],
    ['theme', 'auto'],
    ['onboarded', 'yes'],
    ['notifiedKeys', 'abc'],
    ['notifiedKeys', [42]],
    ['exchangeRates', []],
    ['exchangeRates', { EUR: 0 }],
    ['exchangeRates', { EUR: -1.1 }],
    ['exchangeRates', { EUR: '1.1' }],
    ['exchangeRates', { EUR: Number.POSITIVE_INFINITY }],
    ['exchangeRates', { eur: 1.1 }],
    ['exchangeRates', { EURO: 1.1 }],
  ])('rejects %s = %j', (field, value) => {
    const result = settingsSchema.safeParse({ [field]: value });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual([field]);
  });

  it.each([0, 3, 30])('accepts a reminder %i days before', (reminderDaysBefore) => {
    expect(settingsSchema.parse({ reminderDaysBefore }).reminderDaysBefore).toBe(
      reminderDaysBefore,
    );
  });

  it.each(THEMES)('accepts the %s theme', (theme) => {
    expect(settingsSchema.parse({ theme }).theme).toBe(theme);
  });
});

describe('defaultSettings', () => {
  it('returns the defaults', () => {
    expect(defaultSettings()).toEqual(settingsSchema.parse({}));
  });

  it('returns a fresh copy every time, so one caller cannot change another', () => {
    const first = defaultSettings();
    first.notifiedKeys.push('changed');
    first.exchangeRates.EUR = 2;

    expect(defaultSettings()).toEqual({
      baseCurrency: 'USD',
      exchangeRates: {},
      reminderDaysBefore: 3,
      theme: 'system',
      onboarded: false,
      notifiedKeys: [],
    });
  });
});
