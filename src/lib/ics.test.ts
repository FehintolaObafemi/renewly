import { addDays, parseISO } from 'date-fns';
import { describe, expect, it } from 'vitest';
import { dashboardSubscriptions } from '../test/dashboardFixture';
import { makeSubscription } from '../test/factories';
import {
  blocks,
  dateValue,
  durationSeconds,
  expandRecurrence,
  hasProperty,
  parseIcs,
  property,
  ruleParts,
  text,
  type IcsComponent,
} from '../test/ics';
import { januaryOffsetMinutes, setTimeZone, TIME_ZONES } from '../test/timeZones';
import { toIsoDate } from './dates';
import {
  alarmTrigger,
  buildIcs,
  escapeIcsText,
  foldIcsLine,
  icsFileName,
  recurrenceRule,
  type IcsOptions,
} from './ics';
import { chargeDatesBetween, type ChargeSchedule } from './rollForward';
import type { Cycle, Subscription } from './schemas';

const TODAY = '2025-06-15';
const OPTIONS: IcsOptions = {
  today: TODAY,
  reminderDaysBefore: 3,
  now: new Date('2025-06-15T09:30:05.123Z'),
  locale: 'en-US',
};

/** Exports the subscriptions and reads the file back in, which fails if it is not well formed. */
function exported(subscriptions: readonly Subscription[], options: Partial<IcsOptions> = {}) {
  return parseIcs(buildIcs(subscriptions, { ...OPTIONS, ...options }));
}

const eventsOf = (calendar: IcsComponent) => blocks(calendar, 'VEVENT');

/** The one event that exporting a single subscription gives. */
function eventFor(subscription: Subscription, options: Partial<IcsOptions> = {}): IcsComponent {
  const [event, ...others] = eventsOf(exported([subscription], options));
  if (!event || others.length > 0) throw new Error('Expected exactly one event');
  return event;
}

const ruleOf = (event: IcsComponent) => property(event, 'RRULE').value;

/** The first dates a calendar app shows for a subscription exported on `today`. */
function calendarDates(subscription: Subscription, today: string, count: number): string[] {
  const event = eventFor(subscription, { today });
  return expandRecurrence(ruleOf(event), dateValue(event, 'DTSTART'), count);
}

/** The longest a cycle can be, in days: enough to look `count` charges ahead. */
function longestCycleInDays(schedule: ChargeSchedule): number {
  const days = { weekly: 7, monthly: 31, quarterly: 92, yearly: 366, custom: 0 }[schedule.cycle];
  return schedule.cycle === 'custom' ? (schedule.intervalDays ?? 0) : days;
}

/** The first dates Renewly itself expects charges on, from `today`. */
function renewlyDates(subscription: Subscription, today: string, count: number): string[] {
  const horizon = addDays(parseISO(today), (count + 1) * longestCycleInDays(subscription));
  return chargeDatesBetween(subscription, today, toIsoDate(horizon)).slice(0, count);
}

const netflix = makeSubscription({
  name: 'Netflix',
  category: 'Streaming',
  amountCents: 1799,
  cycle: 'monthly',
  nextChargeDate: '2025-06-19',
  paymentLabel: 'Visa ending 4242',
  cancelUrl: 'https://www.netflix.com/cancelplan',
});

function plan(
  cycle: Cycle,
  nextChargeDate: string,
  extra: Partial<Subscription> = {},
): Subscription {
  return makeSubscription({ cycle, nextChargeDate, startDate: nextChargeDate, ...extra });
}

