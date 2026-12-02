import { addDays } from 'date-fns';
import { describeCycle } from './cycles';
import { formatRelativeDay, parseIsoDate, toIsoDate, type IsoDate } from './dates';
import { formatMoney } from './money';
import { billingDayOfMonth, intervalInDays, rollForward, type ChargeSchedule } from './rollForward';
import type { Subscription } from './schemas';

/**
 * Calendar files (.ics, RFC 5545) that put every charge into the reader's own calendar
 * app: one repeating all-day event per subscription, with a reminder ahead of each charge.
 */

const LINE_BREAK = '\r\n';
/** A line may be 75 bytes long at most. Longer ones continue on the next line after a space. */
const MAX_LINE_BYTES = 75;
/** The time of day a reminder goes off. An all-day event starts at midnight, which is no time to be reminded. */
const REMINDER_HOUR = 9;
const HOURS_PER_DAY = 24;

/** The shortest month has 28 days, so every month has a 28th and no other rule is needed. */
const LAST_DAY_EVERY_MONTH_HAS = 28;

/**
 * The part of a recurrence rule that says which day of the month, for a plan billed on the
 * 29th, 30th or 31st. A calendar app skips a month that lacks the day, where Renewly (and
 * the company that charges) uses the last day of that month instead. So the rule lists
 * every day the charge can fall on and takes the last one that the month has.
 */
function monthDayPart(billingDay: number): string {
  if (billingDay <= LAST_DAY_EVERY_MONTH_HAS) return '';
  if (billingDay === 31) return ';BYMONTHDAY=-1';
  const days: number[] = [];
  for (let day = LAST_DAY_EVERY_MONTH_HAS; day <= billingDay; day += 1) days.push(day);
  return `;BYMONTHDAY=${days.join(',')};BYSETPOS=-1`;
}

/**
 * The recurrence rule (RRULE) that makes a calendar app repeat an event on exactly the days
 * Renewly expects the charges: the same days as `addCycles` and `chargeDatesBetween`.
 *
 * - weekly: `FREQ=WEEKLY`
 * - monthly: `FREQ=MONTHLY`, quarterly: `FREQ=MONTHLY;INTERVAL=3`
 * - yearly: `FREQ=YEARLY`
 * - custom: `FREQ=DAILY;INTERVAL=n`
 *
 * A monthly or quarterly plan billed after the 28th gets a `BYMONTHDAY` part, and a yearly
 * plan billed at the end of February is put on the last day of February, so that neither
 * skips a month or a year that is too short (see `monthDayPart`).
 *
 * The rule goes with an event that starts on one of the plan's charge dates. It has no end:
 * a subscription renews until someone cancels it.
 */
export function recurrenceRule(schedule: ChargeSchedule): string {
  switch (schedule.cycle) {
    case 'weekly':
      return 'FREQ=WEEKLY';
    case 'custom': {
      const days = intervalInDays(schedule);
      return days === 1 ? 'FREQ=DAILY' : `FREQ=DAILY;INTERVAL=${days}`;
    }
    case 'monthly':
      return `FREQ=MONTHLY${monthDayPart(billingDayOfMonth(schedule))}`;
    case 'quarterly':
      return `FREQ=MONTHLY;INTERVAL=3${monthDayPart(billingDayOfMonth(schedule))}`;
    case 'yearly': {
      const inFebruary = parseIsoDate(schedule.nextChargeDate).getMonth() === 1;
      return inFebruary && billingDayOfMonth(schedule) > LAST_DAY_EVERY_MONTH_HAS
        ? 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1'
        : 'FREQ=YEARLY';
    }
  }
}

/**
 * When the reminder for an all-day event goes off, as the TRIGGER of an alarm: at 9:00 in
 * the morning, `daysBefore` days ahead of the charge (on the day itself for 0). It is
 * counted from midnight at the start of the event's day: `-P2DT15H` is 9:00 three days
 * before, `-PT15H` is 9:00 the day before and `PT9H` is 9:00 on the day.
 *
 * Throws a RangeError unless `daysBefore` is a whole number, 0 or more.
 */
export function alarmTrigger(daysBefore: number): string {
  if (!Number.isInteger(daysBefore) || daysBefore < 0) {
    throw new RangeError('daysBefore must be a whole number, 0 or more');
  }
  if (daysBefore === 0) return `PT${REMINDER_HOUR}H`;
  const hours = `T${HOURS_PER_DAY - REMINDER_HOUR}H`;
  return daysBefore === 1 ? `-P${hours}` : `-P${daysBefore - 1}D${hours}`;
}

/** True for a character a calendar file may hold as it is: anything but a control character (a tab is fine). */
function isPrintable(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return code === 0x09 || (code >= 0x20 && code !== 0x7f);
}

/**
 * Makes free text safe as the value of a calendar property: backslashes, semicolons and
 * commas are escaped, a line break becomes `\n`, and other control characters are dropped.
 */
export function escapeIcsText(text: string): string {
  const escaped = text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
  return [...escaped].filter(isPrintable).join('');
}

/** How many bytes a character takes in the file, which is written as UTF-8: 1 to 4. */
function byteLength(character: string): number {
  const code = character.codePointAt(0) ?? 0;
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  return code < 0x10000 ? 3 : 4;
}

/**
 * Breaks a long line as the format demands: no line is longer than 75 bytes, and a line
 * that continues the one before starts with a space. A character that takes several bytes
 * (an accent, a currency sign, an emoji) is never cut in half.
 */
