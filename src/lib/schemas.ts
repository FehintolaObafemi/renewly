import { z } from 'zod';
import { isIsoDate } from './dates';

export const CYCLES = ['weekly', 'monthly', 'quarterly', 'yearly', 'custom'] as const;
export const CATEGORIES = [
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
] as const;
export const STATUSES = ['active', 'paused', 'cancelled'] as const;
export const THEMES = ['system', 'light', 'dark'] as const;

/** Longest custom billing interval we accept, in days (ten years). */
export const MAX_INTERVAL_DAYS = 3660;
/** Largest "remind me N days before" value we accept. */
export const MAX_REMINDER_DAYS = 30;
/** Largest amount we accept: 999,999,999.99 in any currency. Keeps every sum exact. */
export const MAX_AMOUNT_CENTS = 99_999_999_999;
const MAX_NAME_LENGTH = 80;
const MAX_PAYMENT_LABEL_LENGTH = 60;
const MAX_NOTES_LENGTH = 2000;
const MAX_URL_LENGTH = 2000;

// The messages below are written for the person filling in the form: the add/edit form
// validates with these same schemas and shows them as they are.

export const cycleSchema = z.enum(CYCLES, { error: 'Choose how often it is charged' });
export const categorySchema = z.enum(CATEGORIES, { error: 'Choose a category' });
export const statusSchema = z.enum(STATUSES, { error: 'Choose a status' });
export const themeSchema = z.enum(THEMES);

/** A real calendar date as `YYYY-MM-DD`. */
export const isoDateSchema = z
  .string({ error: 'Choose a date' })
  .refine(isIsoDate, { error: 'Use a real date in YYYY-MM-DD format' });

/** An ISO 4217 currency code: three capital letters, such as USD. */
export const currencySchema = z
  .string({ error: 'Choose a currency' })
  .regex(/^[A-Z]{3}$/, { error: 'Use a 3-letter currency code such as USD' });

/**
 * Money is stored as a whole number of hundredths of the currency's main unit, whatever the
 * currency: $9.99 is 999 and ¥1500 is 150000. Integers keep sums exact.
 */
export const amountCentsSchema = z
  .number({ error: 'Enter an amount' })
  .int({ error: 'Amount must be a whole number of cents' })
  .nonnegative({ error: 'Amount cannot be negative' })
  .max(MAX_AMOUNT_CENTS, { error: 'Enter a smaller amount' });

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Empty, or a web link. Only http(s) is allowed so that a restored backup can never smuggle
 * a `javascript:` link into the page.
 */
export const cancelUrlSchema = z
  .string()
  .trim()
  .max(MAX_URL_LENGTH, { error: `Use a link of ${MAX_URL_LENGTH} characters or fewer` })
  .refine((value) => value === '' || isHttpUrl(value), {
    error: 'Use a link that starts with http:// or https://',
  });

const INTERVAL_DAYS_MESSAGE = `Enter a whole number of days from 1 to ${MAX_INTERVAL_DAYS}`;
const USAGE_MESSAGE = 'Choose a rating from 1 to 5';

/**
 * One earlier price. `amountCents` is what the subscription cost until `date`, the day the
 * amount was changed. The price since then is the next entry's, or for the last entry the
 * subscription's own `amountCents`. Entries are kept in the order the changes were made.
 */
export const priceHistoryEntrySchema = z.object({
  date: isoDateSchema,
  amountCents: amountCentsSchema,
});

/**
 * The fields of a subscription, without the rule that ties `intervalDays` to `cycle`.
 * Zod cannot `.pick()`, `.omit()` or `.partial()` a schema that has a refinement, so
 * schemas for part of a subscription are derived from this one.
 */