describe('buildIcs', () => {
  describe('the calendar', () => {
    it('says what it is and who made it', () => {
      const calendar = exported([netflix]);

      expect(calendar.name).toBe('VCALENDAR');
      expect(property(calendar, 'VERSION').value).toBe('2.0');
      expect(property(calendar, 'PRODID').value).toBe('-//Renewly//Subscription charges//EN');
      expect(property(calendar, 'CALSCALE').value).toBe('GREGORIAN');
      expect(text(calendar, 'X-WR-CALNAME')).toBe('Renewly');
    });

    it('takes the name it is given', () => {
      expect(text(exported([netflix], { calendarName: 'Bills, mine' }), 'X-WR-CALNAME')).toBe(
        'Bills, mine',
      );
    });

    it('ends every line with CR LF and has no stray line breaks', () => {
      const file = buildIcs(dashboardSubscriptions(), OPTIONS);

      expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true);
      expect(file.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
    });

    it('has nothing but the calendar itself when there is nothing to export', () => {
      const calendar = exported([]);

      expect(calendar.components).toEqual([]);
      expect(property(calendar, 'VERSION').value).toBe('2.0');
    });
  });

  describe('one event per subscription', () => {
    it('has exactly one event for every active subscription', () => {
      const subscriptions = dashboardSubscriptions();
      const active = subscriptions.filter(({ status }) => status === 'active');
      const events = eventsOf(exported(subscriptions));

      expect(events).toHaveLength(10);
      expect(events.map((event) => property(event, 'UID').value).sort()).toEqual(
        active.map(({ id }) => `${id}@renewly`).sort(),
      );
    });

    it('makes every one of them a repeating event with a reminder', () => {
      for (const event of eventsOf(exported(dashboardSubscriptions()))) {
        expect(ruleParts(ruleOf(event)).FREQ).toMatch(/^(DAILY|WEEKLY|MONTHLY|YEARLY)$/);
        expect(blocks(event, 'VALARM')).toHaveLength(1);
        expect(event.components).toHaveLength(1);
      }
    });

    it('leaves out paused and cancelled subscriptions', () => {
      const paused = makeSubscription({ name: 'City Gym', status: 'paused' });
      const cancelled = makeSubscription({ name: 'Dropbox', status: 'cancelled' });

      const events = eventsOf(exported([paused, netflix, cancelled]));

      expect(events.map((event) => text(event, 'SUMMARY'))).toEqual(['Netflix: $17.99']);
    });

    it('exports a single subscription when given only that one', () => {
      const events = eventsOf(exported([netflix]));

      expect(events).toHaveLength(1);
      expect(property(eventFor(netflix), 'UID').value).toBe(`${netflix.id}@renewly`);
    });

    it('gives a subscription the same id every time, so a newer file replaces the event', () => {
      const first = eventFor(netflix);
      const later = eventFor(
        { ...netflix, amountCents: 1999, nextChargeDate: '2025-07-19' },
        { today: '2025-06-25', now: new Date('2025-06-25T12:00:00Z') },
      );

      expect(property(later, 'UID').value).toBe(property(first, 'UID').value);
    });

    it('puts the events in the order of their first charge, then by name', () => {
      const subscriptions = [
        makeSubscription({ name: 'Zoom', nextChargeDate: '2025-06-20' }),
        makeSubscription({ name: 'Late', nextChargeDate: '2025-08-01' }),
        makeSubscription({ name: 'Apple', nextChargeDate: '2025-06-20' }),
        makeSubscription({ name: 'Early', nextChargeDate: '2025-06-16' }),
      ];

      const names = eventsOf(exported(subscriptions)).map((event) =>
        text(event, 'SUMMARY').replace(/:.*/, ''),
      );

      expect(names).toEqual(['Early', 'Apple', 'Zoom', 'Late']);
    });
  });

  describe('what an event says', () => {
    it('is an all-day event on the next charge date', () => {
      const event = eventFor(netflix);

      expect(property(event, 'DTSTART')).toEqual({
        name: 'DTSTART',
        params: { VALUE: 'DATE' },
        value: '20250619',
      });
      // It ends as the next day begins: the end of an event is not part of it.
      expect(property(event, 'DTEND')).toEqual({
        name: 'DTEND',
        params: { VALUE: 'DATE' },
        value: '20250620',
      });
      expect(hasProperty(event, 'DURATION')).toBe(false);
    });

    it.each([
      ['2025-06-30', '2025-07-01'],
      ['2025-12-31', '2026-01-01'],
      ['2028-02-28', '2028-02-29'],
      ['2027-02-28', '2027-03-01'],
    ])('lasts exactly one day when it starts on %s', (nextChargeDate, dayAfter) => {
      const event = eventFor(plan('yearly', nextChargeDate), { today: '2025-06-01' });

      expect(dateValue(event, 'DTSTART')).toBe(nextChargeDate);
      expect(dateValue(event, 'DTEND')).toBe(dayAfter);
    });

    it('starts on the next charge that is not in the past when a stored date has fallen behind', () => {
      const stale = { ...netflix, nextChargeDate: '2025-01-19' };

      expect(dateValue(eventFor(stale), 'DTSTART')).toBe('2025-06-19');
      expect(dateValue(eventFor(stale, { today: '2025-06-19' }), 'DTSTART')).toBe('2025-06-19');
      expect(dateValue(eventFor(stale, { today: '2025-06-20' }), 'DTSTART')).toBe('2025-07-19');
    });

    it('is titled with the name and the price', () => {
      expect(text(eventFor(netflix), 'SUMMARY')).toBe('Netflix: $17.99');
    });

    it('gives the price in the currency the subscription is billed in', () => {
      const spotify = makeSubscription({ name: 'Spotify', amountCents: 1000, currency: 'EUR' });
      expect(text(eventFor(spotify), 'SUMMARY')).toBe('Spotify: €10.00');
    });

    it('describes the price, how it is paid and where to cancel', () => {
      expect(text(eventFor(netflix), 'DESCRIPTION')).toBe(
        [
          '$17.99 / month',
          'Paid with: Visa ending 4242',
          'Cancel or change: https://www.netflix.com/cancelplan',
        ].join('\n'),
      );
    });

    it('describes only what is known', () => {
      const bare = makeSubscription({
        name: 'The Times',
        amountCents: 2500,
        cycle: 'custom',
        intervalDays: 28,
      });

      expect(text(eventFor(bare), 'DESCRIPTION')).toBe('$25.00 every 28 days');
      expect(hasProperty(eventFor(bare), 'URL')).toBe(false);
    });

    it('links to the page where the subscription is cancelled', () => {
      expect(property(eventFor(netflix), 'URL').value).toBe('https://www.netflix.com/cancelplan');
    });

    it('leaves out a cancel link that is not a web address', () => {
      // The form and the database refuse these. A file must not carry one out either way.
      for (const cancelUrl of ['javascript:alert(1)', 'mailto:help@example.com', 'not a link']) {
        const event = eventFor({ ...netflix, cancelUrl });

        expect(hasProperty(event, 'URL')).toBe(false);
        expect(text(event, 'DESCRIPTION')).toBe('$17.99 / month\nPaid with: Visa ending 4242');
      }
    });

    it('carries the category, and leaves the day free for other appointments', () => {
      const event = eventFor(netflix);

      expect(text(event, 'CATEGORIES')).toBe('Streaming');
      expect(property(event, 'TRANSP').value).toBe('TRANSPARENT');
    });

    it('is stamped with the moment the file was made, in UTC', () => {
      expect(property(eventFor(netflix), 'DTSTAMP').value).toBe('20250615T093005Z');
    });

    it('writes amounts the way the given locale does', () => {
      // German puts a comma in the amount, which the format needs escaped.
      const event = eventFor(netflix, { locale: 'de-DE' });

      expect(property(event, 'SUMMARY').value).toBe('Netflix: 17\\,99\u00a0$');
      expect(text(event, 'SUMMARY')).toBe('Netflix: 17,99\u00a0$');
    });
  });

  describe('the recurrence rule', () => {
    it.each([
      ['weekly', '2025-06-19', 'FREQ=WEEKLY'],
      ['monthly', '2025-06-19', 'FREQ=MONTHLY'],
      ['monthly', '2025-06-28', 'FREQ=MONTHLY'],
      ['monthly', '2025-07-29', 'FREQ=MONTHLY;BYMONTHDAY=28,29;BYSETPOS=-1'],
      ['monthly', '2025-07-30', 'FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1'],
      ['monthly', '2025-07-31', 'FREQ=MONTHLY;BYMONTHDAY=-1'],
      ['quarterly', '2025-07-15', 'FREQ=MONTHLY;INTERVAL=3'],
      ['quarterly', '2025-08-30', 'FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=28,29,30;BYSETPOS=-1'],
      ['quarterly', '2025-08-31', 'FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=-1'],
      ['yearly', '2025-08-18', 'FREQ=YEARLY'],
      ['yearly', '2025-12-31', 'FREQ=YEARLY'],
      ['yearly', '2026-02-28', 'FREQ=YEARLY'],
      ['yearly', '2028-02-29', 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1'],
    ] as const)('for a %s plan charged on %s is %s', (cycle, nextChargeDate, rule) => {
      expect(ruleOf(eventFor(plan(cycle, nextChargeDate)))).toBe(rule);
    });

    it.each([
      [1, 'FREQ=DAILY'],
      [7, 'FREQ=DAILY;INTERVAL=7'],
      [28, 'FREQ=DAILY;INTERVAL=28'],
      [365, 'FREQ=DAILY;INTERVAL=365'],
    ])('for a plan charged every %i days is %s', (intervalDays, rule) => {
      expect(ruleOf(eventFor(plan('custom', '2025-06-21', { intervalDays })))).toBe(rule);
    });

    it('has no end: a subscription renews until it is cancelled', () => {
      for (const event of eventsOf(exported(dashboardSubscriptions()))) {
        expect(Object.keys(ruleParts(ruleOf(event)))).not.toContain('COUNT');
        expect(Object.keys(ruleParts(ruleOf(event)))).not.toContain('UNTIL');
      }
    });

    it('remembers the 31st for a plan that is stored on a shorter month', () => {
      // Billed on the 31st since January 2024; the next charge is 28 February 2026.
      const stored = plan('monthly', '2026-02-28', { startDate: '2024-01-31' });

      expect(ruleOf(eventFor(stored, { today: '2026-02-01' }))).toBe('FREQ=MONTHLY;BYMONTHDAY=-1');
      expect(calendarDates(stored, '2026-02-01', 4)).toEqual([
        '2026-02-28',
        '2026-03-31',
        '2026-04-30',
        '2026-05-31',
      ]);
    });

    it('keeps a plan that really is billed on the 28th on the 28th', () => {
      const stored = plan('monthly', '2026-02-28', { startDate: '2024-06-28' });

      expect(ruleOf(eventFor(stored, { today: '2026-02-01' }))).toBe('FREQ=MONTHLY');
      expect(calendarDates(stored, '2026-02-01', 3)).toEqual([
        '2026-02-28',
        '2026-03-28',
        '2026-04-28',
      ]);
    });
  });

  describe('the dates a calendar app works out from the rule', () => {
    it('are every week for a weekly plan', () => {
      expect(calendarDates(plan('weekly', '2025-06-22'), TODAY, 4)).toEqual([
        '2025-06-22',
        '2025-06-29',
        '2025-07-06',
        '2025-07-13',
      ]);
    });

    it('are the same day every month for a monthly plan', () => {
      expect(calendarDates(netflix, TODAY, 4)).toEqual([
        '2025-06-19',
        '2025-07-19',
        '2025-08-19',
        '2025-09-19',
      ]);
    });

    it('are the last day of a shorter month for a plan billed on the 31st', () => {
      expect(calendarDates(plan('monthly', '2027-12-31'), '2027-12-01', 6)).toEqual([
        '2027-12-31',
        '2028-01-31',
        '2028-02-29',
        '2028-03-31',
        '2028-04-30',
        '2028-05-31',
      ]);
    });

    it('are the 30th, or the end of February, for a plan billed on the 30th', () => {
      expect(calendarDates(plan('monthly', '2026-12-30'), '2026-12-01', 5)).toEqual([
        '2026-12-30',
        '2027-01-30',
        '2027-02-28',
        '2027-03-30',
        '2027-04-30',
      ]);
    });

    it('are the 29th, or 28 February outside leap years, for a plan billed on the 29th', () => {
      expect(calendarDates(plan('monthly', '2027-01-29'), '2027-01-01', 3)).toEqual([
        '2027-01-29',
        '2027-02-28',
        '2027-03-29',
      ]);
      expect(calendarDates(plan('monthly', '2028-01-29'), '2028-01-01', 3)).toEqual([
        '2028-01-29',
        '2028-02-29',
        '2028-03-29',
      ]);
    });

    it('are every three months for a quarterly plan, month-end safe', () => {
      expect(calendarDates(plan('quarterly', '2025-11-30'), '2025-11-01', 5)).toEqual([
        '2025-11-30',
        '2026-02-28',
        '2026-05-30',
        '2026-08-30',
        '2026-11-30',
      ]);
    });

    it('are once a year for a yearly plan', () => {
      expect(calendarDates(plan('yearly', '2025-08-18'), TODAY, 3)).toEqual([
        '2025-08-18',
        '2026-08-18',
        '2027-08-18',
      ]);
    });

    it('are 28 February, and 29 February in leap years, for a yearly plan from a leap day', () => {
      expect(calendarDates(plan('yearly', '2024-02-29'), '2024-02-01', 5)).toEqual([
        '2024-02-29',
        '2025-02-28',
        '2026-02-28',
        '2027-02-28',
        '2028-02-29',
      ]);
    });

    it('are every N days for a custom plan', () => {
      const times = plan('custom', '2025-06-21', { intervalDays: 28 });
      expect(calendarDates(times, TODAY, 4)).toEqual([
        '2025-06-21',
        '2025-07-19',
        '2025-08-16',
        '2025-09-13',
      ]);
    });

    /**
     * Start dates from 1 January 2027 to 31 March 2028, which takes in a leap February: the
     * 1st and the 15th of every month, and every day from the 27th on, where months differ.
     */
    const STARTS = [...Array(456).keys()]
      .map((offset) => addDays(new Date(2027, 0, 1), offset))
      .filter((date) => [1, 15].includes(date.getDate()) || date.getDate() >= 27)
      .map(toIsoDate);
    /** How long after the stored date the file is exported: not at all, a day, weeks, over a year. */
    const GAPS = [0, 1, 45, 400];
    /** These compare thousands of dates. Give a slow machine more than the usual 5 seconds. */
    const UNHURRIED = 30_000;

    it.each([
      ['monthly', 30],
      ['quarterly', 12],
      ['yearly', 9],
    ] as const)(
      'are the dates Renewly expects for %s plans, whatever day they start',
      (cycle, count) => {
        for (const nextChargeDate of STARTS) {
          // A start date on the 29th, 30th or 31st can stand for the real billing day.
          for (const startDate of [nextChargeDate, '2020-01-31', '2020-01-30', '2020-02-29']) {
            const subscription = plan(cycle, nextChargeDate, { startDate });
            for (const gap of GAPS) {
              const today = toIsoDate(addDays(parseISO(nextChargeDate), gap));

              expect(
                calendarDates(subscription, today, count),
                `${cycle} ${nextChargeDate} (started ${startDate}) on ${today}`,
              ).toEqual(renewlyDates(subscription, today, count));
            }
          }
        }
      },
      UNHURRIED,
    );

    it.each([
      ['weekly', undefined],
      ['custom', 1],
      ['custom', 7],
      ['custom', 10],
      ['custom', 28],
      ['custom', 45],
      ['custom', 365],
    ] as const)(
      'are the dates Renewly expects for a %s plan (every %s days)',
      (cycle, days) => {
        for (const nextChargeDate of STARTS.filter((_date, index) => index % 3 === 0)) {
          const subscription = plan(cycle, nextChargeDate, { intervalDays: days });
          for (const gap of GAPS) {
            const today = toIsoDate(addDays(parseISO(nextChargeDate), gap));

            expect(
              calendarDates(subscription, today, 12),
              `${cycle} ${nextChargeDate} on ${today}`,
            ).toEqual(renewlyDates(subscription, today, 12));
          }
        }
      },
      UNHURRIED,
    );

    it('are the dates Renewly expects for the subscriptions of the dashboard fixture', () => {
      for (const subscription of dashboardSubscriptions()) {
        if (subscription.status !== 'active') continue;
        expect(calendarDates(subscription, TODAY, 20), subscription.name).toEqual(
          renewlyDates(subscription, TODAY, 20),
        );
      }
    });
  });

  describe('the reminder', () => {
    const alarmOf = (event: IcsComponent): IcsComponent => {
      const [alarm, ...others] = blocks(event, 'VALARM');
      if (!alarm || others.length > 0) throw new Error('Expected exactly one alarm');
      return alarm;
    };

    it('is a message on screen that says what renews, when and for how much', () => {
      const alarm = alarmOf(eventFor(netflix));

      expect(property(alarm, 'ACTION').value).toBe('DISPLAY');
      expect(text(alarm, 'DESCRIPTION')).toBe('Netflix renews in 3 days: $17.99');
    });

    it.each([
      [0, 'Netflix renews today: $17.99'],
      [1, 'Netflix renews tomorrow: $17.99'],
      [7, 'Netflix renews in 7 days: $17.99'],
    ])('says how far off the charge is when set to %i days', (reminderDaysBefore, message) => {
      const alarm = alarmOf(eventFor(netflix, { reminderDaysBefore }));
      expect(text(alarm, 'DESCRIPTION')).toBe(message);
    });

    it.each([0, 1, 2, 3, 7, 14, 30])(
      'goes off at 9 in the morning, %i days before the charge',
      (reminderDaysBefore) => {
        const alarm = alarmOf(eventFor(netflix, { reminderDaysBefore }));
        const trigger = property(alarm, 'TRIGGER');

        // An all-day event starts at midnight, and the trigger counts from there.
        const hoursFromMidnight = durationSeconds(trigger.value) / 3_600;
        expect(hoursFromMidnight).toBe(9 - reminderDaysBefore * 24);
        // Counted from the start of the event, which is the default and so not spelled out.
        expect(trigger.params).toEqual({});
      },
    );

    it('uses the reminder setting for every event in the file', () => {
      const events = eventsOf(exported(dashboardSubscriptions(), { reminderDaysBefore: 5 }));
      const triggers = events.map((event) => property(alarmOf(event), 'TRIGGER').value);

      expect(new Set(triggers)).toEqual(new Set(['-P4DT15H']));
    });
  });

  describe('awkward text', () => {
    it('escapes commas, semicolons, backslashes and line breaks in a name', () => {
      const awkward = makeSubscription({
        name: 'Rent; water, power \\ gas',
        paymentLabel: 'Direct debit, joint account',
      });
      const event = eventFor(awkward);

      expect(property(event, 'SUMMARY').value).toBe('Rent\\; water\\, power \\\\ gas: $10.00');
      expect(text(event, 'SUMMARY')).toBe('Rent; water, power \\ gas: $10.00');
      expect(text(event, 'DESCRIPTION')).toBe(
        '$10.00 / month\nPaid with: Direct debit, joint account',
      );
    });

    it('folds a long line without breaking it, and reads back the same', () => {
      const long = makeSubscription({
        name: 'A very long name for a subscription, which nobody would ever type out in full',
      });
      const file = buildIcs([long], OPTIONS);

      expect(file).toContain('\r\n ');
      expect(text(eventFor(long), 'SUMMARY')).toBe(`${long.name}: $10.00`);
    });

    it('never cuts a character in half when it folds', () => {
      // Two bytes (é), three (€) and four (the clapper board) per character.
      for (const filler of ['é', '€', '\u{1F3AC}']) {
        for (let length = 15; length <= 40; length += 1) {
          const name = filler.repeat(length);
          const event = eventFor(makeSubscription({ name }));
          expect(text(event, 'SUMMARY')).toBe(`${name}: $10.00`);
        }
      }
    });

    it('keeps the cancel link whole, however long it is', () => {
      const cancelUrl = `https://example.com/account/cancel?${'reason=too-expensive&'.repeat(8)}ok=1`;
      const event = eventFor(makeSubscription({ cancelUrl }));

      expect(property(event, 'URL').value).toBe(cancelUrl);
      expect(text(event, 'DESCRIPTION')).toContain(`Cancel or change: ${cancelUrl}`);
    });
  });

  describe('input it cannot use', () => {
    it.each([-1, 1.5, Number.NaN])('throws a RangeError for a reminder of %s days', (days) => {
      expect(() => buildIcs([netflix], { ...OPTIONS, reminderDaysBefore: days })).toThrow(
        RangeError,
      );
    });

    it('throws a RangeError when today is not a date', () => {
      expect(() => buildIcs([netflix], { ...OPTIONS, today: 'today' })).toThrow(RangeError);
    });

    it('throws a RangeError for a custom cycle without a number of days', () => {
      const broken = { ...netflix, cycle: 'custom' as const };
      expect(() => buildIcs([broken], OPTIONS)).toThrow(RangeError);
    });
  });

  describe.each(TIME_ZONES)('in the %s time zone', (timeZone, offsetMinutes) => {
    it('writes the same file as everywhere else', () => {
      const subscriptions = dashboardSubscriptions();
      const elsewhere = buildIcs(subscriptions, OPTIONS);
      setTimeZone(timeZone);
      expect(januaryOffsetMinutes()).toBe(offsetMinutes);

      const here = buildIcs(subscriptions, OPTIONS);

      expect(here).toBe(elsewhere);
      const starts = eventsOf(parseIcs(here)).map((event) => dateValue(event, 'DTSTART'));
      expect(starts.slice(0, 3)).toEqual(['2025-06-15', '2025-06-17', '2025-06-19']);
      expect(calendarDates(plan('monthly', '2025-01-31'), '2025-02-01', 3)).toEqual([
        '2025-02-28',
        '2025-03-31',
        '2025-04-30',
      ]);
    });
  });
});

describe('recurrenceRule', () => {
  it('reads only what decides when a plan is charged', () => {
    expect(recurrenceRule({ cycle: 'monthly', nextChargeDate: '2025-06-19' })).toBe('FREQ=MONTHLY');
    expect(recurrenceRule({ cycle: 'weekly', nextChargeDate: '2025-06-19' })).toBe('FREQ=WEEKLY');
  });

  it('uses the billing day that startDate remembers, for monthly and quarterly plans', () => {
    const hint = (startDate: string, cycle: Cycle = 'monthly') =>
      recurrenceRule({ cycle, nextChargeDate: '2025-02-28', startDate });

    expect(hint('2024-01-31')).toBe('FREQ=MONTHLY;BYMONTHDAY=-1');
    expect(hint('2024-01-30')).toBe('FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1');
    expect(hint('2024-01-29')).toBe('FREQ=MONTHLY;BYMONTHDAY=28,29;BYSETPOS=-1');
    expect(hint('2024-01-28')).toBe('FREQ=MONTHLY');
    expect(hint('2024-01-15')).toBe('FREQ=MONTHLY');
    expect(hint('2024-01-31', 'quarterly')).toBe('FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=-1');
  });

  it('puts a yearly plan on the last day of February only when it is billed after the 28th', () => {
    const yearly = (nextChargeDate: string, startDate?: string) =>
      recurrenceRule({ cycle: 'yearly', nextChargeDate, startDate });

    expect(yearly('2025-02-28', '2020-02-29')).toBe('FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1');
    expect(yearly('2028-02-29')).toBe('FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1');
    expect(yearly('2025-02-28', '2020-02-28')).toBe('FREQ=YEARLY');
    expect(yearly('2025-02-28')).toBe('FREQ=YEARLY');
    // Every April has a 30th and every January a 31st: nothing to work around.
    expect(yearly('2025-04-30', '2020-01-31')).toBe('FREQ=YEARLY');
    expect(yearly('2025-01-31')).toBe('FREQ=YEARLY');
  });

  it('ignores intervalDays unless the cycle is custom', () => {
    expect(
      recurrenceRule({ cycle: 'monthly', nextChargeDate: '2025-06-19', intervalDays: 10 }),
    ).toBe('FREQ=MONTHLY');
  });

  it.each([undefined, 0, -7, 2.5, Number.NaN])(
    'throws a RangeError for a custom cycle with intervalDays %s',
    (intervalDays) => {
      expect(() =>
        recurrenceRule({ cycle: 'custom', nextChargeDate: '2025-06-19', intervalDays }),
      ).toThrow(RangeError);
    },
  );

  it('throws a RangeError for a date that is not a date', () => {
    expect(() => recurrenceRule({ cycle: 'monthly', nextChargeDate: '2025-02-30' })).toThrow(
      RangeError,
    );
  });
});

describe('alarmTrigger', () => {
  it.each([
    [0, 'PT9H'],
    [1, '-PT15H'],
    [2, '-P1DT15H'],
    [3, '-P2DT15H'],
    [30, '-P29DT15H'],
  ])('is 9:00, %i days ahead: %s', (daysBefore, trigger) => {
    expect(alarmTrigger(daysBefore)).toBe(trigger);
  });

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'throws a RangeError for %s days',
    (daysBefore) => {
      expect(() => alarmTrigger(daysBefore)).toThrow(RangeError);
    },
  );
});

