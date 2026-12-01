import { describe, expect, it } from 'vitest';
import { makeSubscription } from '../test/factories';
import { subscriptionSchema } from './schemas';
import { createSubscription } from './subscriptionEdits';
import {
  emptySubscriptionForm,
  normalizeUrlInput,
  parseSubscriptionForm,
  SUBSCRIPTION_FORM_FIELDS,
  subscriptionToForm,
  type SubscriptionFormValues,
} from './subscriptionForm';

/** A form filled in correctly, with only the fields a person has to fill in. */
const filledIn: SubscriptionFormValues = {
  ...emptySubscriptionForm({ currency: 'USD', startDate: '2025-06-15' }),
  name: 'Netflix',
  amount: '17.99',
  nextChargeDate: '2025-07-04',
  category: 'Streaming',
};

function errorsFor(changes: Partial<SubscriptionFormValues>) {
  const result = parseSubscriptionForm({ ...filledIn, ...changes });
  return result.success ? {} : result.errors;
}

function draftFor(changes: Partial<SubscriptionFormValues>) {
  const result = parseSubscriptionForm({ ...filledIn, ...changes });
  if (!result.success) throw new Error(`Expected a valid form: ${JSON.stringify(result.errors)}`);
  return result.draft;
}

describe('emptySubscriptionForm', () => {
  it('starts a new subscription as active and monthly, in the given currency, from today', () => {
    expect(emptySubscriptionForm({ currency: 'EUR', startDate: '2025-06-15' })).toEqual({
      name: '',
      amount: '',
      currency: 'EUR',
      cycle: 'monthly',
      intervalDays: '',
      nextChargeDate: '',
      startDate: '2025-06-15',
      category: '',
      paymentLabel: '',
      cancelUrl: '',
      notes: '',
      trialEndsOn: '',
      status: 'active',
      usage: '',
    });
  });

  it('is not ready to save until the required fields are filled in', () => {
    const result = parseSubscriptionForm(
      emptySubscriptionForm({ currency: 'USD', startDate: '2025-06-15' }),
    );

    expect(result).toEqual({
      success: false,
      errors: {
        name: 'Enter a name',
        amount: 'Enter an amount',
        nextChargeDate: 'Choose the date of the next charge',
        category: 'Choose a category',
      },
    });
  });
});

describe('SUBSCRIPTION_FORM_FIELDS', () => {
  it('lists every field of the form exactly once', () => {
    const fields = Object.keys(emptySubscriptionForm({ currency: 'USD', startDate: '2025-06-15' }));
    expect([...SUBSCRIPTION_FORM_FIELDS].sort()).toEqual(fields.sort());
  });
});

