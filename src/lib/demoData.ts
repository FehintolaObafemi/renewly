import { addDays, subDays, subMonths } from 'date-fns';
import { parseIsoDate, toIsoDate, type IsoDate } from './dates';
import {
  subscriptionSchema,
  type Category,
  type Cycle,
  type Status,
  type Subscription,
} from './schemas';

/** What makes each demo subscription different. Everything else is worked out from it. */
interface DemoPlan {
  name: string;
  category: Category;
  amountCents: number;
  cycle: Cycle;
  intervalDays?: number;
  /** The next charge is this many days after today. */
  dueInDays: number;
  /** How long ago it started: whole months for month-based cycles, otherwise days. */
  startedAgo: number;
  paymentLabel: string;
  status?: Status;
  usage?: number;
  cancelUrl?: string;
  notes?: string;
  /** A free trial that ends this many days after today. */
  trialEndsInDays?: number;
  /** Earlier prices, oldest first: what it cost until that many months ago. */
  earlierPrices?: { untilMonthsAgo: number; amountCents: number }[];
}

/**
 * Fifteen plausible subscriptions for someone who has lost track: every category and every
 * billing cycle, a few price rises, some overlap (two music services), things that are
 * barely used, a trial about to end, one plan on pause and one already cancelled.
 */
const DEMO_PLANS: readonly DemoPlan[] = [
  {
    name: 'Netflix',
    category: 'Streaming',
    amountCents: 1799,
    cycle: 'monthly',
    dueInDays: 4,
    startedAgo: 46,
    paymentLabel: 'Visa ending 4242',
    usage: 5,
    cancelUrl: 'https://www.netflix.com/cancelplan',
    notes: 'Standard plan, shared with the family.',
    earlierPrices: [{ untilMonthsAgo: 11, amountCents: 1549 }],
  },
  {
    name: 'Disney+',
    category: 'Streaming',
    amountCents: 1399,
    cycle: 'monthly',
    dueInDays: 9,
    startedAgo: 14,
    paymentLabel: 'Visa ending 4242',
    usage: 2,
  },
  {
    name: 'Spotify Premium',
    category: 'Music',
    amountCents: 1199,
    cycle: 'monthly',
    dueInDays: 2,
    startedAgo: 60,
    paymentLabel: 'Mastercard ending 5454',
    usage: 5,
    cancelUrl: 'https://www.spotify.com/account/',
    earlierPrices: [
      { untilMonthsAgo: 30, amountCents: 999 },
      { untilMonthsAgo: 6, amountCents: 1099 },
    ],
  },
  {
    name: 'Apple Music',
    category: 'Music',
    amountCents: 1099,
    cycle: 'monthly',
    dueInDays: 17,
    startedAgo: 8,
    paymentLabel: 'Apple Pay',
    usage: 1,
    notes: 'Started as a free trial and never cancelled.',
  },
  {
    name: 'iCloud+ 200 GB',
    category: 'Cloud',
    amountCents: 299,
    cycle: 'monthly',
    dueInDays: 12,
    startedAgo: 38,
    paymentLabel: 'Apple Pay',
    usage: 4,
  },
  {
    name: 'Dropbox Plus',
    category: 'Cloud',
    amountCents: 11988,
    cycle: 'yearly',
    dueInDays: 150,
    startedAgo: 36,
    paymentLabel: 'Mastercard ending 5454',
    status: 'cancelled',
    usage: 2,
    notes: 'Cancelled after moving everything to iCloud.',
  },
  {
    name: 'Adobe Creative Cloud',
    category: 'Software',
    amountCents: 5999,
    cycle: 'monthly',
    dueInDays: 21,
    startedAgo: 20,
    paymentLabel: 'Mastercard ending 5454',
    usage: 3,
    cancelUrl: 'https://account.adobe.com/plans',
    earlierPrices: [{ untilMonthsAgo: 8, amountCents: 5499 }],
  },
  {
    name: 'Microsoft 365 Family',
    category: 'Software',
    amountCents: 12999,
    cycle: 'yearly',
    dueInDays: 64,
    startedAgo: 48,
    paymentLabel: 'Visa ending 4242',
    usage: 4,
    cancelUrl: 'https://account.microsoft.com/services',
  },
  {
    name: 'The New York Times',
    category: 'News',
    amountCents: 2500,
    cycle: 'custom',
    intervalDays: 28,
    dueInDays: 6,
    startedAgo: 560,
    paymentLabel: 'PayPal',
    usage: 3,
    notes: 'Billed every four weeks, not every month.',
  },
  {
    name: 'Sunday paper delivery',
    category: 'News',
    amountCents: 450,
    cycle: 'weekly',
    dueInDays: 5,
    startedAgo: 490,
    paymentLabel: 'Direct debit',
    usage: 2,
  },
  {
    name: 'City Gym',
    category: 'Fitness',
    amountCents: 3900,
    cycle: 'monthly',
    dueInDays: 24,
    startedAgo: 16,
    paymentLabel: 'Direct debit',
    status: 'paused',
    usage: 1,
    notes: 'Membership on hold.',
  },
  {
    name: 'Xbox Game Pass Ultimate',
    category: 'Gaming',
    amountCents: 1999,
    cycle: 'monthly',
    dueInDays: 14,
    startedAgo: 10,
    paymentLabel: 'PayPal',
    usage: 4,
    earlierPrices: [{ untilMonthsAgo: 5, amountCents: 1699 }],
  },
  {
    name: 'Mint Mobile',
    category: 'Utilities',
    amountCents: 4500,
    cycle: 'quarterly',
    dueInDays: 33,
    startedAgo: 18,
    paymentLabel: 'Visa ending 4242',
    notes: 'Phone plan, paid three months at a time.',
  },
  {
    name: 'Lemonade renters insurance',
    category: 'Insurance',
    amountCents: 1400,
    cycle: 'monthly',
    dueInDays: 27,
    startedAgo: 9,
    paymentLabel: 'Direct debit',
  },
  {
    name: 'Audible',
    category: 'Other',
    amountCents: 1495,
    cycle: 'monthly',
    dueInDays: 5,
    startedAgo: 1,
    paymentLabel: 'Visa ending 4242',
    trialEndsInDays: 5,
    notes: 'Free trial. Decide before the first charge.',
  },
];

