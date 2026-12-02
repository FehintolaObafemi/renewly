import { daysBetween, formatRelativeDay, formatShortDate, isIsoDate, type IsoDate } from './dates';
import { formatMoney } from './money';
import type { Subscription } from './schemas';
import { upcoming, type Charge } from './upcoming';

/**
 * Reminders: which charges are close enough to remind about, how a reminder reads, and how
 * the app remembers which ones it has already sent as a notification.
 */

/**
 * The charges to remind about today: every charge from today up to and including the day
 * `reminderDaysBefore` days from now, soonest first. With 0, only what is charged today.
 */
export function dueReminders(
  subscriptions: readonly Subscription[],
  reminderDaysBefore: number,
  today: IsoDate,
): Charge[] {
  return upcoming(subscriptions, reminderDaysBefore, today);
}

/**
 * What identifies one reminder: this subscription's charge on this day. It is the entry
 * kept in the settings' `notifiedKeys` once the notification has been shown.
 */
export function reminderKey(charge: Pick<Charge, 'subscriptionId' | 'date'>): string {
  return `${charge.subscriptionId}:${charge.date}`;
}

const DATE_LENGTH = 'YYYY-MM-DD'.length;

/** The day of the charge a key stands for, or null when the text is not one of our keys. */
function dateOfKey(key: string): IsoDate | null {
  const date = key.slice(-DATE_LENGTH);
  return key.at(-DATE_LENGTH - 1) === ':' && isIsoDate(date) ? date : null;
}

/** The outcome of asking to send some reminders. */
export interface ReminderClaim {
  /** The keys that had not been notified before: the reminders to show now. */
  claimed: string[];
  /** The list to save: the reminders already sent that still matter, plus the new ones. */
  notifiedKeys: string[];
}

/**
 * Decides which of the reminders in `keys` may be shown, so that none is ever shown twice:
 * only those that are not in `notifiedKeys` yet. They are added to the list to save.
 *
 * The list is also tidied on the way: a key for a charge before `today` can never come up
 * again and is dropped, as is anything that is not a key at all.
 */
export function claimReminderKeys(
  notifiedKeys: readonly string[],
  keys: readonly string[],
  today: IsoDate,
): ReminderClaim {
  const kept = notifiedKeys.filter((key) => {
    const date = dateOfKey(key);
    return date !== null && date >= today;
  });
  const known = new Set(notifiedKeys);
  const claimed = [...new Set(keys)].filter((key) => !known.has(key));
  return { claimed, notifiedKeys: [...new Set([...kept, ...claimed])] };
}

/** How many charges a reminder lists by name before it says "and 2 more". */
export const MAX_REMINDER_LINES = 3;

/** A reminder put into words, for the banner in the app and for a notification. */
export interface ReminderText {
  /** The headline: "Netflix renews in 3 days", or "3 charges are coming up". */
  title: string;
  /**
   * The detail, one line per charge. For a single charge: "$17.99 on Thu, Jun 19". For
   * several: "Netflix: in 4 days, $17.99", soonest first, at most `MAX_REMINDER_LINES`.
   */
  lines: string[];
  /** How many more charges there are than `lines` names. */
  more: number;
}

/**
 * Puts the charges that are due soon into words. Amounts are in the currency each
 * subscription is billed in. Pass `locale` to fix the format (tests do); leave it out to
 * follow the device.
 *
 * Throws a RangeError when there is nothing to describe.
 */
export function describeReminders(
  charges: readonly Charge[],
  today: IsoDate,
  locale?: string,
): ReminderText {
  const [first, ...rest] = charges;
  if (first === undefined) throw new RangeError('There are no charges to describe');
  const when = (charge: Charge) => formatRelativeDay(daysBetween(today, charge.date), locale);
  const amount = (charge: Charge) => formatMoney(charge.amountCents, charge.currency, locale);

  if (rest.length === 0) {
    return {
      title: `${first.name} renews ${when(first)}`,
      lines: [`${amount(first)} on ${formatShortDate(first.date, locale)}`],
      more: 0,
    };
  }
  return {
    title: `${charges.length} charges are coming up`,
    lines: charges
      .slice(0, MAX_REMINDER_LINES)
      .map((charge) => `${charge.name}: ${when(charge)}, ${amount(charge)}`),
    more: Math.max(0, charges.length - MAX_REMINDER_LINES),
  };
}

/** The body of a notification: the lines of a reminder, and "and 2 more" when some are left out. */
export function reminderBody(reminder: ReminderText): string {
  const lines =
    reminder.more === 0 ? reminder.lines : [...reminder.lines, `and ${reminder.more} more`];
  return lines.join('\n');
}