describe('parseSubscriptionForm', () => {
  it('turns a correctly filled-in form into a draft subscription', () => {
    expect(parseSubscriptionForm(filledIn)).toEqual({
      success: true,
      draft: {
        name: 'Netflix',
        amountCents: 1799,
        currency: 'USD',
        cycle: 'monthly',
        nextChargeDate: '2025-07-04',
        startDate: '2025-06-15',
        category: 'Streaming',
        paymentLabel: '',
        cancelUrl: '',
        notes: '',
        status: 'active',
      },
    });
  });

  it('keeps every optional field that was filled in', () => {
    const draft = draftFor({
      cycle: 'custom',
      intervalDays: '28',
      paymentLabel: 'Visa ending 4242',
      cancelUrl: 'https://www.netflix.com/cancelplan',
      notes: 'Shared with family',
      trialEndsOn: '2025-06-30',
      status: 'paused',
      usage: '4',
    });

    expect(draft).toEqual({
      name: 'Netflix',
      amountCents: 1799,
      currency: 'USD',
      cycle: 'custom',
      intervalDays: 28,
      nextChargeDate: '2025-07-04',
      startDate: '2025-06-15',
      category: 'Streaming',
      paymentLabel: 'Visa ending 4242',
      cancelUrl: 'https://www.netflix.com/cancelplan',
      notes: 'Shared with family',
      trialEndsOn: '2025-06-30',
      status: 'paused',
      usage: 4,
    });
  });

  it('produces a draft that becomes a valid subscription', () => {
    const draft = draftFor({ cycle: 'custom', intervalDays: '45', usage: '1' });
    const subscription = createSubscription(
      draft,
      '3f2b1c9e-8a4d-4e6f-9b1a-2c3d4e5f6a7b',
      new Date(2025, 5, 15, 12),
    );
    expect(subscriptionSchema.safeParse(subscription).success).toBe(true);
  });

  it('tidies what was typed: trims text and capitalises the currency', () => {
    const draft = draftFor({
      name: '  Netflix  ',
      amount: ' 17,99 ',
      currency: ' eur ',
      paymentLabel: '  Visa ',
    });

    expect(draft).toMatchObject({
      name: 'Netflix',
      amountCents: 1799,
      currency: 'EUR',
      paymentLabel: 'Visa',
    });
  });

  describe('name', () => {
    it.each(['', '   '])('asks for a name when given "%s"', (name) => {
      expect(errorsFor({ name })).toEqual({ name: 'Enter a name' });
    });

    it('allows 80 characters and no more', () => {
      expect(draftFor({ name: 'x'.repeat(80) }).name).toHaveLength(80);
      expect(errorsFor({ name: 'x'.repeat(81) })).toEqual({ name: 'Use 80 characters or fewer' });
    });
  });

  describe('amount', () => {
    it('asks for an amount when the box is empty', () => {
      expect(errorsFor({ amount: '' })).toEqual({ amount: 'Enter an amount' });
      expect(errorsFor({ amount: '  ' })).toEqual({ amount: 'Enter an amount' });
    });

    it.each(['abc', '$17.99', '-5', '1,234.56', '9.999', '1e3'])(
      'explains the format when given "%s"',
      (amount) => {
        expect(errorsFor({ amount })).toEqual({ amount: 'Enter an amount such as 9.99' });
      },
    );

    it.each([
      ['0', 0],
      ['4', 400],
      ['4.5', 450],
      ['1500', 150000],
      ['999999999.99', 99_999_999_999],
    ])('accepts "%s"', (amount, cents) => {
      expect(draftFor({ amount }).amountCents).toBe(cents);
    });
  });

  describe('currency', () => {
    it.each(['', 'US', 'DOLLARS', '$$$', 'U S'])('rejects "%s"', (currency) => {
      expect(errorsFor({ currency })).toEqual({
        currency: 'Use a 3-letter currency code such as USD',
      });
    });
  });

  describe('custom cycle', () => {
    it('asks for the number of days', () => {
      expect(errorsFor({ cycle: 'custom', intervalDays: '' })).toEqual({
        intervalDays: 'Enter the number of days between charges',
      });
    });

    it.each(['0', '3661', '2.5', '-7', 'ten', '1e2', '7 days'])(
      'rejects an interval of "%s"',
      (intervalDays) => {
        expect(errorsFor({ cycle: 'custom', intervalDays })).toEqual({
          intervalDays: 'Enter a whole number of days from 1 to 3660',
        });
      },
    );

    it.each([
      ['1', 1],
      [' 28 ', 28],
      ['3660', 3660],
    ])('accepts an interval of "%s"', (intervalDays, days) => {
      expect(draftFor({ cycle: 'custom', intervalDays }).intervalDays).toBe(days);
    });

    it.each(['weekly', 'monthly', 'quarterly', 'yearly'] as const)(
      'ignores whatever is left in the days box for a %s cycle',
      (cycle) => {
        const draft = draftFor({ cycle, intervalDays: 'not a number' });
        expect(draft.cycle).toBe(cycle);
        expect(draft).not.toHaveProperty('intervalDays');
      },
    );
  });

  describe('dates', () => {
    it('asks for the next charge date', () => {
      expect(errorsFor({ nextChargeDate: '' })).toEqual({
        nextChargeDate: 'Choose the date of the next charge',
      });
    });

    it('asks for the start date', () => {
      expect(errorsFor({ startDate: '' })).toEqual({ startDate: 'Choose the date it started' });
    });

    it.each(['nextChargeDate', 'startDate', 'trialEndsOn'] as const)(
      'rejects a %s that is not a real date',
      (field) => {
        expect(errorsFor({ [field]: '2025-02-30' })).toEqual({
          [field]: 'Use a real date in YYYY-MM-DD format',
        });
      },
    );

    it('accepts a next charge date in the past: saving moves it on', () => {
      expect(draftFor({ nextChargeDate: '2020-01-31' }).nextChargeDate).toBe('2020-01-31');
    });

    it('leaves the trial out when no date was chosen', () => {
      expect(draftFor({ trialEndsOn: '' })).not.toHaveProperty('trialEndsOn');
    });
  });

  describe('category', () => {
    it('asks for a category until one is chosen', () => {
      expect(errorsFor({ category: '' })).toEqual({ category: 'Choose a category' });
    });
  });

  describe('cancel link', () => {
    it.each([
      ['https://www.netflix.com/cancelplan', 'https://www.netflix.com/cancelplan'],
      ['http://example.com', 'http://example.com'],
      ['netflix.com/cancelplan', 'https://netflix.com/cancelplan'],
      ['  www.netflix.com  ', 'https://www.netflix.com'],
      ['', ''],
    ])('accepts "%s"', (cancelUrl, stored) => {
      expect(draftFor({ cancelUrl }).cancelUrl).toBe(stored);
    });

    it.each([
      'javascript:alert(1)',
      'JavaScript:alert(document.cookie)',
      'data:text/html,<script>alert(1)</script>',
      'mailto:help@example.com',
      'ftp://example.com/file',
      'netflix',
      'not a link',
      '//example.com/cancel',
    ])('rejects "%s"', (cancelUrl) => {
      expect(errorsFor({ cancelUrl })).toEqual({
        cancelUrl: 'Use a link that starts with http:// or https://',
      });
    });
  });

  describe('usage', () => {
    it('leaves the rating out when none was chosen', () => {
      expect(draftFor({ usage: '' })).not.toHaveProperty('usage');
    });

    it.each(['1', '2', '3', '4', '5'])('accepts a rating of %s', (usage) => {
      expect(draftFor({ usage }).usage).toBe(Number(usage));
    });

    it.each(['0', '6', '2.5', 'often'])('rejects a rating of "%s"', (usage) => {
      expect(errorsFor({ usage })).toEqual({ usage: 'Choose a rating from 1 to 5' });
    });
  });

  describe('longer text', () => {
    it('limits the payment label to 60 characters', () => {
      expect(draftFor({ paymentLabel: 'x'.repeat(60) }).paymentLabel).toHaveLength(60);
      expect(errorsFor({ paymentLabel: 'x'.repeat(61) })).toEqual({
        paymentLabel: 'Use 60 characters or fewer',
      });
    });

    it('limits the notes to 2000 characters', () => {
      expect(draftFor({ notes: 'x'.repeat(2000) }).notes).toHaveLength(2000);
      expect(errorsFor({ notes: 'x'.repeat(2001) })).toEqual({
        notes: 'Use 2000 characters or fewer',
      });
    });
  });

  it('reports every field with a problem at once, one message each', () => {
    expect(
      errorsFor({
        name: '',
        amount: 'lots',
        currency: 'us',
        cycle: 'custom',
        intervalDays: '0',
        nextChargeDate: '',
        startDate: '',
        category: '',
        cancelUrl: 'nope',
        usage: '9',
      }),
    ).toEqual({
      name: 'Enter a name',
      amount: 'Enter an amount such as 9.99',
      currency: 'Use a 3-letter currency code such as USD',
      intervalDays: 'Enter a whole number of days from 1 to 3660',
      nextChargeDate: 'Choose the date of the next charge',
      startDate: 'Choose the date it started',
      category: 'Choose a category',
      cancelUrl: 'Use a link that starts with http:// or https://',
      usage: 'Choose a rating from 1 to 5',
    });
  });
});

