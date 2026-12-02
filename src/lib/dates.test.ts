import { describe, expect, it } from 'vitest';
import { januaryOffsetMinutes, TIME_ZONES, setTimeZone } from '../test/timeZones';
import {
  daysBetween,
  formatDate,
  formatLongDate,
  formatMonth,
  formatRelativeDay,
  formatShortDate,
  isIsoDate,
  parseIsoDate,
  todayIso,
  toIsoDate,
} from './dates';

describe('isIsoDate', () => {
  it.each(['2025-01-31', '2024-02-29', '1999-12-31', '2025-12-01'])('accepts %s', (value) => {
    expect(isIsoDate(value)).toBe(true);
  });

  it.each([
    ['an impossible day', '2025-02-30'],
    ['Feb 29 outside a leap year', '2025-02-29'],
    ['month 13', '2025-13-01'],
    ['day 0', '2025-01-00'],
    ['a missing leading zero', '2025-1-5'],
    ['a date with a time', '2025-01-31T00:00:00Z'],
    ['slashes', '2025/01/31'],
    ['day-first order', '31-01-2025'],
    ['an ISO week date', '2025-W05'],
    ['a compact date', '20250131'],
    ['an empty string', ''],
    ['surrounding spaces', ' 2025-01-31 '],
  ])('rejects %s', (_label, value) => {
    expect(isIsoDate(value)).toBe(false);
  });

  it.each([null, undefined, 20250131, new Date(2025, 0, 31), {}])(
    'rejects the non-string %s',
    (value) => {
      expect(isIsoDate(value)).toBe(false);
    },
  );
});

describe('parseIsoDate', () => {
  it('returns local midnight on the given calendar day', () => {
    const date = parseIsoDate('2025-01-31');
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2025, 0, 31]);
    expect([date.getHours(), date.getMinutes(), date.getSeconds()]).toEqual([0, 0, 0]);
  });

  it('throws a RangeError for anything that is not a real YYYY-MM-DD date', () => {
    expect(() => parseIsoDate('2025-02-30')).toThrow(RangeError);
    expect(() => parseIsoDate('tomorrow')).toThrow(/YYYY-MM-DD/);
  });
});

describe('toIsoDate', () => {
  it('formats the local calendar day with zero padding', () => {
    expect(toIsoDate(new Date(2025, 0, 5))).toBe('2025-01-05');
    expect(toIsoDate(new Date(2025, 11, 31, 23, 59, 59))).toBe('2025-12-31');
  });
});

describe('todayIso', () => {
  it('uses the local calendar day of the given moment', () => {
    expect(todayIso(new Date(2025, 5, 15, 0, 0, 1))).toBe('2025-06-15');
    expect(todayIso(new Date(2025, 5, 15, 23, 59, 59))).toBe('2025-06-15');
  });

  it('defaults to the current moment', () => {
    expect(isIsoDate(todayIso())).toBe(true);
  });
});

describe('daysBetween', () => {
  it.each([
    ['2025-06-15', '2025-06-15', 0],
    ['2025-06-15', '2025-06-16', 1],
    ['2025-06-15', '2025-06-29', 14],
    ['2025-06-15', '2025-06-14', -1],
    ['2024-02-28', '2024-03-01', 2],
    ['2025-02-28', '2025-03-01', 1],
    ['2025-12-31', '2026-01-01', 1],
    ['2025-01-01', '2026-01-01', 365],
    ['2024-01-01', '2025-01-01', 366],
  ])('counts from %s to %s as %i days', (from, to, days) => {
    expect(daysBetween(from, to)).toBe(days);
  });

  it('counts whole days across a daylight-saving change', () => {
    setTimeZone('America/Los_Angeles');
    // Clocks go forward on 9 March 2025 and back on 2 November 2025.
    expect(daysBetween('2025-03-08', '2025-03-10')).toBe(2);
    expect(daysBetween('2025-11-01', '2025-11-03')).toBe(2);
  });

  it('throws a RangeError for a malformed date', () => {
    expect(() => daysBetween('2025-06-15', 'tomorrow')).toThrow(RangeError);
  });
});

describe('formatDate', () => {
  it('writes the weekday, day, month and year', () => {
    expect(formatDate('2026-12-15', 'en-US')).toBe('Tue, Dec 15, 2026');
    expect(formatDate('2024-02-29', 'en-US')).toBe('Thu, Feb 29, 2024');
  });

  it('follows the locale it is given', () => {
    expect(formatDate('2026-12-15', 'en-GB')).toBe('Tue, 15 Dec 2026');
  });

  it.each(TIME_ZONES)('shows the same day in the %s time zone', (timeZone) => {
    setTimeZone(timeZone);
    expect(formatDate('2025-01-01', 'en-US')).toBe('Wed, Jan 1, 2025');
    expect(formatDate('2025-12-31', 'en-US')).toBe('Wed, Dec 31, 2025');
  });
});

