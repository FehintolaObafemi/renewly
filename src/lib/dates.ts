import { format, isValid, parseISO } from 'date-fns';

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