describe('subscriptionToForm', () => {
  it('fills the form in from a stored subscription', () => {
    const stored = makeSubscription({
      name: 'The New York Times',
      amountCents: 2500,
      currency: 'USD',
      cycle: 'custom',
      intervalDays: 28,
      nextChargeDate: '2025-07-01',
      startDate: '2023-01-10',
      category: 'News',
      paymentLabel: 'PayPal',
      cancelUrl: 'https://myaccount.nytimes.com/seg/subscription',
      notes: 'Digital only',
      trialEndsOn: '2025-07-01',
      status: 'paused',
      usage: 3,
    });

    expect(subscriptionToForm(stored)).toEqual({
      name: 'The New York Times',
      amount: '25.00',
      currency: 'USD',
      cycle: 'custom',
      intervalDays: '28',
      nextChargeDate: '2025-07-01',
      startDate: '2023-01-10',
      category: 'News',
      paymentLabel: 'PayPal',
      cancelUrl: 'https://myaccount.nytimes.com/seg/subscription',
      notes: 'Digital only',
      trialEndsOn: '2025-07-01',
      status: 'paused',
      usage: '3',
    });
  });

  it('leaves the optional boxes empty when the subscription has no value for them', () => {
    const form = subscriptionToForm(makeSubscription());
    expect(form).toMatchObject({ intervalDays: '', trialEndsOn: '', usage: '' });
  });

  it('round-trips: saving an untouched form changes nothing', () => {
    const subscriptions = [
      makeSubscription({ amountCents: 1799, usage: 5, trialEndsOn: '2025-08-01' }),
      makeSubscription({ cycle: 'custom', intervalDays: 28, amountCents: 5 }),
      makeSubscription({
        cycle: 'yearly',
        amountCents: 12999,
        currency: 'JPY',
        status: 'cancelled',
      }),
      makeSubscription({ cancelUrl: 'https://example.com/a?b=c#d', notes: 'Line 1\nLine 2' }),
    ];

    for (const stored of subscriptions) {
      const result = parseSubscriptionForm(subscriptionToForm(stored));
      if (!result.success) throw new Error(JSON.stringify(result.errors));
      const { id, priceHistory, createdAt, updatedAt, ...editable } = stored;
      void [id, priceHistory, createdAt, updatedAt];
      expect(result.draft).toEqual(editable);
    }
  });
});