describe('formatShortDate', () => {
  it('writes the weekday, day and month, without the year', () => {
    expect(formatShortDate('2025-06-19', 'en-US')).toBe('Thu, Jun 19');
    expect(formatShortDate('2024-02-29', 'en-US')).toBe('Thu, Feb 29');
    expect(formatShortDate('2026-01-01', 'en-US')).toBe('Thu, Jan 1');
  });

  it('follows the locale it is given', () => {
    expect(formatShortDate('2025-06-19', 'en-GB')).toBe('Thu 19 Jun');
  });

  it('follows the device when no locale is given', () => {
    expect(formatShortDate('2025-06-19')).toBe(
      new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }).format(new Date(2025, 5, 19)),
    );
  });

  it('throws a RangeError for anything that is not a real date', () => {
    expect(() => formatShortDate('2025-02-30', 'en-US')).toThrow(RangeError);
  });

  it.each(TIME_ZONES)('shows the same day in the %s time zone', (timeZone) => {
    setTimeZone(timeZone);
    expect(formatShortDate('2025-01-01', 'en-US')).toBe('Wed, Jan 1');
    expect(formatShortDate('2025-12-31', 'en-US')).toBe('Wed, Dec 31');
  });
});

describe('formatLongDate', () => {
  it('writes the weekday, the month and the day in full, without the year', () => {
    expect(formatLongDate('2026-12-05', 'en-US')).toBe('Saturday, December 5');
    expect(formatLongDate('2024-02-29', 'en-US')).toBe('Thursday, February 29');
    expect(formatLongDate('2025-06-15', 'en-US')).toBe('Sunday, June 15');
  });

  it('follows the locale it is given', () => {
    expect(formatLongDate('2026-12-05', 'en-GB')).toBe('Saturday 5 December');
    expect(formatLongDate('2026-12-05', 'de-DE')).toBe('Samstag, 5. Dezember');
  });

  it('follows the device when no locale is given', () => {
    expect(formatLongDate('2026-12-05')).toBe(
      new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(
        new Date(2026, 11, 5),
      ),
    );
  });

  it('throws a RangeError for anything that is not a real date', () => {
    expect(() => formatLongDate('2025-02-30', 'en-US')).toThrow(RangeError);
  });

  it.each(TIME_ZONES)('shows the same day in the %s time zone', (timeZone) => {
    setTimeZone(timeZone);
    expect(formatLongDate('2025-01-01', 'en-US')).toBe('Wednesday, January 1');
    expect(formatLongDate('2025-12-31', 'en-US')).toBe('Wednesday, December 31');
  });
});

describe('formatMonth', () => {
  it('writes the month and the year in full', () => {
    expect(formatMonth('2025-06-01', 'long', 'en-US')).toBe('June 2025');
    expect(formatMonth('2026-01-01', 'long', 'en-US')).toBe('January 2026');
  });

  it('writes just a few letters when asked for the short form', () => {
    expect(formatMonth('2025-06-01', 'short', 'en-US')).toBe('Jun');
    expect(formatMonth('2025-09-01', 'short', 'en-US')).toBe('Sep');
  });

  it('names the month of any day in it', () => {
    expect(formatMonth('2025-06-30', 'long', 'en-US')).toBe('June 2025');
    expect(formatMonth('2024-02-29', 'short', 'en-US')).toBe('Feb');
  });

  it('follows the locale it is given', () => {
    expect(formatMonth('2025-06-01', 'long', 'de-DE')).toBe('Juni 2025');
    expect(formatMonth('2025-03-01', 'short', 'fr-FR')).toBe('mars');
  });

  it('writes the long form, in the device’s language, unless told otherwise', () => {
    expect(formatMonth('2025-06-01')).toBe(
      new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(
        new Date(2025, 5, 1),
      ),
    );
  });

  it('throws a RangeError for anything that is not a real date', () => {
    expect(() => formatMonth('2025-06', 'long', 'en-US')).toThrow(RangeError);
  });

  it.each(TIME_ZONES)('names the same month in the %s time zone', (timeZone) => {
    setTimeZone(timeZone);
    expect(formatMonth('2025-01-01', 'long', 'en-US')).toBe('January 2025');
    expect(formatMonth('2025-12-31', 'long', 'en-US')).toBe('December 2025');
    expect(formatMonth('2025-03-01', 'short', 'en-US')).toBe('Mar');
  });
});

describe('formatRelativeDay', () => {
  it.each([
    [0, 'today'],
    [1, 'tomorrow'],
    [2, 'in 2 days'],
    [14, 'in 14 days'],
    [-1, 'yesterday'],
    [-3, '3 days ago'],
  ])('says %i days as "%s"', (days, text) => {
    expect(formatRelativeDay(days, 'en-US')).toBe(text);
  });

  it('follows the locale it is given, each time it is asked', () => {
    expect(formatRelativeDay(3, 'de-DE')).toBe('in 3 Tagen');
    expect(formatRelativeDay(3, 'en-US')).toBe('in 3 days');
    expect(formatRelativeDay(1, 'de-DE')).toBe('morgen');
    expect(formatRelativeDay(1, 'fr-FR')).toBe('demain');
  });

  it('follows the device when no locale is given', () => {
    expect(formatRelativeDay(5)).toBe(
      new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(5, 'day'),
    );
  });
});

describe.each(TIME_ZONES)('in the %s time zone', (timeZone, offsetMinutes) => {
  it('parses and formats every day of a leap year without shifting it', () => {
    setTimeZone(timeZone);
    expect(januaryOffsetMinutes()).toBe(offsetMinutes);

    const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    daysInMonth.forEach((days, monthIndex) => {
      for (let day = 1; day <= days; day += 1) {
        const month = String(monthIndex + 1).padStart(2, '0');
        const value = `2024-${month}-${String(day).padStart(2, '0')}`;
        const parsed = parseIsoDate(value);
        expect(parsed.getDate()).toBe(day);
        expect(parsed.getMonth()).toBe(monthIndex);
        expect(toIsoDate(parsed)).toBe(value);
      }
    });
  });
});
