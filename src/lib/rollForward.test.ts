import { addDays, addMonths, isBefore, parseISO } from 'date-fns';
import { describe, expect, it } from 'vitest';
import { makeSubscription } from '../test/factories';
import { januaryOffsetMinutes, setTimeZone, TIME_ZONES } from '../test/timeZones';
import { toIsoDate } from './dates';
import {
  addCycles,
  billingDayOfMonth,
  chargeDatesBetween,
  intervalInDays,
  rollForward,
  type ChargeSchedule,
} from './rollForward';
import type { Cycle } from './schemas';

function schedule(
  cycle: Cycle,
  nextChargeDate: string,
  extra: Partial<ChargeSchedule> = {},
): ChargeSchedule {
  return { cycle, nextChargeDate, ...extra };
}

const everyDays = (intervalDays: number, nextChargeDate: string): ChargeSchedule =>
  schedule('custom', nextChargeDate, { intervalDays });

describe('rollForward', () => {
  describe('dates that are not in the past', () => {
    const today = '2025-06-15';
    const schedules: ChargeSchedule[] = [
      schedule('weekly', today),
      schedule('monthly', today),
      schedule('quarterly', today),
      schedule('yearly', today),
      everyDays(10, today),
    ];

    it.each(schedules)('keeps a $cycle charge that is due today', (due) => {
      expect(rollForward(due, today)).toBe(today);
    });

    it.each(schedules)('keeps a $cycle charge that is still to come', (due) => {
      expect(rollForward({ ...due, nextChargeDate: '2025-06-16' }, today)).toBe('2025-06-16');
      expect(rollForward({ ...due, nextChargeDate: '2031-01-31' }, today)).toBe('2031-01-31');
    });
  });

  describe('weekly', () => {
    it.each([
      ['yesterday', '2025-06-14', '2025-06-15', '2025-06-21'],
      ['exactly one week ago', '2025-06-08', '2025-06-15', '2025-06-15'],
      ['eight days ago', '2025-06-07', '2025-06-15', '2025-06-21'],
      ['exactly two weeks ago', '2025-06-01', '2025-06-15', '2025-06-15'],
      ['across a leap day', '2024-02-26', '2024-03-01', '2024-03-04'],
      ['across a new year', '2024-12-27', '2024-12-30', '2025-01-03'],
      ['across a US daylight-saving change', '2025-03-05', '2025-03-08', '2025-03-12'],
    ])('rolls a charge from %s', (_label, nextChargeDate, today, expected) => {
      expect(rollForward(schedule('weekly', nextChargeDate), today)).toBe(expected);
    });

    it('keeps the weekday however far in the past the date is', () => {
      // 1 January 2020 was a Wednesday and 15 June 2025 a Sunday.
      const rolled = rollForward(schedule('weekly', '2020-01-01'), '2025-06-15');
      expect(rolled).toBe('2025-06-18');
      expect(parseISO(rolled).getDay()).toBe(3);
    });
  });

  describe('monthly', () => {
    it.each([
      ['2025-05-15', '2025-06-01', '2025-06-15'],
      ['2025-05-15', '2025-06-15', '2025-06-15'],
      ['2025-05-15', '2025-06-16', '2025-07-15'],
      ['2025-01-15', '2025-06-20', '2025-07-15'],
      ['2024-12-15', '2025-01-01', '2025-01-15'],
      ['2025-05-01', '2025-05-02', '2025-06-01'],
    ])('rolls %s to the same day of a later month (today %s)', (next, today, expected) => {
      expect(rollForward(schedule('monthly', next), today)).toBe(expected);
    });

    it('rolls Jan 31 to Feb 28 in a normal year', () => {
      expect(rollForward(schedule('monthly', '2025-01-31'), '2025-02-01')).toBe('2025-02-28');
    });

    it('rolls Jan 31 to Feb 29 in a leap year', () => {
      expect(rollForward(schedule('monthly', '2024-01-31'), '2024-02-10')).toBe('2024-02-29');
    });

    it('treats the shortened date as due on the day itself', () => {
      expect(rollForward(schedule('monthly', '2025-01-31'), '2025-02-28')).toBe('2025-02-28');
      expect(rollForward(schedule('monthly', '2024-01-31'), '2024-02-29')).toBe('2024-02-29');
    });

    it('returns to the 31st after a short month instead of drifting to the 28th', () => {
      const jan31 = schedule('monthly', '2025-01-31');
      expect(rollForward(jan31, '2025-03-01')).toBe('2025-03-31');
      expect(rollForward(jan31, '2025-04-01')).toBe('2025-04-30');
      expect(rollForward(jan31, '2025-05-01')).toBe('2025-05-31');
    });

    it.each([
      ['2025-01-30', '2025-02-01', '2025-02-28'],
      ['2024-01-30', '2024-02-01', '2024-02-29'],
      ['2025-01-29', '2025-02-01', '2025-02-28'],
      ['2024-01-29', '2024-02-01', '2024-02-29'],
      ['2025-01-28', '2025-02-01', '2025-02-28'],
      ['2025-08-31', '2025-09-01', '2025-09-30'],
      ['2025-03-31', '2025-04-01', '2025-04-30'],
      ['2024-12-31', '2025-01-01', '2025-01-31'],
    ])('clamps %s to the end of a shorter month (today %s)', (next, today, expected) => {
      expect(rollForward(schedule('monthly', next), today)).toBe(expected);
    });

    it('handles dates many years in the past', () => {
      const old = schedule('monthly', '2015-01-31');
      expect(rollForward(old, '2025-06-15')).toBe('2025-06-30');
      expect(rollForward(old, '2025-02-28')).toBe('2025-02-28');
      expect(rollForward(old, '2024-02-29')).toBe('2024-02-29');
      expect(rollForward(old, '2025-03-01')).toBe('2025-03-31');
    });
  });

  describe('quarterly', () => {
    it.each([
      ['2025-03-15', '2025-03-16', '2025-06-15'],
      ['2025-03-15', '2025-06-15', '2025-06-15'],
      ['2025-03-15', '2025-06-16', '2025-09-15'],
      ['2025-03-15', '2026-01-01', '2026-03-15'],
      ['2024-11-30', '2024-12-01', '2025-02-28'],
      ['2023-11-30', '2023-12-01', '2024-02-29'],
      ['2024-11-30', '2025-03-01', '2025-05-30'],
      ['2025-01-31', '2025-02-01', '2025-04-30'],
      ['2025-01-31', '2025-05-01', '2025-07-31'],
      ['2025-10-31', '2025-11-01', '2026-01-31'],
    ])('rolls %s forward three months at a time (today %s)', (next, today, expected) => {
      expect(rollForward(schedule('quarterly', next), today)).toBe(expected);
    });
  });

  describe('yearly', () => {
    it.each([
      ['2024-06-01', '2024-06-02', '2025-06-01'],
      ['2020-06-01', '2025-06-01', '2025-06-01'],
      ['2020-06-01', '2025-06-02', '2026-06-01'],
      ['2023-12-31', '2024-01-01', '2024-12-31'],
    ])('rolls %s to the same date in a later year (today %s)', (next, today, expected) => {
      expect(rollForward(schedule('yearly', next), today)).toBe(expected);
    });

    it('moves Feb 29 to Feb 28 outside leap years and back again in the next one', () => {
      const leapDay = schedule('yearly', '2024-02-29');
      expect(rollForward(leapDay, '2024-03-01')).toBe('2025-02-28');
      expect(rollForward(leapDay, '2025-03-01')).toBe('2026-02-28');
      expect(rollForward(leapDay, '2027-03-01')).toBe('2028-02-29');
      expect(rollForward(leapDay, '2028-02-29')).toBe('2028-02-29');
    });
  });

  describe('custom', () => {
    it.each([
      [10, '2025-06-01', '2025-06-15', '2025-06-21'],
      [10, '2025-06-05', '2025-06-15', '2025-06-15'],
      [1, '2025-01-01', '2025-06-15', '2025-06-15'],
      [14, '2025-05-30', '2025-06-15', '2025-06-27'],
      [45, '2025-01-01', '2025-03-01', '2025-04-01'],
      [90, '2024-12-01', '2025-06-15', '2025-08-28'],
      [365, '2023-03-01', '2024-03-02', '2025-02-28'],
    ])('rolls an every-%i-days charge from %s (today %s)', (days, next, today, expected) => {
      expect(rollForward(everyDays(days, next), today)).toBe(expected);
    });

    it('matches weekly when the interval is 7 days', () => {
      for (const today of ['2025-06-15', '2025-06-16', '2025-06-21', '2025-06-22', '2026-02-28']) {
        expect(rollForward(everyDays(7, '2025-06-08'), today)).toBe(
          rollForward(schedule('weekly', '2025-06-08'), today),
        );
      }
    });

    it.each([undefined, 0, -7, 2.5, Number.NaN, Number.POSITIVE_INFINITY])(
      'throws a RangeError when intervalDays is %s',
      (intervalDays) => {
        const broken = schedule('custom', '2025-06-01', { intervalDays });
        expect(() => rollForward(broken, '2025-06-15')).toThrow(RangeError);
      },
    );

    it('ignores intervalDays on every other cycle', () => {
      const monthly = schedule('monthly', '2025-05-15', { intervalDays: 10 });
      expect(rollForward(monthly, '2025-06-01')).toBe('2025-06-15');
      const weekly = schedule('weekly', '2025-06-14', { intervalDays: 3 });
      expect(rollForward(weekly, '2025-06-15')).toBe('2025-06-21');
    });
  });

  describe('restoring the billing day from startDate', () => {
    it('returns a plan started on the 31st to the 31st after it was stored as Feb 28', () => {
      const stored = schedule('monthly', '2025-02-28', { startDate: '2024-01-31' });
      expect(rollForward(stored, '2025-03-01')).toBe('2025-03-31');
      expect(rollForward(stored, '2025-04-01')).toBe('2025-04-30');
      expect(rollForward(stored, '2025-05-01')).toBe('2025-05-31');
    });

    it('drifts to the 28th when there is no startDate to consult', () => {
      expect(rollForward(schedule('monthly', '2025-02-28'), '2025-03-01')).toBe('2025-03-28');
    });

    it.each([
      ['2025-04-30', '2023-08-31', '2025-05-01', '2025-05-31'],
      ['2025-02-28', '2024-03-30', '2025-03-01', '2025-03-30'],
      ['2025-02-28', '2024-03-29', '2025-03-01', '2025-03-29'],
      ['2024-02-29', '2023-01-31', '2024-03-01', '2024-03-31'],
      ['2024-02-29', '2023-01-30', '2024-03-01', '2024-03-30'],
    ])('rolls %s (started %s) to the original billing day', (next, startDate, today, expected) => {
      expect(rollForward(schedule('monthly', next, { startDate }), today)).toBe(expected);
    });

    it('uses only the day of the month, even if startDate is later than nextChargeDate', () => {
      const stored = schedule('monthly', '2025-02-28', { startDate: '2025-05-31' });
      expect(rollForward(stored, '2025-03-01')).toBe('2025-03-31');
    });

    it('leaves a date alone when it is not the last day of its month', () => {
      const stored = schedule('monthly', '2025-03-28', { startDate: '2024-01-31' });
      expect(rollForward(stored, '2025-04-01')).toBe('2025-04-28');
    });

    it('leaves a month-end date alone when the plan started on an earlier day', () => {
      const stored = schedule('monthly', '2025-02-28', { startDate: '2024-06-15' });
      expect(rollForward(stored, '2025-03-01')).toBe('2025-03-28');
      const sameDay = schedule('monthly', '2024-02-29', { startDate: '2023-01-29' });
      expect(rollForward(sameDay, '2024-03-01')).toBe('2024-03-29');
    });

    it('works for quarterly plans', () => {
      const stored = schedule('quarterly', '2025-02-28', { startDate: '2024-11-30' });
      expect(rollForward(stored, '2025-03-01')).toBe('2025-05-30');
    });

    it('brings a yearly plan started on Feb 29 back to Feb 29 in the next leap year', () => {
      const stored = schedule('yearly', '2025-02-28', { startDate: '2020-02-29' });
      expect(rollForward(stored, '2025-03-01')).toBe('2026-02-28');
      expect(rollForward(stored, '2027-06-01')).toBe('2028-02-29');
    });

    it('never touches weekly or custom plans', () => {
      const weekly = schedule('weekly', '2025-02-28', { startDate: '2024-01-31' });
      expect(rollForward(weekly, '2025-03-01')).toBe('2025-03-07');
      const custom = schedule('custom', '2025-02-28', {
        startDate: '2024-01-31',
        intervalDays: 30,
      });
      expect(rollForward(custom, '2025-03-01')).toBe('2025-03-30');
    });

    it.each([
      ['monthly', '2025-01-31', 30],
      ['monthly', '2024-01-30', 30],
      ['monthly', '2023-12-29', 40],
      ['quarterly', '2024-11-30', 12],
      ['quarterly', '2025-01-31', 12],
      ['yearly', '2024-02-29', 9],
    ] as const)(
      'stays on schedule when a %s plan from %s is saved after every single roll',
      (cycle, startDate, rolls) => {
        // What the app does over the years: roll one cycle, store the result, repeat.
        let stored: string = startDate;
        for (let count = 1; count <= rolls; count += 1) {
          const dayAfter = toIsoDate(addDays(parseISO(stored), 1));
          stored = rollForward(schedule(cycle, stored, { startDate }), dayAfter);
          expect(stored).toBe(addCycles(schedule(cycle, startDate), count));
        }
      },
    );
  });

  describe('invalid input', () => {
    it.each(['', '2025-02-30', '31/01/2025', '2025-01-31T00:00:00Z'])(
      'throws a RangeError when nextChargeDate is "%s"',
      (nextChargeDate) => {
        expect(() => rollForward(schedule('monthly', nextChargeDate), '2025-06-15')).toThrow(
          RangeError,
        );
      },
    );

    it('throws a RangeError when today is not a date', () => {
      expect(() => rollForward(schedule('monthly', '2025-01-31'), 'today')).toThrow(RangeError);
    });

    it('throws a RangeError when a month-based plan has a malformed startDate', () => {
      const broken = schedule('monthly', '2025-01-31', { startDate: 'last year' });
      expect(() => rollForward(broken, '2025-06-15')).toThrow(RangeError);
    });
  });

  describe('against a step-by-step reference', () => {
    /** Slow but obviously right: try one cycle after another, always counting from the start. */
    function firstChargeOnOrAfter(plan: ChargeSchedule, today: string): string {
      const first = parseISO(plan.nextChargeDate);
      const now = parseISO(today);
      const months = { monthly: 1, quarterly: 3, yearly: 12, weekly: 0, custom: 0 }[plan.cycle];
      const days = plan.cycle === 'weekly' ? 7 : (plan.intervalDays ?? 0);
      for (let count = 0; ; count += 1) {
        const candidate =
          months > 0 ? addMonths(first, count * months) : addDays(first, count * days);
        if (!isBefore(candidate, now)) return toIsoDate(candidate);
      }
    }

    const gaps = [1, 2, 6, 7, 8, 27, 28, 29, 30, 31, 32, 59, 89, 92, 180, 365, 366, 367, 800, 2000];

    it.each(['monthly', 'quarterly', 'yearly'] as const)(
      'agrees for every %s start date across two years, one of them a leap year',
      (cycle) => {
        for (let offset = 0; offset < 731; offset += 1) {
          const next = toIsoDate(addDays(new Date(2023, 0, 1), offset));
          for (const gap of gaps) {
            const today = toIsoDate(addDays(parseISO(next), gap));
            const plan = schedule(cycle, next);
            expect(rollForward(plan, today), `${cycle} ${next} on ${today}`).toBe(
              firstChargeOnOrAfter(plan, today),
            );
          }
        }
      },
    );

    it.each([
      ['weekly', undefined],
      ['custom', 1],
      ['custom', 10],
      ['custom', 45],
    ] as const)('agrees for %s plans (intervalDays %s)', (cycle, intervalDays) => {
      for (let offset = 0; offset < 731; offset += 11) {
        const next = toIsoDate(addDays(new Date(2023, 0, 1), offset));
        for (const gap of gaps) {
          const today = toIsoDate(addDays(parseISO(next), gap));
          const plan = schedule(cycle, next, { intervalDays });
          expect(rollForward(plan, today), `${cycle} ${next} on ${today}`).toBe(
            firstChargeOnOrAfter(plan, today),
          );
        }
      }
    });

    it('never returns a past date, and never skips a charge', () => {
      for (const cycle of ['weekly', 'monthly', 'quarterly', 'yearly', 'custom'] as const) {
        for (let offset = 0; offset < 731; offset += 3) {
          const plan = schedule(cycle, toIsoDate(addDays(new Date(2023, 0, 1), offset)), {
            intervalDays: cycle === 'custom' ? 17 : undefined,
          });
          const today = toIsoDate(addDays(parseISO(plan.nextChargeDate), 400));
          const rolled = rollForward(plan, today);
          const count = [...Array(500).keys()].find((n) => addCycles(plan, n) === rolled);
          expect(count, `${cycle} ${plan.nextChargeDate}`).toBeGreaterThan(0);
          expect(rolled >= today).toBe(true);
          expect(addCycles(plan, (count ?? 1) - 1) < today).toBe(true);
          expect(rollForward({ ...plan, nextChargeDate: rolled }, today)).toBe(rolled);
        }
      }
    });
  });

  describe.each(TIME_ZONES)('in the %s time zone', (timeZone, offsetMinutes) => {
    it('gives the same answers as everywhere else', () => {
      setTimeZone(timeZone);
      expect(januaryOffsetMinutes()).toBe(offsetMinutes);

      expect(rollForward(schedule('monthly', '2025-01-31'), '2025-02-01')).toBe('2025-02-28');
      expect(rollForward(schedule('monthly', '2024-01-31'), '2024-02-01')).toBe('2024-02-29');
      expect(rollForward(schedule('monthly', '2025-01-31'), '2025-03-01')).toBe('2025-03-31');
      expect(rollForward(schedule('quarterly', '2024-11-30'), '2024-12-01')).toBe('2025-02-28');
      expect(rollForward(schedule('yearly', '2024-02-29'), '2027-03-01')).toBe('2028-02-29');
      expect(rollForward(schedule('weekly', '2020-01-01'), '2025-06-15')).toBe('2025-06-18');
      expect(rollForward(everyDays(45, '2025-01-01'), '2025-03-01')).toBe('2025-04-01');
      // Clocks change in the US (9 Mar, 2 Nov 2025) and Europe (30 Mar, 26 Oct 2025).
      expect(rollForward(schedule('weekly', '2025-03-05'), '2025-03-08')).toBe('2025-03-12');
      expect(rollForward(schedule('weekly', '2025-10-29'), '2025-10-31')).toBe('2025-11-05');
      expect(rollForward(schedule('monthly', '2025-02-28'), '2025-03-01')).toBe('2025-03-28');
      expect(rollForward(schedule('monthly', '2025-09-26'), '2025-10-01')).toBe('2025-10-26');
      // Midnight does not exist on these days in Cairo (26 Apr 2024) and Santiago (8 Sep 2024).
      expect(rollForward(schedule('weekly', '2024-04-19'), '2024-04-20')).toBe('2024-04-26');
      expect(rollForward(schedule('monthly', '2024-03-26'), '2024-04-01')).toBe('2024-04-26');
      expect(rollForward(schedule('monthly', '2024-03-26'), '2024-04-26')).toBe('2024-04-26');
      expect(rollForward(schedule('monthly', '2024-03-26'), '2024-04-27')).toBe('2024-05-26');
      expect(rollForward(everyDays(7, '2024-09-01'), '2024-09-02')).toBe('2024-09-08');
      expect(rollForward(schedule('monthly', '2024-08-08'), '2024-09-08')).toBe('2024-09-08');
      expect(rollForward(schedule('yearly', '2023-09-08'), '2024-09-09')).toBe('2025-09-08');
    });
  });
});

