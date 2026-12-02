import { differenceInCalendarDays, format, isValid, parseISO } from 'date-fns';

/**
 * A calendar date written as `YYYY-MM-DD`, with no time and no time zone.
 * Every date in the data model uses this form, so it sorts and compares as plain text.
 */
export type IsoDate = string;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date written as `YYYY-MM-DD` (so `2025-02-30` is rejected). */
export function isIsoDate(value: unknown): value is IsoDate {
  return typeof value === 'string' && ISO_DATE_PATTERN.test(value) && isValid(parseISO(value));
}

/**
 * Parses `YYYY-MM-DD` as midnight local time, so calendar maths never shifts the day.
 * (`new Date('2025-01-31')` would parse as UTC and land on the 30th west of Greenwich.)
 * Throws a RangeError for anything that is not a real `YYYY-MM-DD` date.
 */
export function parseIsoDate(value: IsoDate): Date {
  if (!isIsoDate(value)) {
    throw new RangeError(`Expected a date as YYYY-MM-DD but received "${String(value)}"`);
  }
  return parseISO(value);
}

/** Formats the local calendar day of `date` as `YYYY-MM-DD`. */
export function toIsoDate(date: Date): IsoDate {
  return format(date, 'yyyy-MM-dd');
}

/** Today's date on the user's own calendar. Pass `now` in tests. */
export function todayIso(now: Date = new Date()): IsoDate {
  return toIsoDate(now);
}

/** Whole calendar days from `from` to `to`: 1 for tomorrow, 0 for the same day, negative for the past. */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return differenceInCalendarDays(parseIsoDate(to), parseIsoDate(from));
}

/**
 * A date for people: "Tue, Dec 15, 2026" in US English. Pass `locale` to fix the format
 * (tests do); leave it out to follow the device.
 */
export function formatDate(value: IsoDate, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(parseIsoDate(value));
}

/**
 * A date without its year, for lists that only look a few weeks ahead: "Thu, Jun 19" in US
 * English. Pass `locale` to fix the format; leave it out to follow the device.
 */
export function formatShortDate(value: IsoDate, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(parseIsoDate(value));
}

/**
 * A date written out in full but without its year, for a heading under a month that is
 * already named: "Saturday, December 5" in US English. Pass `locale` to fix the format;
 * leave it out to follow the device.
 */
export function formatLongDate(value: IsoDate, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(parseIsoDate(value));
}

/**
 * The month a date falls in: "June 2025" in US English, or just "Jun" with `width` "short"
 * (for the cramped labels under a chart). Pass `locale` to fix the format; leave it out to
 * follow the device.
 */
export function formatMonth(
  value: IsoDate,
  width: 'long' | 'short' = 'long',
  locale?: string,
): string {
  const options: Intl.DateTimeFormatOptions =
    width === 'long' ? { month: 'long', year: 'numeric' } : { month: 'short' };
  return new Intl.DateTimeFormat(locale, options).format(parseIsoDate(value));
}

// Making a formatter is slow and a list of charges asks for one per row, so they are kept.
// (Only this kind: a date formatter is tied to the time zone it was made in.)
const relativeDayFormatters = new Map<string, Intl.RelativeTimeFormat>();

/** A number of days as people say it: "today", "tomorrow", "in 14 days", "3 days ago". */
export function formatRelativeDay(days: number, locale?: string): string {
  const key = locale ?? '';
  let formatter = relativeDayFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    relativeDayFormatters.set(key, formatter);
  }
  return formatter.format(days, 'day');
}