describe('escapeIcsText', () => {
  it.each([
    ['plain text', 'plain text'],
    ['a, b', 'a\\, b'],
    ['a; b', 'a\\; b'],
    ['a \\ b', 'a \\\\ b'],
    ['line one\nline two', 'line one\\nline two'],
    ['line one\r\nline two', 'line one\\nline two'],
    ['line one\rline two', 'line one\\nline two'],
    ['a:b "c"', 'a:b "c"'],
    ['tab\tkept', 'tab\tkept'],
    ['bell\u0007 and escape\u001b and delete\u007f gone', 'bell and escape and delete gone'],
    ['', ''],
  ])('writes %j as %j', (input, output) => {
    expect(escapeIcsText(input)).toBe(output);
  });

  it('escapes a backslash before anything else, so nothing is escaped twice', () => {
    expect(escapeIcsText('\\,')).toBe('\\\\\\,');
    expect(escapeIcsText('\\n')).toBe('\\\\n');
  });
});

describe('foldIcsLine', () => {
  const bytes = (line: string) => new TextEncoder().encode(line).length;

  it('leaves a line of 75 bytes or fewer alone', () => {
    expect(foldIcsLine('SUMMARY:Netflix')).toBe('SUMMARY:Netflix');
    expect(foldIcsLine('x'.repeat(75))).toBe('x'.repeat(75));
    expect(foldIcsLine('')).toBe('');
  });

  it('breaks a longer line every 75 bytes and starts each continuation with a space', () => {
    const folded = foldIcsLine('x'.repeat(200)).split('\r\n');

    expect(folded).toEqual(['x'.repeat(75), ` ${'x'.repeat(74)}`, ` ${'x'.repeat(51)}`]);
  });

  it('counts bytes, not characters', () => {
    // 40 euro signs are 120 bytes: 25 fit on the first line, 24 on each one after it.
    const folded = foldIcsLine('€'.repeat(40)).split('\r\n');

    expect(folded).toEqual(['€'.repeat(25), ` ${'€'.repeat(15)}`]);
    for (const line of folded) expect(bytes(line)).toBeLessThanOrEqual(75);
  });

  it('gives back the original when the folds are taken out again', () => {
    const line = `DESCRIPTION:${'Größe für €5 \u{1F3AC} '.repeat(12)}`;
    const folded = foldIcsLine(line);

    for (const part of folded.split('\r\n')) expect(bytes(part)).toBeLessThanOrEqual(75);
    expect(folded.replaceAll('\r\n ', '')).toBe(line);
  });
});

describe('icsFileName', () => {
  it('has a name for all of them', () => {
    expect(icsFileName()).toBe('renewly-subscriptions.ics');
  });

  it.each([
    ['Netflix', 'renewly-netflix.ics'],
    ['The New York Times', 'renewly-the-new-york-times.ics'],
    ['iCloud+ 200 GB', 'renewly-icloud-200-gb.ics'],
    ['Pokémon GO', 'renewly-pokemon-go.ics'],
    ['  Rent / water  ', 'renewly-rent-water.ics'],
    ['../../etc/passwd', 'renewly-etc-passwd.ics'],
    ['日本語', 'renewly-subscription.ics'],
    ['???', 'renewly-subscription.ics'],
  ])('names the file for "%s" %s', (name, fileName) => {
    expect(icsFileName({ name })).toBe(fileName);
  });

  it('keeps a long name to a sensible length, without a dash at the end', () => {
    const fileName = icsFileName({ name: 'word '.repeat(30) });

    expect(fileName).toBe('renewly-word-word-word-word-word-word-word-word.ics');
    expect(fileName.length).toBeLessThanOrEqual(52);
  });
});
