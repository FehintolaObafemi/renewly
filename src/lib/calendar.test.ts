import { describe, expect, it } from 'vitest';
import { DASHBOARD_TODAY, dashboardSubscriptions } from '../test/dashboardFixture';
import { makeSubscription } from '../test/factories';
import { januaryOffsetMinutes, setTimeZone, TIME_ZONES } from '../test/timeZones';
import {
  buildCalendarMonth,
  DEFAULT_CALENDAR_VIEW,
  firstDayOfWeek,
  MAX_MONTHS_AHEAD,
  monthOf,
  monthsBetween,
  shiftMonth,
  weekdayNames,
  type CalendarMonth,
} from './calendar';

const TODAY = '2025-06-15';

/** The grid as rows of day numbers, with a dot for a slot outside the month. */
const numbers = (calendar: CalendarMonth) =>
  calendar.weeks.map((week) => week.map((day) => day?.dayOfMonth ?? '.').join(' '));

/** Every day of the grid that has charges, as "date: names". */
const chargeDays = (calendar: CalendarMonth) =>
  calendar.weeks
    .flat()
    .filter((day) => day !== null && day.charges.length > 0)
    .map((day) => `${day?.date}: ${day?.charges.map(({ name }) => name).join(', ')}`);

describe('buildCalendarMonth', () => {
  describe('the grid', () => {
    it('lays June 2025 out in weeks that start on Sunday', () => {
      // 1 June 2025 was a Sunday.
      expect(numbers(buildCalendarMonth([], '2025-06-01', TODAY))).toEqual([
        '1 2 3 4 5 6 7',
        '8 9 10 11 12 13 14',
        '15 16 17 18 19 20 21',
        '22 23 24 25 26 27 28',
        '29 30 . . . . .',
      ]);
    });

    it('lays the same month out in weeks that start on Monday', () => {
      expect(numbers(buildCalendarMonth([], '2025-06-01', TODAY, 1))).toEqual([
        '. . . . . . 1',
        '2 3 4 5 6 7 8',
        '9 10 11 12 13 14 15',
        '16 17 18 19 20 21 22',
        '23 24 25 26 27 28 29',
        '30 . . . . . .',
      ]);
    });

    it('lays it out in weeks that start on Saturday', () => {
      expect(numbers(buildCalendarMonth([], '2025-06-01', TODAY, 6))[0]).toBe('. 1 2 3 4 5 6');
    });

    it('needs only four weeks for a February that starts on the first day of the week', () => {
      // 1 February 2026 is a Sunday, and 2026 is not a leap year.
      expect(numbers(buildCalendarMonth([], '2026-02-01', TODAY))).toEqual([
        '1 2 3 4 5 6 7',
        '8 9 10 11 12 13 14',
        '15 16 17 18 19 20 21',
        '22 23 24 25 26 27 28',
      ]);
    });

    it('needs six weeks for a long month that starts late in the week', () => {
      // 1 August 2025 was a Friday.
      const weeks = numbers(buildCalendarMonth([], '2025-08-01', TODAY));
      expect(weeks).toHaveLength(6);
      expect(weeks[0]).toBe('. . . . . 1 2');
      expect(weeks[5]).toBe('31 . . . . . .');
    });

    it('gives a leap February its 29th', () => {
      const days = buildCalendarMonth([], '2028-02-01', TODAY).weeks.flat();
      expect(days.filter((day) => day !== null)).toHaveLength(29);
    });

    it('always has whole weeks of seven, and every day of the month exactly once', () => {
      for (let offset = 0; offset < 48; offset += 1) {
        const month = shiftMonth('2024-01-01', offset);
        for (const weekStartsOn of [0, 1, 6] as const) {
          const calendar = buildCalendarMonth([], month, TODAY, weekStartsOn);
          const days = calendar.weeks.flat().filter((day) => day !== null);

          expect(calendar.weeks.every((week) => week.length === 7)).toBe(true);
          expect(days.map((day) => day.dayOfMonth)).toEqual(days.map((_day, index) => index + 1));
          expect(days.every((day) => monthOf(day.date) === month)).toBe(true);
          expect(monthOf(days.at(-1)?.date ?? '')).toBe(month);
          expect(shiftMonth(month, 1) > (days.at(-1)?.date ?? '')).toBe(true);
          // No week is all blanks.
          expect(calendar.weeks.every((week) => week.some((day) => day !== null))).toBe(true);
        }
      }
    });

    it('takes any day of the month to mean that month', () => {
      const calendar = buildCalendarMonth([], '2025-06-19', TODAY);
      expect(calendar.month).toBe('2025-06-01');
      expect(numbers(calendar)).toEqual(numbers(buildCalendarMonth([], '2025-06-01', TODAY)));
    });

    it('gives every day its date', () => {
      const days = buildCalendarMonth([], '2025-06-01', TODAY).weeks.flat();
      expect(days[0]?.date).toBe('2025-06-01');
      expect(days[8]?.date).toBe('2025-06-09');
      expect(days[29]?.date).toBe('2025-06-30');
    });
  });

  describe('today and the days before it', () => {
    it('marks today, and only today', () => {
      const days = buildCalendarMonth([], '2025-06-01', TODAY).weeks.flat();
      expect(days.filter((day) => day?.isToday).map((day) => day?.date)).toEqual([TODAY]);
    });

    it('marks no day as today in another month', () => {
      const days = buildCalendarMonth([], '2025-07-01', TODAY).weeks.flat();
      expect(days.some((day) => day?.isToday)).toBe(false);
    });

    it('marks the days before today as past', () => {
      const days = buildCalendarMonth([], '2025-06-01', TODAY).weeks.flat();
      const past = days.filter((day) => day?.isPast).map((day) => day?.dayOfMonth);

      expect(past).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    });

    it('marks nothing as past in a later month and everything in an earlier one', () => {
      const later = buildCalendarMonth([], '2025-07-01', TODAY).weeks.flat();
      const earlier = buildCalendarMonth([], '2025-05-01', TODAY).weeks.flat();

      expect(later.some((day) => day?.isPast)).toBe(false);
      expect(earlier.every((day) => day === null || day.isPast)).toBe(true);
    });
  });

  describe('the charges', () => {
    const netflix = makeSubscription({ name: 'Netflix', nextChargeDate: '2025-06-19' });
    const paper = makeSubscription({
      name: 'Sunday paper',
      cycle: 'weekly',
      nextChargeDate: '2025-06-15',
    });

    it('puts every charge on its day', () => {
      const calendar = buildCalendarMonth([netflix, paper], '2025-06-01', TODAY);

      expect(chargeDays(calendar)).toEqual([
        '2025-06-15: Sunday paper',
        '2025-06-19: Netflix',
        '2025-06-22: Sunday paper',
        '2025-06-29: Sunday paper',
      ]);
    });

    it('lists what shares a day from A to Z', () => {
      const sameDay = ['Zoom', 'apple TV', 'Netflix'].map((name) =>
        makeSubscription({ name, nextChargeDate: '2025-06-20' }),
      );

      expect(chargeDays(buildCalendarMonth(sameDay, '2025-06-01', TODAY))).toEqual([
        '2025-06-20: apple TV, Netflix, Zoom',
      ]);
    });

    it('counts a charge that is due today', () => {
      const calendar = buildCalendarMonth([paper], '2025-06-01', TODAY);
      expect(calendar.weeks.flat().find((day) => day?.isToday)?.charges).toHaveLength(1);
    });

    it('shows nothing on the days that have passed', () => {
      // Charged on the 5th of every month. Stored as it was before June's charge was taken.
      const earlier = makeSubscription({ name: 'Xbox', nextChargeDate: '2025-06-05' });
      const calendar = buildCalendarMonth([earlier], '2025-06-01', TODAY);

      expect(chargeDays(calendar)).toEqual([]);
      expect(calendar.charges).toEqual([]);
    });

    it('shows nothing at all in a month that is over', () => {
      const calendar = buildCalendarMonth([netflix, paper], '2025-05-01', TODAY);
      expect(calendar.charges).toEqual([]);
      expect(chargeDays(calendar)).toEqual([]);
    });

    it('shows a later month in full, from its first day to its last', () => {
      const daily = makeSubscription({
        name: 'Daily',
        cycle: 'custom',
        intervalDays: 1,
        nextChargeDate: '2025-06-01',
      });

      expect(buildCalendarMonth([daily], '2025-07-01', TODAY).charges).toHaveLength(31);
      // And the current month from today: the 15th to the 30th.
      expect(buildCalendarMonth([daily], '2025-06-01', TODAY).charges).toHaveLength(16);
    });

    it('never lets a charge spill into the month before or after', () => {
      const firstAndLast = [
        makeSubscription({ name: 'First', cycle: 'yearly', nextChargeDate: '2025-08-01' }),
        makeSubscription({ name: 'Last', cycle: 'yearly', nextChargeDate: '2025-06-30' }),
      ];

      expect(chargeDays(buildCalendarMonth(firstAndLast, '2025-07-01', TODAY))).toEqual([]);
      expect(chargeDays(buildCalendarMonth(firstAndLast, '2025-06-01', TODAY))).toEqual([
        '2025-06-30: Last',
      ]);
      expect(chargeDays(buildCalendarMonth(firstAndLast, '2025-08-01', TODAY))).toEqual([
        '2025-08-01: First',
      ]);
    });

    it('puts a plan billed on the 31st on the last day of a shorter month', () => {
      const plan = makeSubscription({
        name: 'Gym',
        nextChargeDate: '2025-07-31',
        startDate: '2024-07-31',
      });

      expect(chargeDays(buildCalendarMonth([plan], '2026-02-01', TODAY))).toEqual([
        '2026-02-28: Gym',
      ]);
      expect(chargeDays(buildCalendarMonth([plan], '2028-02-01', TODAY))).toEqual([
        '2028-02-29: Gym',
      ]);
    });

    it('finds a yearly plan in its month, years ahead', () => {
      const office = makeSubscription({
        name: 'Microsoft 365',
        cycle: 'yearly',
        nextChargeDate: '2025-08-18',
      });

      expect(chargeDays(buildCalendarMonth([office], '2031-08-01', TODAY))).toEqual([
        '2031-08-18: Microsoft 365',
      ]);
      expect(chargeDays(buildCalendarMonth([office], '2031-07-01', TODAY))).toEqual([]);
    });

    it('leaves out paused and cancelled subscriptions', () => {
      const subscriptions = [
        makeSubscription({ name: 'Gym', status: 'paused', nextChargeDate: '2025-06-20' }),
        makeSubscription({ name: 'Dropbox', status: 'cancelled', nextChargeDate: '2025-06-21' }),
        netflix,
      ];

      expect(chargeDays(buildCalendarMonth(subscriptions, '2025-06-01', TODAY))).toEqual([
        '2025-06-19: Netflix',
      ]);
    });

    it('lists the month’s charges in one go, earliest first', () => {
      const calendar = buildCalendarMonth([netflix, paper], '2025-06-01', TODAY);

      expect(calendar.charges.map(({ date, name }) => `${date} ${name}`)).toEqual([
        '2025-06-15 Sunday paper',
        '2025-06-19 Netflix',
        '2025-06-22 Sunday paper',
        '2025-06-29 Sunday paper',
      ]);
      expect(calendar.weeks.flat().flatMap((day) => day?.charges ?? [])).toEqual(calendar.charges);
    });

    it('shows the dashboard fixture’s June as the lib tests of the dashboard expect', () => {
      const calendar = buildCalendarMonth(dashboardSubscriptions(), '2025-06-01', DASHBOARD_TODAY);

      expect(chargeDays(calendar)).toEqual([
        '2025-06-15: Sunday paper',
        '2025-06-17: Spotify',
        '2025-06-19: Netflix',
        '2025-06-21: The Times',
        '2025-06-22: Sunday paper',
        '2025-06-24: Disney+',
        '2025-06-29: Sunday paper',
        '2025-06-30: iCloud+, The Guardian',
      ]);
    });

    it('does not change the list it is given', () => {
      const subscriptions = Object.freeze([netflix, paper]);
      const copy = structuredClone(subscriptions);
      buildCalendarMonth(subscriptions, '2025-06-01', TODAY);
      expect(subscriptions).toEqual(copy);
    });
  });

  it.each([
    ['the month', 'June 2025', TODAY],
    ['today', '2025-06-01', 'today'],
  ])('throws a RangeError when %s is not a date', (_label, month, today) => {
    expect(() => buildCalendarMonth([], month, today)).toThrow(RangeError);
  });

  describe.each(TIME_ZONES)('in the %s time zone', (timeZone, offsetMinutes) => {
    it('lays the months out the same as everywhere else', () => {
      setTimeZone(timeZone);
      expect(januaryOffsetMinutes()).toBe(offsetMinutes);

      expect(numbers(buildCalendarMonth([], '2025-06-01', TODAY))[0]).toBe('1 2 3 4 5 6 7');
      expect(numbers(buildCalendarMonth([], '2025-08-01', TODAY))[0]).toBe('. . . . . 1 2');
      // Months in which the clocks change, here or there.
      expect(numbers(buildCalendarMonth([], '2025-03-01', TODAY))).toHaveLength(6);
      expect(numbers(buildCalendarMonth([], '2025-11-01', TODAY))[0]).toBe('. . . . . . 1');
      expect(
        chargeDays(buildCalendarMonth(dashboardSubscriptions(), '2025-07-01', DASHBOARD_TODAY)),
      ).toEqual([
        '2025-07-05: Xbox Game Pass',
        '2025-07-06: Sunday paper',
        '2025-07-13: Sunday paper',
        '2025-07-15: Phone plan',
        '2025-07-17: Spotify',
        '2025-07-19: Netflix, The Times',
        '2025-07-20: Sunday paper',
        '2025-07-24: Disney+',
        '2025-07-27: Sunday paper',
        '2025-07-30: The Guardian',
        '2025-07-31: iCloud+',
      ]);
    });
  });
});