describe('with a whole subscription', () => {
  it('accepts a stored subscription as it is', () => {
    const gym = makeSubscription({
      cycle: 'monthly',
      startDate: '2024-01-31',
      nextChargeDate: '2025-02-28',
    });
    expect(rollForward(gym, '2025-03-01')).toBe('2025-03-31');
    expect(addCycles(gym, 2)).toBe('2025-04-30');

    const boxSet = makeSubscription({
      cycle: 'custom',
      intervalDays: 45,
      startDate: '2024-11-17',
      nextChargeDate: '2025-01-01',
    });
    expect(rollForward(boxSet, '2025-03-01')).toBe('2025-04-01');
  });
});

describe('addCycles', () => {
  it('returns nextChargeDate itself for a count of 0', () => {
    expect(addCycles(schedule('monthly', '2025-01-31'), 0)).toBe('2025-01-31');
    expect(addCycles(schedule('weekly', '2025-01-31'), 0)).toBe('2025-01-31');
  });

  it('walks a plan billed on the 31st through a whole year', () => {
    const jan31 = schedule('monthly', '2025-01-31');
    expect([...Array(13).keys()].map((count) => addCycles(jan31, count))).toEqual([
      '2025-01-31',
      '2025-02-28',
      '2025-03-31',
      '2025-04-30',
      '2025-05-31',
      '2025-06-30',
      '2025-07-31',
      '2025-08-31',
      '2025-09-30',
      '2025-10-31',
      '2025-11-30',
      '2025-12-31',
      '2026-01-31',
    ]);
  });

  it('walks a yearly plan from a leap day', () => {
    const leapDay = schedule('yearly', '2024-02-29');
    expect([1, 2, 3, 4].map((count) => addCycles(leapDay, count))).toEqual([
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
    ]);
  });

  it('adds whole cycles for the other cycles', () => {
    expect(addCycles(schedule('weekly', '2025-12-25'), 2)).toBe('2026-01-08');
    expect(addCycles(schedule('quarterly', '2024-11-30'), 1)).toBe('2025-02-28');
    expect(addCycles(schedule('quarterly', '2024-11-30'), 2)).toBe('2025-05-30');
    expect(addCycles(everyDays(30, '2025-01-31'), 3)).toBe('2025-05-01');
  });

  it.each([-1, 1.5, Number.NaN])('throws a RangeError for a count of %s', (count) => {
    expect(() => addCycles(schedule('monthly', '2025-01-31'), count)).toThrow(RangeError);
  });
});

