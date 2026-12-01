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

export const cycleSchema = z.enum(CYCLES);
export const categorySchema = z.enum(CATEGORIES);
export const statusSchema = z.enum(STATUSES);
export const themeSchema = z.enum(THEMES);

/** A real calendar date as `YYYY-MM-DD`. */
export const isoDateSchema = z
  .string()
  .refine(isIsoDate, { error: 'Use a real date in YYYY-MM-DD format' });

/** An ISO 4217 currency code: three capital letters, such as USD. */
export const currencySchema = z
  .string()
  .regex(/^[A-Z]{3}$/, { error: 'Use a 3-letter currency code such as USD' });

/**
 * Money is stored as a whole number of hundredths of the currency's main unit, whatever the
 * currency: $9.99 is 999 and ¥1500 is 150000. Integers keep sums exact.
 */
export const amountCentsSchema = z
  .number()
  .int({ error: 'Amount must be a whole number of cents' })
  .nonnegative({ error: 'Amount cannot be negative' });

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
  .max(2000)
  .refine((value) => value === '' || isHttpUrl(value), {
    error: 'Use a link that starts with http:// or https://',
  });

export const priceHistoryEntrySchema = z.object({
  date: isoDateSchema,
  amountCents: amountCentsSchema,
});

/**
 * The fields of a subscription, without the rule that ties `intervalDays` to `cycle`.
 * Zod cannot `.pick()`, `.omit()` or `.partial()` a schema that has a refinement, so
 * schemas for part of a subscription (a form, say) must be derived from this one.
 */
const subscriptionFieldsSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1, { error: 'Name is required' }).max(80),
  amountCents: amountCentsSchema,
  currency: currencySchema,
  cycle: cycleSchema,
  /** Days between charges. Present only when `cycle` is "custom". */
  intervalDays: z.number().int().min(1).max(MAX_INTERVAL_DAYS).optional(),
  nextChargeDate: isoDateSchema,
  startDate: isoDateSchema,
  category: categorySchema,
  /** Free text for how it is paid, such as "Visa ending 4242". */
  paymentLabel: z.string().trim().max(60).default(''),
  cancelUrl: cancelUrlSchema.default(''),
  notes: z.string().max(2000).default(''),
  trialEndsOn: isoDateSchema.optional(),
  status: statusSchema,
  /** How much it gets used: 1 (never) to 5 (all the time). */
  usage: z.number().int().min(1).max(5).optional(),
  priceHistory: z.array(priceHistoryEntrySchema).default([]),
  /** ISO 8601 timestamps in UTC, as produced by `new Date().toISOString()`. */
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const subscriptionSchema = subscriptionFieldsSchema.superRefine((subscription, ctx) => {
  const isCustom = subscription.cycle === 'custom';
  if (isCustom && subscription.intervalDays === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['intervalDays'],
      message: 'A custom cycle needs a number of days between charges',
    });
  }
  if (!isCustom && subscription.intervalDays !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['intervalDays'],
      message: 'Only a custom cycle can set the number of days between charges',
    });
  }
});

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
export type Settings = z.infer<typeof settingsSchema>;

/** A fresh copy of the settings a new user starts with. */
export function defaultSettings(): Settings {
  return settingsSchema.parse({});
}