describe('monthOf', () => {
  it.each([
    ['2025-06-15', '2025-06-01'],
    ['2025-06-01', '2025-06-01'],
    ['2025-06-30', '2025-06-01'],
    ['2024-02-29', '2024-02-01'],
    ['2025-12-31', '2025-12-01'],
  ])('finds the month of %s: %s', (date, month) => {
    expect(monthOf(date)).toBe(month);
  });

  it('throws a RangeError for anything that is not a date', () => {
    expect(() => monthOf('2025-06')).toThrow(RangeError);
  });
});

describe('shiftMonth', () => {
  it.each([
    ['2025-06-01', 1, '2025-07-01'],
    ['2025-06-01', -1, '2025-05-01'],
    ['2025-06-01', 0, '2025-06-01'],
    ['2025-12-01', 1, '2026-01-01'],
    ['2025-01-01', -1, '2024-12-01'],
    ['2025-06-01', 120, '2035-06-01'],
    ['2025-01-31', 1, '2025-02-01'],
    ['2025-03-31', -1, '2025-02-01'],
  ])('moves %s by %i months to %s', (month, count, expected) => {
    expect(shiftMonth(month, count)).toBe(expected);
  });

  it.each([0.5, Number.NaN])('throws a RangeError for a count of %s', (count) => {
    expect(() => shiftMonth('2025-06-01', count)).toThrow(RangeError);
  });
});

