import type { IsoDate } from './dates';
import { formatAmountInput, parseAmount } from './money';
import {
  subscriptionDraftSchema,
  type Category,
  type Cycle,
  type Status,
  type Subscription,
  type SubscriptionDraft,
} from './schemas';

/**
 * What the add/edit form holds while it is being filled in: every field as the text or
 * choice in its control. `parseSubscriptionForm` turns it into a `SubscriptionDraft`.
 */
export interface SubscriptionFormValues {
  name: string;
  /** As typed, such as "9.99". */
  amount: string;
  currency: string;
  cycle: Cycle;
  /** As typed. Only used when `cycle` is "custom". */
  intervalDays: string;
  nextChargeDate: string;
  startDate: string;
  /** Empty until a category has been chosen. */
  category: Category | '';
  paymentLabel: string;
  cancelUrl: string;
  notes: string;
  /** Empty when there is no trial. */
  trialEndsOn: string;
  status: Status;
  /** "1" to "5", or empty when it has not been rated. */
  usage: string;
}

export type SubscriptionFormField = keyof SubscriptionFormValues;

/** One message per field that needs attention. */
export type SubscriptionFormErrors = Partial<Record<SubscriptionFormField, string>>;

export type SubscriptionFormResult =
  { success: true; draft: SubscriptionDraft } | { success: false; errors: SubscriptionFormErrors };

/** The fields in the order they appear on screen, to find the first one with an error. */
export const SUBSCRIPTION_FORM_FIELDS: readonly SubscriptionFormField[] = [
  'name',
  'amount',
  'currency',
  'cycle',
  'intervalDays',
  'nextChargeDate',
  'startDate',
  'category',
  'status',
  'paymentLabel',
  'cancelUrl',
  'trialEndsOn',
  'usage',
  'notes',
];

/** The form for a new subscription: empty, apart from a few sensible starting choices. */
export function emptySubscriptionForm(defaults: {
  currency: string;
  startDate: IsoDate;
}): SubscriptionFormValues {
  return {
    name: '',
    amount: '',
    currency: defaults.currency,
    cycle: 'monthly',
    intervalDays: '',
    nextChargeDate: '',
    startDate: defaults.startDate,
    category: '',
    paymentLabel: '',
    cancelUrl: '',
    notes: '',
    trialEndsOn: '',
    status: 'active',
    usage: '',
  };
}

/** The form filled in from a stored subscription, ready to edit. */
export function subscriptionToForm(subscription: Subscription): SubscriptionFormValues {
  return {
    name: subscription.name,
    amount: formatAmountInput(subscription.amountCents),
    currency: subscription.currency,
    cycle: subscription.cycle,
    intervalDays: subscription.intervalDays === undefined ? '' : String(subscription.intervalDays),
    nextChargeDate: subscription.nextChargeDate,
    startDate: subscription.startDate,
    category: subscription.category,
    paymentLabel: subscription.paymentLabel,
    cancelUrl: subscription.cancelUrl,
    notes: subscription.notes,
    trialEndsOn: subscription.trialEndsOn ?? '',
    status: subscription.status,
    usage: subscription.usage === undefined ? '' : String(subscription.usage),
  };
}

const WHOLE_NUMBER = /^\d{1,9}$/;

/** A web address typed without its scheme: a dotted host name, then maybe a port and a path. */
const BARE_DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]\S*)?$/i;

/**
 * Lets people leave out "https://": "netflix.com/cancelplan" becomes a full link. Only
 * text that is nothing but a bare web address is touched. Everything else is left exactly
 * as typed, including anything that names a scheme of its own, so "javascript:..." is never
 * turned into something acceptable; the schema then rejects it.
 */
export function normalizeUrlInput(input: string): string {
  const value = input.trim();
  return BARE_DOMAIN.test(value) ? `https://${value}` : value;
}

/** Each field of the draft schema, and the form field that its problems are shown under. */
const FORM_FIELD_FOR: Record<keyof SubscriptionDraft, SubscriptionFormField> = {
  name: 'name',
  amountCents: 'amount',
  currency: 'currency',
  cycle: 'cycle',
  intervalDays: 'intervalDays',
  nextChargeDate: 'nextChargeDate',
  startDate: 'startDate',
  category: 'category',
  paymentLabel: 'paymentLabel',
  cancelUrl: 'cancelUrl',
  notes: 'notes',
  trialEndsOn: 'trialEndsOn',
  status: 'status',
  usage: 'usage',
};

function isDraftField(key: unknown): key is keyof SubscriptionDraft {
  return typeof key === 'string' && key in FORM_FIELD_FOR;
}

/**
 * Checks the form and turns it into a draft subscription.
 *
 * Text is first converted to the values the data model uses (an amount in cents, whole
 * numbers, optional fields left out when empty). The result is then validated by
 * `subscriptionDraftSchema`, the same Zod schema that guards the database, so the form can
 * never accept something that storage would reject. On failure every field with a problem
 * gets one message.
 */
export function parseSubscriptionForm(values: SubscriptionFormValues): SubscriptionFormResult {
  const errors: SubscriptionFormErrors = {};

  const amountCents = parseAmount(values.amount);
  if (amountCents === null) {
    errors.amount =
      values.amount.trim() === '' ? 'Enter an amount' : 'Enter an amount such as 9.99';
  }

  const isCustom = values.cycle === 'custom';
  const intervalText = values.intervalDays.trim();
  if (isCustom && intervalText === '') {
    errors.intervalDays = 'Enter the number of days between charges';
  }

  if (values.nextChargeDate === '') errors.nextChargeDate = 'Choose the date of the next charge';
  if (values.startDate === '') errors.startDate = 'Choose the date it started';

  const candidate = {
    name: values.name,
    // Where the text could not be converted, a harmless stand-in lets the schema go on to
    // check every other field; the message recorded above is the one that is shown.
    amountCents: amountCents ?? 0,
    currency: values.currency.trim().toUpperCase(),
    cycle: values.cycle,
    ...(isCustom && {
      intervalDays: WHOLE_NUMBER.test(intervalText) ? Number(intervalText) : Number.NaN,
    }),
    nextChargeDate: values.nextChargeDate,
    startDate: values.startDate,
    category: values.category,
    paymentLabel: values.paymentLabel,
    cancelUrl: normalizeUrlInput(values.cancelUrl),
    notes: values.notes,
    ...(values.trialEndsOn !== '' && { trialEndsOn: values.trialEndsOn }),
    status: values.status,
    ...(values.usage !== '' && { usage: Number(values.usage) }),
  };

  const result = subscriptionDraftSchema.safeParse(candidate);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = issue.path[0];
      if (isDraftField(key)) errors[FORM_FIELD_FOR[key]] ??= issue.message;
    }
  }

  if (!result.success || Object.keys(errors).length > 0) return { success: false, errors };
  return { success: true, draft: result.data };
}