describe('chargeDatesBetween', () => {
  it('lists a weekly plan once for every week, with both end days included', () => {
    expect(
      chargeDatesBetween(schedule('weekly', '2025-06-15'), '2025-06-15', '2025-07-13'),
    ).toEqual(['2025-06-15', '2025-06-22', '2025-06-29', '2025-07-06', '2025-07-13']);
  });

  it('stops before a charge that falls one day after the last day', () => {
    expect(
      chargeDatesBetween(schedule('weekly', '2025-06-15'), '2025-06-15', '2025-07-12'),
    ).toEqual(['2025-06-15', '2025-06-22', '2025-06-29', '2025-07-06']);
  });

  it('lists a plan billed on the 31st on the last day of shorter months', () => {
    expect(
      chargeDatesBetween(schedule('monthly', '2025-01-31'), '2025-01-01', '2025-06-30'),
    ).toEqual(['2025-01-31', '2025-02-28', '2025-03-31', '2025-04-30', '2025-05-31', '2025-06-30']);
  });

  it('lists Feb 29 in a leap year', () => {
    expect(
      chargeDatesBetween(schedule('monthly', '2024-01-31'), '2024-02-01', '2024-03-31'),
    ).toEqual(['2024-02-29', '2024-03-31']);
  });

  it('returns to the billing day that startDate remembers', () => {
    const stored = schedule('monthly', '2025-02-28', { startDate: '2024-01-31' });
    expect(chargeDatesBetween(stored, '2025-02-01', '2025-05-31')).toEqual([
      '2025-02-28',
      '2025-03-31',
      '2025-04-30',
      '2025-05-31',
    ]);
  });

  it('lists a quarterly plan every three months', () => {
    expect(
      chargeDatesBetween(schedule('quarterly', '2024-11-30'), '2024-11-01', '2025-12-31'),
    ).toEqual(['2024-11-30', '2025-02-28', '2025-05-30', '2025-08-30', '2025-11-30']);
  });

  it('lists a yearly plan once a year, on Feb 29 only when there is one', () => {
    expect(
      chargeDatesBetween(schedule('yearly', '2024-02-29'), '2024-01-01', '2028-12-31'),
    ).toEqual(['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
  });

  it('lists a custom plan every intervalDays days', () => {
    expect(chargeDatesBetween(everyDays(10, '2025-06-21'), '2025-06-15', '2025-07-21')).toEqual([
      '2025-06-21',
      '2025-07-01',
      '2025-07-11',
      '2025-07-21',
    ]);
    expect(chargeDatesBetween(everyDays(1, '2025-02-27'), '2025-02-27', '2025-03-02')).toEqual([
      '2025-02-27',
      '2025-02-28',
      '2025-03-01',
      '2025-03-02',
    ]);
  });

  it('never lists a charge before nextChargeDate, however early the period starts', () => {
    expect(
      chargeDatesBetween(schedule('monthly', '2025-07-05'), '2025-01-01', '2025-08-31'),
    ).toEqual(['2025-07-05', '2025-08-05']);
  });

  it('skips ahead from a nextChargeDate that is before the period', () => {
    expect(
      chargeDatesBetween(schedule('monthly', '2025-01-15'), '2025-06-16', '2025-08-31'),
    ).toEqual(['2025-07-15', '2025-08-15']);
    expect(
      chargeDatesBetween(schedule('weekly', '2020-01-01'), '2025-06-15', '2025-06-30'),
    ).toEqual(['2025-06-18', '2025-06-25']);
    expect(
      chargeDatesBetween(schedule('monthly', '2025-01-31'), '2025-02-15', '2025-04-15'),
    ).toEqual(['2025-02-28', '2025-03-31']);
  });

  it('counts a charge on the first day and on the last day of the period', () => {
    const plan = schedule('monthly', '2025-06-15');
    expect(chargeDatesBetween(plan, '2025-06-15', '2025-07-15')).toEqual([
      '2025-06-15',
      '2025-07-15',
    ]);
    expect(chargeDatesBetween(plan, '2025-06-16', '2025-07-14')).toEqual([]);
  });

  it('works for a period of a single day', () => {
    const plan = schedule('weekly', '2025-06-15');
    expect(chargeDatesBetween(plan, '2025-06-22', '2025-06-22')).toEqual(['2025-06-22']);
    expect(chargeDatesBetween(plan, '2025-06-23', '2025-06-23')).toEqual([]);
  });

  it('is empty when the period ends before the first charge', () => {
    expect(
      chargeDatesBetween(schedule('yearly', '2025-08-18'), '2025-06-15', '2025-07-15'),
    ).toEqual([]);
  });

  it('is empty when the period ends before it starts', () => {
    expect(
      chargeDatesBetween(schedule('weekly', '2025-06-15'), '2025-07-15', '2025-06-15'),
    ).toEqual([]);
    expect(
      chargeDatesBetween(schedule('weekly', '2025-06-01'), '2025-06-20', '2025-06-10'),
    ).toEqual([]);
  });

  it('agrees with walking every charge from nextChargeDate and keeping those in the period', () => {
    for (const cycle of ['weekly', 'monthly', 'quarterly', 'yearly', 'custom'] as const) {
      for (let offset = 0; offset < 731; offset += 13) {
        const plan = schedule(cycle, toIsoDate(addDays(new Date(2023, 0, 1), offset)), {
          intervalDays: cycle === 'custom' ? 17 : undefined,
        });
        for (const gap of [-40, 0, 1, 29, 400]) {
          const from = toIsoDate(addDays(parseISO(plan.nextChargeDate), gap));
          const to = toIsoDate(addDays(parseISO(from), 800));
          const label = `${cycle} ${plan.nextChargeDate} from ${from}`;

          // Slow but obviously right: one cycle after another from the very first charge.
          const expected: string[] = [];
          for (let count = 0; addCycles(plan, count) <= to; count += 1) {
            const date = addCycles(plan, count);
            if (date >= from) expected.push(date);
          }

          expect(expected.length, label).toBeGreaterThan(0);
          expect(chargeDatesBetween(plan, from, to), label).toEqual(expected);
          expect(expected[0], label).toBe(rollForward(plan, from));
        }
      }
    }
  });

  it('accepts a stored subscription as it is', () => {
    const gym = makeSubscription({
      cycle: 'monthly',
      startDate: '2024-01-31',
      nextChargeDate: '2025-02-28',
    });
    expect(chargeDatesBetween(gym, '2025-02-28', '2025-04-30')).toEqual([
      '2025-02-28',
      '2025-03-31',
      '2025-04-30',
    ]);
  });

  it.each([undefined, 0, -7, 2.5, Number.NaN])(
    'throws a RangeError for a custom cycle with intervalDays %s',
    (intervalDays) => {
      const broken = schedule('custom', '2025-06-01', { intervalDays });
      expect(() => chargeDatesBetween(broken, '2025-06-01', '2025-06-30')).toThrow(RangeError);
      expect(() => chargeDatesBetween(broken, '2025-06-15', '2025-06-30')).toThrow(RangeError);
    },
  );

  it.each([
    ['nextChargeDate', '2025-02-30', '2025-06-01', '2025-06-30'],
    ['the first day', '2025-06-01', 'today', '2025-06-30'],
    ['the last day', '2025-06-01', '2025-06-01', '30/06/2025'],
  ])('throws a RangeError when %s is not a date', (_label, nextChargeDate, from, to) => {
    expect(() => chargeDatesBetween(schedule('monthly', nextChargeDate), from, to)).toThrow(
      RangeError,
    );
  });

  describe.each(TIME_ZONES)('in the %s time zone', (timeZone, offsetMinutes) => {
    it('gives the same answers as everywhere else', () => {
      setTimeZone(timeZone);
      expect(januaryOffsetMinutes()).toBe(offsetMinutes);

      // Across the clock changes in the US (9 Mar 2025) and Europe (30 Mar 2025).
      expect(
        chargeDatesBetween(schedule('weekly', '2025-03-05'), '2025-03-01', '2025-04-02'),
      ).toEqual(['2025-03-05', '2025-03-12', '2025-03-19', '2025-03-26', '2025-04-02']);
      expect(
        chargeDatesBetween(schedule('monthly', '2025-01-31'), '2025-02-01', '2025-04-30'),
      ).toEqual(['2025-02-28', '2025-03-31', '2025-04-30']);
      // Midnight does not exist on these days in Cairo (26 Apr 2024) and Santiago (8 Sep 2024).
      expect(
        chargeDatesBetween(schedule('monthly', '2024-03-26'), '2024-04-26', '2024-05-26'),
      ).toEqual(['2024-04-26', '2024-05-26']);
      expect(chargeDatesBetween(everyDays(7, '2024-09-01'), '2024-09-08', '2024-09-15')).toEqual([
        '2024-09-08',
        '2024-09-15',
      ]);
      expect(
        chargeDatesBetween(schedule('yearly', '2023-09-08'), '2024-09-08', '2024-09-08'),
      ).toEqual(['2024-09-08']);
    });
  });
});

describe('billingDayOfMonth', () => {
  it.each([
    ['2025-06-19', 19],
    ['2025-06-01', 1],
    ['2025-01-31', 31],
    ['2025-02-28', 28],
    ['2024-02-29', 29],
  ])('is the day of the next charge, %s, when nothing says otherwise', (nextChargeDate, day) => {
    expect(billingDayOfMonth(schedule('monthly', nextChargeDate))).toBe(day);
  });

  it('is the later day that startDate remembers when the next charge is on a month end', () => {
    const stored = (startDate: string) => schedule('monthly', '2025-02-28', { startDate });

    expect(billingDayOfMonth(stored('2024-01-31'))).toBe(31);
    expect(billingDayOfMonth(stored('2024-01-30'))).toBe(30);
    expect(billingDayOfMonth(stored('2024-01-29'))).toBe(29);
    expect(billingDayOfMonth(stored('2024-01-15'))).toBe(28);
  });

  it('is not changed by startDate when the next charge is not on a month end', () => {
    expect(billingDayOfMonth(schedule('monthly', '2025-03-28', { startDate: '2024-01-31' }))).toBe(
      28,
    );
  });

  it('works the same for quarterly and yearly plans', () => {
    expect(
      billingDayOfMonth(schedule('quarterly', '2025-04-30', { startDate: '2024-01-31' })),
    ).toBe(31);
    expect(billingDayOfMonth(schedule('yearly', '2025-02-28', { startDate: '2020-02-29' }))).toBe(
      29,
    );
  });

  it('is the day every charge falls on or is cut back to', () => {
    for (const startDate of ['2024-01-29', '2024-01-30', '2024-01-31']) {
      const plan = schedule('monthly', '2025-02-28', { startDate });
      const day = billingDayOfMonth(plan);
      for (let count = 0; count < 14; count += 1) {
        const charge = parseISO(addCycles(plan, count));
        const lastDay = new Date(charge.getFullYear(), charge.getMonth() + 1, 0).getDate();
        expect(charge.getDate()).toBe(Math.min(day, lastDay));
      }
    }
  });

  it('throws a RangeError for a date that is not a date', () => {
    expect(() => billingDayOfMonth(schedule('monthly', '2025-02-30'))).toThrow(RangeError);
  });
});

describe('intervalInDays', () => {
  it('is 7 for a weekly plan', () => {
    expect(intervalInDays(schedule('weekly', '2025-06-19'))).toBe(7);
    expect(intervalInDays(schedule('weekly', '2025-06-19', { intervalDays: 3 }))).toBe(7);
  });

  it('is the number of days of a custom plan', () => {
    expect(intervalInDays(everyDays(28, '2025-06-19'))).toBe(28);
    expect(intervalInDays(everyDays(1, '2025-06-19'))).toBe(1);
  });

  it.each([undefined, 0, -7, 2.5, Number.NaN])(
    'throws a RangeError for a custom plan with intervalDays %s',
    (intervalDays) => {
      expect(() => intervalInDays(schedule('custom', '2025-06-19', { intervalDays }))).toThrow(
        RangeError,
      );
    },
  );
});