describe('monthsBetween', () => {
  it.each([
    ['2025-06-01', '2025-06-30', 0],
    ['2025-06-30', '2025-07-01', 1],
    ['2025-06-01', '2026-06-01', 12],
    ['2025-06-15', '2025-05-20', -1],
    ['2025-12-31', '2026-01-01', 1],
  ])('counts from %s to %s as %i', (from, to, months) => {
    expect(monthsBetween(from, to)).toBe(months);
  });
});

describe('firstDayOfWeek', () => {
  it.each([
    ['en-US', 0],
    ['en-CA', 0],
    ['ja-JP', 0],
    ['en-GB', 1],
    ['de-DE', 1],
    ['fr-FR', 1],
    ['ar-EG', 6],
  ])('knows that a week in %s starts on day %i', (locale, day) => {
    expect(firstDayOfWeek(locale)).toBe(day);
  });

  it('follows the device when no locale is given', () => {
    const device = new Intl.DateTimeFormat().resolvedOptions().locale;
    expect(firstDayOfWeek()).toBe(firstDayOfWeek(device));
  });

  it('falls back to Sunday for a locale it cannot read', () => {
    expect(firstDayOfWeek('not a locale')).toBe(0);
  });
});

describe('weekdayNames', () => {
  it('names the days from Sunday', () => {
    expect(weekdayNames(0, 'en-US')).toEqual([
      { short: 'Sun', long: 'Sunday' },
      { short: 'Mon', long: 'Monday' },
      { short: 'Tue', long: 'Tuesday' },
      { short: 'Wed', long: 'Wednesday' },
      { short: 'Thu', long: 'Thursday' },
      { short: 'Fri', long: 'Friday' },
      { short: 'Sat', long: 'Saturday' },
    ]);
  });

  it('names the days from whichever day the week starts on', () => {
    expect(weekdayNames(1, 'en-US').map(({ short }) => short)).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ]);
    expect(weekdayNames(6, 'en-US')[0]).toEqual({ short: 'Sat', long: 'Saturday' });
  });

  it('names them in the language it is given', () => {
    expect(weekdayNames(1, 'de-DE')[0]).toEqual({ short: 'Mo', long: 'Montag' });
  });

  it.each(TIME_ZONES)('names the same days in the %s time zone', (timeZone) => {
    setTimeZone(timeZone);
    expect(weekdayNames(0, 'en-US').map(({ short }) => short)).toEqual([
      'Sun',
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
    ]);
  });
});

describe('the calendar screen’s starting point', () => {
  it('is the current month with nothing picked', () => {
    expect(DEFAULT_CALENDAR_VIEW).toEqual({ month: null, selectedDate: null });
  });

  it('can be turned ten years ahead', () => {
    expect(MAX_MONTHS_AHEAD).toBe(120);
  });
});