/** How many subscriptions the demo data holds. */
export const DEMO_SUBSCRIPTION_COUNT = DEMO_PLANS.length;

/** The demo subscriptions always have the same ids, so loading them twice never duplicates them. */
function demoId(index: number): string {
  return `de300000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
}

const MONTH_BASED: readonly Cycle[] = ['monthly', 'quarterly', 'yearly'];

/**
 * The demo subscriptions, with every date worked out from `today` so that they always look
 * current: charges fall due over the coming days and weeks, and a trial is about to end.
 * All amounts are in `currency`, the base currency, so totals need no exchange rates.
 */
export function buildDemoSubscriptions(
  today: IsoDate,
  currency: string,
  now: Date,
): Subscription[] {
  const start = parseIsoDate(today);
  const timestamp = now.toISOString();

  return DEMO_PLANS.map((plan, index) => {
    const nextCharge = addDays(start, plan.dueInDays);
    // Counting back from the next charge keeps the billing day the same as the start day.
    const startDate = MONTH_BASED.includes(plan.cycle)
      ? subMonths(nextCharge, plan.startedAgo)
      : subDays(nextCharge, plan.startedAgo);

    return subscriptionSchema.parse({
      id: demoId(index),
      name: plan.name,
      amountCents: plan.amountCents,
      currency,
      cycle: plan.cycle,
      intervalDays: plan.intervalDays,
      nextChargeDate: toIsoDate(nextCharge),
      startDate: toIsoDate(startDate),
      category: plan.category,
      paymentLabel: plan.paymentLabel,
      cancelUrl: plan.cancelUrl ?? '',
      notes: plan.notes ?? '',
      trialEndsOn:
        plan.trialEndsInDays === undefined
          ? undefined
          : toIsoDate(addDays(start, plan.trialEndsInDays)),
      status: plan.status ?? 'active',
      usage: plan.usage,
      priceHistory: (plan.earlierPrices ?? []).map((price) => ({
        date: toIsoDate(subMonths(start, price.untilMonthsAgo)),
        amountCents: price.amountCents,
      })),
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  });
}