export function foldIcsLine(line: string): string {
  const lines: string[] = [];
  let current = '';
  let bytes = 0;
  for (const character of line) {
    const size = byteLength(character);
    if (bytes + size > MAX_LINE_BYTES) {
      lines.push(current);
      // The space that marks a continuation counts towards that line's 75 bytes.
      current = ' ';
      bytes = 1;
    }
    current += character;
    bytes += size;
  }
  lines.push(current);
  return lines.join(LINE_BREAK);
}

/** A calendar day as the format writes it: `2025-06-19` becomes `20250619`. */
function icsDate(date: IsoDate): string {
  return date.replaceAll('-', '');
}

/** A moment in time as the format writes it, in UTC: `20250615T093000Z`. */
function icsTimestamp(moment: Date): string {
  return moment
    .toISOString()
    .replace(/\.\d+Z$/, 'Z')
    .replace(/[-:]/g, '');
}

/** A web address that is safe on a line of its own, or null when the text is not a web address. */
function icsUri(url: string): string | null {
  try {
    const { href, protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? href : null;
  } catch {
    return null;
  }
}

/** What the export needs to know besides the subscriptions themselves. */
export interface IcsOptions {
  /** The first event of each subscription is its first charge on or after this day. */
  today: IsoDate;
  /** How many days before each charge the calendar app should remind. */
  reminderDaysBefore: number;
  /** When the file is made. Every event is stamped with it. */
  now: Date;
  /** The name a calendar app shows for what it imports. */
  calendarName?: string;
  /** Fixes how amounts are written (tests do). Leave it out to follow the device. */
  locale?: string;
}

/** The lines of one event: an all-day entry on the next charge date that repeats with the plan. */
function eventLines(subscription: Subscription, options: IcsOptions): string[] {
  const { name, amountCents, currency, cycle, intervalDays, paymentLabel } = subscription;
  const { reminderDaysBefore, locale } = options;
  const price = formatMoney(amountCents, currency, locale);
  const cancelUrl = icsUri(subscription.cancelUrl);
  const firstCharge = rollForward(subscription, options.today);
  // An all-day event ends at the start of the next day. The standard lets the end be left
  // out, but not every calendar app then shows the event as lasting the day.
  const dayAfter = toIsoDate(addDays(parseIsoDate(firstCharge), 1));

  const description = [
    `${price} ${describeCycle(cycle, intervalDays)}`,
    paymentLabel === '' ? null : `Paid with: ${paymentLabel}`,
    cancelUrl === null ? null : `Cancel or change: ${cancelUrl}`,
  ].filter((line) => line !== null);
  const reminder = `${name} renews ${formatRelativeDay(reminderDaysBefore, locale)}: ${price}`;

  return [
    'BEGIN:VEVENT',
    // The same id every time, so that importing a newer file updates the event instead of
    // adding a second one (in calendar apps that look at it).
    `UID:${subscription.id}@renewly`,
    `DTSTAMP:${icsTimestamp(options.now)}`,
    `DTSTART;VALUE=DATE:${icsDate(firstCharge)}`,
    `DTEND;VALUE=DATE:${icsDate(dayAfter)}`,
    `RRULE:${recurrenceRule(subscription)}`,
    `SUMMARY:${escapeIcsText(`${name}: ${price}`)}`,
    `DESCRIPTION:${escapeIcsText(description.join('\n'))}`,
    `CATEGORIES:${escapeIcsText(subscription.category)}`,
    // A charge does not make anyone busy: leave the day free for other appointments.
    'TRANSP:TRANSPARENT',
    ...(cancelUrl === null ? [] : [`URL:${cancelUrl}`]),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(reminder)}`,
    `TRIGGER:${alarmTrigger(reminderDaysBefore)}`,
    'END:VALARM',
    'END:VEVENT',
  ];
}

/**
 * The text of a calendar file (.ics) with one repeating all-day event per active
 * subscription. Each event starts on the subscription's next charge date, repeats on every
 * charge after it (see `recurrenceRule`) and carries a reminder `reminderDaysBefore` days
 * ahead, at 9:00 in the morning (see `alarmTrigger`).
 *
 * Paused and cancelled subscriptions charge nothing and are left out. Pass a single
 * subscription to export just that one. The events are in the order of their first charge.
 *
 * Throws a RangeError for dates that are not `YYYY-MM-DD`, a custom cycle without a valid
 * `intervalDays` or a `reminderDaysBefore` that is not a whole number, 0 or more.
 */
export function buildIcs(subscriptions: readonly Subscription[], options: IcsOptions): string {
  const events = subscriptions
    .filter((subscription) => subscription.status === 'active')
    .map((subscription) => ({
      firstCharge: rollForward(subscription, options.today),
      name: subscription.name,
      lines: eventLines(subscription, options),
    }))
    .sort(
      (a, b) =>
        a.firstCharge.localeCompare(b.firstCharge) ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Renewly//Subscription charges//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(options.calendarName ?? 'Renewly')}`,
    ...events.flatMap((event) => event.lines),
    'END:VCALENDAR',
  ];
  return lines.map(foldIcsLine).join(LINE_BREAK) + LINE_BREAK;
}

/**
 * A name for the downloaded file: `renewly-subscriptions.ics` for all of them, or one that
 * says which, such as `renewly-netflix.ics`. Only plain letters, digits and dashes are
 * used, so that every system accepts it.
 */
export function icsFileName(subscription?: Pick<Subscription, 'name'>): string {
  if (subscription === undefined) return 'renewly-subscriptions.ics';
  const slug = subscription.name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return `renewly-${slug === '' ? 'subscription' : slug}.ics`;
}
