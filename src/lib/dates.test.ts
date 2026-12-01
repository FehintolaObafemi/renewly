import { describe, expect, it } from 'vitest';
import { januaryOffsetMinutes, TIME_ZONES, setTimeZone } from '../test/timeZones';
import { isIsoDate, parseIsoDate, todayIso, toIsoDate } from './dates';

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