describe('normalizeUrlInput', () => {
  it.each([
    ['netflix.com', 'https://netflix.com'],
    ['www.netflix.com/cancelplan', 'https://www.netflix.com/cancelplan'],
    [
      'account.example.co.uk/billing?plan=pro#cancel',
      'https://account.example.co.uk/billing?plan=pro#cancel',
    ],
    ['example.com:8443/cancel', 'https://example.com:8443/cancel'],
    ['  spotify.com/account  ', 'https://spotify.com/account'],
  ])('adds https:// to "%s"', (input, output) => {
    expect(normalizeUrlInput(input)).toBe(output);
  });

  it.each([
    'https://www.netflix.com/cancelplan',
    'http://example.com',
    'HTTPS://EXAMPLE.COM',
    'javascript:alert(1)',
    'javascript:example.com',
    'data:text/html,hello.world',
    'mailto:someone@example.com',
    'ftp://example.com',
    '//example.com',
    'netflix',
    'two words.com',
    'someone@example.com',
    '',
  ])('leaves "%s" exactly as it is', (input) => {
    expect(normalizeUrlInput(input)).toBe(input);
  });

  it('only ever adds https:// in front of something that is then a web link', () => {
    for (const input of ['a.b', 'x-y.example.org/path', 'example.com:80', 'example.com?x=1']) {
      const url = new URL(normalizeUrlInput(input));
      expect(url.protocol).toBe('https:');
    }
  });
});
