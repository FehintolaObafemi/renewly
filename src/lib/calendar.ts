import {
  addMonths,
  differenceInCalendarMonths,
  endOfMonth,
  getDay,
  getDaysInMonth,
  startOfMonth,
} from 'date-fns';
import { parseIsoDate, toIsoDate, type IsoDate } from './dates';
import type { Subscription } from './schemas';
import { chargesBetween, type Charge } from './upcoming';

/** A day of the week as JavaScript numbers it: 0 is Sunday, 6 is Saturday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const DAYS_PER_WEEK = 7;

/** What `Intl.Locale` knows about weeks. Browsers offer it as a method, older ones as a property. */
interface LocaleWithWeekInfo extends Intl.Locale {
  getWeekInfo?: () => { firstDay?: number };
  weekInfo?: { firstDay?: number };
}

/**
 * The day a week starts on where the reader lives: Sunday in the United States, Monday in
 * most of Europe, Saturday in Egypt. Pass `locale` to fix it (tests do); leave it out to
 * follow the device. Falls back to Sunday where the browser cannot tell.
 */
export function firstDayOfWeek(locale?: string): Weekday {
  try {
    const tag = locale ?? new Intl.DateTimeFormat().resolvedOptions().locale;
    const info: LocaleWithWeekInfo = new Intl.Locale(tag);
    // Intl counts Monday as 1 and Sunday as 7.
    const firstDay = (info.getWeekInfo?.() ?? info.weekInfo)?.firstDay;
    if (typeof firstDay === 'number' && Number.isInteger(firstDay) && firstDay >= 1) {
      return (firstDay % DAYS_PER_WEEK) as Weekday;
    }
  } catch {
    // An unknown locale, or a browser without week information: use the fallback.
  }
  return 0;
}

/** The name of a day of the week, in a few letters and in full: "Sun" and "Sunday". */
export interface WeekdayName {
  short: string;
  long: string;
}

/**
 * The seven days of the week in the order a calendar shows them, starting with
 * `weekStartsOn`. Pass `locale` to fix the language; leave it out to follow the device.
 */
export function weekdayNames(weekStartsOn: Weekday, locale?: string): WeekdayName[] {
  const short = new Intl.DateTimeFormat(locale, { weekday: 'short' });
  const long = new Intl.DateTimeFormat(locale, { weekday: 'long' });
  return Array.from({ length: DAYS_PER_WEEK }, (_, index) => {
    // 7 January 2024 was a Sunday, so the 7th to the 13th are a week that starts on one.
    const day = new Date(2024, 0, 7 + ((weekStartsOn + index) % DAYS_PER_WEEK));
    return { short: short.format(day), long: long.format(day) };
  });
}

/** The month a date falls in, written as its first day: `2025-06-15` gives `2025-06-01`. */
export function monthOf(date: IsoDate): IsoDate {
  return toIsoDate(startOfMonth(parseIsoDate(date)));
}

/** The month `count` months after `month` (before it, when `count` is negative), as its first day. */
export function shiftMonth(month: IsoDate, count: number): IsoDate {
  if (!Number.isInteger(count)) throw new RangeError('count must be a whole number');
  return toIsoDate(addMonths(startOfMonth(parseIsoDate(month)), count));
}

/** How many calendar months `to` is after `from`: 1 from any day of May to any day of June. */
export function monthsBetween(from: IsoDate, to: IsoDate): number {
  return differenceInCalendarMonths(parseIsoDate(to), parseIsoDate(from));
}

/** One day of a month on the calendar. */
export interface CalendarDay {
  date: IsoDate;
  /** The number on the calendar: 1 to 31. */
  dayOfMonth: number;
  isToday: boolean;
  /** Before today. The calendar looks ahead, so a day that has passed has no charges. */
  isPast: boolean;
  /** What is charged on this day, A to Z. Empty for most days. */
  charges: Charge[];
}

/** One month laid out as a calendar shows it. */
export interface CalendarMonth {
  /** The first day of the month. */
  month: IsoDate;
  /**
   * The month in rows of seven, one row per week, each starting on the chosen first day of
   * the week. A slot before the 1st or after the last day of the month is `null`.
   */
  weeks: (CalendarDay | null)[][];
  /** Every charge in the month from today on, earliest first. */
  charges: Charge[];
}

/**
 * Lays one month out as a grid of weeks and puts every charge still to come on its day.
 *
 * The calendar looks ahead, like the rest of the app: charges are listed from `today` on,
 * so the days of the current month that have passed are empty, and so is every day of an
 * earlier month. Paused and cancelled subscriptions charge nothing and are left out.
 *
 * `month` can be any day of the month to show. Throws a RangeError for dates that are not
 * `YYYY-MM-DD`.
 */
export function buildCalendarMonth(
  subscriptions: readonly Subscription[],
  month: IsoDate,
  today: IsoDate,
  weekStartsOn: Weekday = 0,
): CalendarMonth {
  // Dates are compared as text below, which only works for real dates: check this one first.
  parseIsoDate(today);
  const firstDate = startOfMonth(parseIsoDate(month));
  const first = toIsoDate(firstDate);
  const last = toIsoDate(endOfMonth(firstDate));

  const charges = chargesBetween(subscriptions, today > first ? today : first, last);
  const chargesByDate = new Map<IsoDate, Charge[]>();
  for (const charge of charges) {
    const sameDay = chargesByDate.get(charge.date);
    if (sameDay) sameDay.push(charge);
    else chargesByDate.set(charge.date, [charge]);
  }

  const slots: (CalendarDay | null)[] = [];
  const blanksBefore = (getDay(firstDate) - weekStartsOn + DAYS_PER_WEEK) % DAYS_PER_WEEK;
  for (let blank = 0; blank < blanksBefore; blank += 1) slots.push(null);
  const yearAndMonth = first.slice(0, 8);
  for (let dayOfMonth = 1; dayOfMonth <= getDaysInMonth(firstDate); dayOfMonth += 1) {
    const date = `${yearAndMonth}${String(dayOfMonth).padStart(2, '0')}`;
    slots.push({
      date,
      dayOfMonth,
      isToday: date === today,
      isPast: date < today,
      charges: chargesByDate.get(date) ?? [],
    });
  }
  while (slots.length % DAYS_PER_WEEK !== 0) slots.push(null);

  const weeks: (CalendarDay | null)[][] = [];
  for (let start = 0; start < slots.length; start += DAYS_PER_WEEK) {
    weeks.push(slots.slice(start, start + DAYS_PER_WEEK));
  }
  return { month: first, weeks, charges };
}

/** Which month the calendar screen shows and which of its days is picked. */
export interface CalendarView {
  /** The first day of the month on show, or null for the current month, whichever that is. */
  month: IsoDate | null;
  /** The day whose charges are listed, or null to let the screen pick the next one due. */
  selectedDate: IsoDate | null;
}

/** The calendar as it opens: the current month, with the next day that has a charge picked. */
export const DEFAULT_CALENDAR_VIEW: CalendarView = { month: null, selectedDate: null };

/** How far ahead the calendar can be turned: ten years. */
export const MAX_MONTHS_AHEAD = 120;