const subscriptionFieldsSchema = z.object({
  id: z.uuid(),
  name: z
    .string({ error: 'Enter a name' })
    .trim()
    .min(1, { error: 'Enter a name' })
    .max(MAX_NAME_LENGTH, { error: `Use ${MAX_NAME_LENGTH} characters or fewer` }),
  amountCents: amountCentsSchema,
  currency: currencySchema,
  cycle: cycleSchema,
  /** Days between charges. Present only when `cycle` is "custom". */
  intervalDays: z
    .number({ error: INTERVAL_DAYS_MESSAGE })
    .int({ error: INTERVAL_DAYS_MESSAGE })
    .min(1, { error: INTERVAL_DAYS_MESSAGE })
    .max(MAX_INTERVAL_DAYS, { error: INTERVAL_DAYS_MESSAGE })
    .optional(),
  nextChargeDate: isoDateSchema,
  startDate: isoDateSchema,
  category: categorySchema,
  /** Free text for how it is paid, such as "Visa ending 4242". */
  paymentLabel: z
    .string()
    .trim()
    .max(MAX_PAYMENT_LABEL_LENGTH, {
      error: `Use ${MAX_PAYMENT_LABEL_LENGTH} characters or fewer`,
    })
    .default(''),
  cancelUrl: cancelUrlSchema.default(''),
  notes: z
    .string()
    .max(MAX_NOTES_LENGTH, { error: `Use ${MAX_NOTES_LENGTH} characters or fewer` })
    .default(''),
  trialEndsOn: isoDateSchema.optional(),
  status: statusSchema,
  /** How much it gets used: 1 (never) to 5 (all the time). */
  usage: z
    .number({ error: USAGE_MESSAGE })
    .int({ error: USAGE_MESSAGE })
    .min(1, { error: USAGE_MESSAGE })
    .max(5, { error: USAGE_MESSAGE })
    .optional(),
  priceHistory: z.array(priceHistoryEntrySchema).default([]),
  /** ISO 8601 timestamps in UTC, as produced by `new Date().toISOString()`. */
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** `intervalDays` belongs to custom cycles: required for them, not allowed for the rest. */
function checkIntervalDays(
  value: { cycle: Cycle; intervalDays?: number | undefined },
  ctx: z.core.$RefinementCtx,
): void {
  const isCustom = value.cycle === 'custom';
  if (isCustom && value.intervalDays === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['intervalDays'],
      message: 'Enter the number of days between charges',
    });
  }
  if (!isCustom && value.intervalDays !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['intervalDays'],
      message: 'Only a custom cycle can set the number of days between charges',
    });
  }
}

export const subscriptionSchema = subscriptionFieldsSchema.superRefine(checkIntervalDays);

/**
 * The part of a subscription that a person fills in. The app looks after the rest: `id`,
 * `priceHistory`, `createdAt` and `updatedAt`.
 */
export const subscriptionDraftSchema = subscriptionFieldsSchema
  .omit({ id: true, priceHistory: true, createdAt: true, updatedAt: true })
  .superRefine(checkIntervalDays);

export const settingsSchema = z.object({
  baseCurrency: currencySchema.default('USD'),
  /**
   * Entered by hand, never fetched. `exchangeRates[code]` is what one unit of `code` is worth
   * in the base currency: with base USD, `{ EUR: 1.08 }` means 1 EUR = 1.08 USD.
   */
  exchangeRates: z
    .record(currencySchema, z.number().positive({ error: 'A rate must be more than zero' }))
    .default({}),
  reminderDaysBefore: z.number().int().min(0).max(MAX_REMINDER_DAYS).default(3),
  theme: themeSchema.default('system'),
  onboarded: z.boolean().default(false),
  /** One key per reminder already shown, so a charge is never notified twice. */
  notifiedKeys: z.array(z.string()).default([]),
});

export type Cycle = z.infer<typeof cycleSchema>;
export type Category = z.infer<typeof categorySchema>;
export type Status = z.infer<typeof statusSchema>;
export type Theme = z.infer<typeof themeSchema>;
export type PriceHistoryEntry = z.infer<typeof priceHistoryEntrySchema>;
/** A subscription as stored. Parse unknown data with `subscriptionSchema` to get one. */
export type Subscription = z.infer<typeof subscriptionSchema>;
export type SubscriptionDraft = z.infer<typeof subscriptionDraftSchema>;
export type Settings = z.infer<typeof settingsSchema>;

/** A fresh copy of the settings a new user starts with. */
export function defaultSettings(): Settings {
  return settingsSchema.parse({});
}
