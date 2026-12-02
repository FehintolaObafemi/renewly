import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  getDate,
  getDaysInMonth,
  isAfter,
  isBefore,
  isLastDayOfMonth,
  setDate,
  startOfMonth,
} from 'date-fns';
import { parseIsoDate, toIsoDate, type IsoDate } from './dates';
import type { Cycle } from './schemas';

/** The parts of a subscription that decide when it is charged. */
export interface ChargeSchedule {
  cycle: Cycle;
  /** Days between charges. Required when `cycle` is "custom", ignored otherwise. */
  intervalDays?: number | undefined;
  nextChargeDate: IsoDate;
  /**
   * Optional hint for month-based cycles: when `nextChargeDate` is the last day of a month,
   * the day-of-month of `startDate` is taken as the real billing day if it is later.
   * That lets a plan billed on the 31st return to the 31st after being stored as Feb 28.
   */
  startDate?: IsoDate | undefined;
}

const DAYS_PER_WEEK = 7;
const MONTHS_PER_CYCLE = { monthly: 1, quarterly: 3, yearly: 12 } as const;

type MonthBasedCycle = keyof typeof MONTHS_PER_CYCLE;

function isMonthBased(cycle: Cycle): cycle is MonthBasedCycle {
  return cycle in MONTHS_PER_CYCLE;
}

/**
 * Days between charges for the cycles that repeat every fixed number of days: 7 for weekly,
 * `intervalDays` for custom. Throws a RangeError for a custom cycle without a valid
 * `intervalDays`. Month-based cycles have no fixed number of days and must not be asked.
 */
export function intervalInDays(schedule: ChargeSchedule): number {
  if (schedule.cycle === 'weekly') return DAYS_PER_WEEK;
  const { intervalDays } = schedule;
  if (intervalDays === undefined || !Number.isInteger(intervalDays) || intervalDays < 1) {
    throw new RangeError('A custom cycle needs intervalDays to be a whole number, 1 or more');
  }
  return intervalDays;
}

/** The day of the month a month-based plan really bills on (may exceed short months). */
function billingDay(schedule: ChargeSchedule, first: Date): number {
  const day = getDate(first);
  if (schedule.startDate === undefined) return day;
  const startDay = getDate(parseIsoDate(schedule.startDate));
  return isLastDayOfMonth(first) ? Math.max(day, startDay) : day;
}

/**
 * The day of the month a monthly, quarterly or yearly plan really bills on, from 1 to 31.
 * It can be later than the day in `nextChargeDate`: a plan billed on the 31st that is
 * stored as Feb 28 still bills on the 31st (see `ChargeSchedule.startDate`). In a month
 * that is too short for it, the charge falls on the last day of that month instead.
 */
export function billingDayOfMonth(schedule: ChargeSchedule): number {
  return billingDay(schedule, parseIsoDate(schedule.nextChargeDate));
}

/**
 * The charge that falls `count` cycles after `first`.
 * Month-based cycles are always measured from `first` rather than from the previous
 * charge, so a short month never drags the billing day down: Jan 31, Feb 28, Mar 31.
 */
function chargeAfter(schedule: ChargeSchedule, first: Date, count: number): Date {
  if (!isMonthBased(schedule.cycle)) {
    return addDays(first, count * intervalInDays(schedule));
  }
  const month = addMonths(startOfMonth(first), count * MONTHS_PER_CYCLE[schedule.cycle]);
  return setDate(month, Math.min(billingDay(schedule, first), getDaysInMonth(month)));
}

/** How many cycles to add to `first` (which is before `today`) to reach today or later. */
function cyclesUntil(schedule: ChargeSchedule, first: Date, today: Date): number {
  if (!isMonthBased(schedule.cycle)) {
    return Math.ceil(differenceInCalendarDays(today, first) / intervalInDays(schedule));
  }
  // The charge in the latest cycle month that is not after today's month is either the
  // answer (when it falls on or after today) or exactly one cycle short of it.
  const monthsApart = differenceInCalendarMonths(today, first);
  const count = Math.floor(monthsApart / MONTHS_PER_CYCLE[schedule.cycle]);
  return isBefore(chargeAfter(schedule, first, count), today) ? count + 1 : count;
}

/**
 * The date of the charge `count` cycles after `schedule.nextChargeDate`
 * (`count` 0 is `nextChargeDate` itself). Month-end safe.
 */
export function addCycles(schedule: ChargeSchedule, count: number): IsoDate {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a whole number, 0 or more');
  }
  return toIsoDate(chargeAfter(schedule, parseIsoDate(schedule.nextChargeDate), count));
}

/**
 * Advances a past `nextChargeDate` by whole cycles to the first charge that is not in the
 * past. A charge due today is not past, so today's date (or any later one) comes back
 * unchanged.
 *
 * Month-end safe: a plan billed on Jan 31 rolls to Feb 28 (Feb 29 in a leap year) and then
 * on to Mar 31, never drifting to the 28th. See `ChargeSchedule.startDate` for how the
 * billing day survives being stored on a short month.
 *
 * Throws a RangeError for dates that are not `YYYY-MM-DD` or a custom cycle without a
 * valid `intervalDays`.
 */
export function rollForward(schedule: ChargeSchedule, today: IsoDate): IsoDate {
  const first = parseIsoDate(schedule.nextChargeDate);
  const now = parseIsoDate(today);
  if (!isBefore(first, now)) return schedule.nextChargeDate;
  return toIsoDate(chargeAfter(schedule, first, cyclesUntil(schedule, first, now)));
}

/**
 * Every charge date from `from` to `to`, both days included, earliest first. A plan
 * charged weekly or every few days appears once for each of its charges.
 *
 * Charges are counted from `schedule.nextChargeDate` with the same rules as `rollForward`,
 * so the dates are month-end safe (Jan 31, Feb 28, Mar 31). `nextChargeDate` is the first
 * charge there is: no date before it is ever returned, even when `from` is earlier. When it
 * is before `from`, whole cycles are skipped to reach the first charge on or after `from`.
 *
 * Returns an empty list when `to` is before `from`. Throws a RangeError for dates that are
 * not `YYYY-MM-DD` or a custom cycle without a valid `intervalDays`.
 */
export function chargeDatesBetween(
  schedule: ChargeSchedule,
  from: IsoDate,
  to: IsoDate,
): IsoDate[] {
  const first = parseIsoDate(schedule.nextChargeDate);
  const start = parseIsoDate(from);
  const end = parseIsoDate(to);

  const dates: IsoDate[] = [];
  let count = isBefore(first, start) ? cyclesUntil(schedule, first, start) : 0;
  let date = chargeAfter(schedule, first, count);
  while (!isAfter(date, end)) {
    dates.push(toIsoDate(date));
    count += 1;
    date = chargeAfter(schedule, first, count);
  }
  return dates;
}
