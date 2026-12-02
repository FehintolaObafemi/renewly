import { describe, expect, it } from 'vitest';
import { DASHBOARD_TODAY, dashboardSubscriptions } from '../test/dashboardFixture';
import { makeSubscription, testUuid } from '../test/factories';
import {
  claimReminderKeys,
  describeReminders,
  dueReminders,
  MAX_REMINDER_LINES,
  reminderBody,
  reminderKey,
} from './reminders';
import type { Charge } from './upcoming';

const TODAY = '2025-06-15';

const netflix = makeSubscription({
  name: 'Netflix',
  amountCents: 1799,
  nextChargeDate: '2025-06-18',
});
const spotify = makeSubscription({
  name: 'Spotify',
  amountCents: 1000,
  currency: 'EUR',
  nextChargeDate: '2025-06-16',
});
const paper = makeSubscription({
  name: 'Sunday paper',
  amountCents: 450,
  cycle: 'weekly',
  nextChargeDate: '2025-06-15',
});
const later = makeSubscription({ name: 'Later', nextChargeDate: '2025-06-19' });

const names = (charges: readonly Charge[]) => charges.map(({ date, name }) => `${date} ${name}`);

describe('dueReminders', () => {
  it('lists the charges from today up to the reminder day, soonest first', () => {
    expect(names(dueReminders([netflix, later, spotify, paper], 3, TODAY))).toEqual([
      '2025-06-15 Sunday paper',
      '2025-06-16 Spotify',
      '2025-06-18 Netflix',
    ]);
  });

  it('includes the charge that is exactly that many days away, and not the next day’s', () => {
    expect(names(dueReminders([netflix, later], 3, TODAY))).toEqual(['2025-06-18 Netflix']);
    expect(names(dueReminders([netflix, later], 4, TODAY))).toEqual([
      '2025-06-18 Netflix',
      '2025-06-19 Later',
    ]);
    expect(dueReminders([netflix, later], 2, TODAY)).toEqual([]);
  });

  it('lists only what is charged today when set to 0 days', () => {
    expect(names(dueReminders([netflix, spotify, paper], 0, TODAY))).toEqual([
      '2025-06-15 Sunday paper',
    ]);
  });

  it('can list the same subscription twice when the reminder reaches past its next charge', () => {
    expect(names(dueReminders([paper], 7, TODAY))).toEqual([
      '2025-06-15 Sunday paper',
      '2025-06-22 Sunday paper',
    ]);
  });

  it('leaves out paused and cancelled subscriptions', () => {
    const paused = makeSubscription({ status: 'paused', nextChargeDate: '2025-06-16' });
    const cancelled = makeSubscription({ status: 'cancelled', nextChargeDate: '2025-06-16' });

    expect(dueReminders([paused, cancelled], 3, TODAY)).toEqual([]);
  });

  it('is empty when nothing is due, or there is nothing at all', () => {
    expect(dueReminders([later], 3, TODAY)).toEqual([]);
    expect(dueReminders([], 3, TODAY)).toEqual([]);
  });

  it('finds the charges of the dashboard fixture that are three days away or less', () => {
    expect(names(dueReminders(dashboardSubscriptions(), 3, DASHBOARD_TODAY))).toEqual([
      '2025-06-15 Sunday paper',
      '2025-06-17 Spotify',
    ]);
  });

  it.each([-1, 1.5, Number.NaN])('throws a RangeError for %s days', (days) => {
    expect(() => dueReminders([netflix], days, TODAY)).toThrow(RangeError);
  });
});

describe('reminderKey', () => {
  it('names a subscription’s charge on a day', () => {
    expect(reminderKey({ subscriptionId: testUuid(7), date: '2025-06-18' })).toBe(
      '00000000-0000-4000-8000-000000000007:2025-06-18',
    );
  });

  it('differs for another day and for another subscription', () => {
    const [first, second] = dueReminders([paper], 7, TODAY);
    const [other] = dueReminders([netflix], 3, TODAY);
    if (!first || !second || !other) throw new Error('Expected three charges');

    expect(reminderKey(first)).not.toBe(reminderKey(second));
    expect(reminderKey(first)).not.toBe(reminderKey({ ...other, date: first.date }));
  });
});

describe('claimReminderKeys', () => {
  const a = `${testUuid(1)}:2025-06-16`;
  const b = `${testUuid(2)}:2025-06-18`;
  const c = `${testUuid(3)}:2025-06-15`;

  it('claims everything the first time', () => {
    expect(claimReminderKeys([], [a, b], TODAY)).toEqual({ claimed: [a, b], notifiedKeys: [a, b] });
  });

  it('never claims a reminder that has been sent before', () => {
    expect(claimReminderKeys([a], [a, b], TODAY)).toEqual({ claimed: [b], notifiedKeys: [a, b] });
    expect(claimReminderKeys([a, b], [a, b], TODAY)).toEqual({ claimed: [], notifiedKeys: [a, b] });
  });

  it('claims nothing when there is nothing to send', () => {
    expect(claimReminderKeys([a], [], TODAY)).toEqual({ claimed: [], notifiedKeys: [a] });
  });

  it('claims a reminder once, even when it is asked for twice in one go', () => {
    expect(claimReminderKeys([], [a, a, b, a], TODAY).claimed).toEqual([a, b]);
  });

  it('keeps a reminder for today: its charge has not passed yet', () => {
    expect(claimReminderKeys([c], [c], TODAY)).toEqual({ claimed: [], notifiedKeys: [c] });
  });

  it('forgets reminders for charges that have passed', () => {
    const yesterday = `${testUuid(4)}:2025-06-14`;
    const lastYear = `${testUuid(5)}:2024-12-31`;

    expect(claimReminderKeys([lastYear, a, yesterday], [b], TODAY)).toEqual({
      claimed: [b],
      notifiedKeys: [a, b],
    });
  });

  it('forgets them even when there is nothing new to claim', () => {
    const yesterday = `${testUuid(4)}:2025-06-14`;
    expect(claimReminderKeys([yesterday, a], [a], TODAY).notifiedKeys).toEqual([a]);
  });

  it('throws away anything in the list that is not a reminder', () => {
    const junk = [
      '',
      'changed',
      '2025-06-20',
      ':2025-06-20x',
      `${testUuid(6)}:2025-02-30`,
      // Not dates, though as text they come after today.
      `${testUuid(6)}:2025-13-45`,
      `${testUuid(6)}:9999-99-99`,
      `${testUuid(6)}:tomorrow!!`,
    ];

    expect(claimReminderKeys([...junk, a], [], TODAY).notifiedKeys).toEqual([a]);
  });

  it('does not list a reminder twice', () => {
    expect(claimReminderKeys([a, a, b], [b], TODAY).notifiedKeys).toEqual([a, b]);
  });

  it('does not change the lists it is given', () => {
    const notified = Object.freeze([a]);
    const wanted = Object.freeze([a, b]);

    claimReminderKeys(notified, wanted, TODAY);

    expect(notified).toEqual([a]);
    expect(wanted).toEqual([a, b]);
  });
});

describe('describeReminders', () => {
  const reminderFor = (subscriptions: Parameters<typeof dueReminders>[0], days = 3) =>
    describeReminders(dueReminders(subscriptions, days, TODAY), TODAY, 'en-US');

  it('names a single charge, with how far off it is, what it costs and the day', () => {
    expect(reminderFor([netflix])).toEqual({
      title: 'Netflix renews in 3 days',
      lines: ['$17.99 on Wed, Jun 18'],
      more: 0,
    });
  });

  it('says "today" and "tomorrow" in words', () => {
    expect(reminderFor([paper]).title).toBe('Sunday paper renews today');
    expect(reminderFor([spotify]).title).toBe('Spotify renews tomorrow');
  });

  it('gives the amount in the currency the subscription is billed in', () => {
    expect(reminderFor([spotify]).lines).toEqual(['€10.00 on Mon, Jun 16']);
  });

  it('counts several charges and lists them soonest first', () => {
    expect(reminderFor([netflix, spotify, paper])).toEqual({
      title: '3 charges are coming up',
      lines: [
        'Sunday paper: today, $4.50',
        'Spotify: tomorrow, €10.00',
        'Netflix: in 3 days, $17.99',
      ],
      more: 0,
    });
  });

  it('counts two charges of the same subscription as two', () => {
    expect(reminderFor([paper], 7)).toEqual({
      title: '2 charges are coming up',
      lines: ['Sunday paper: today, $4.50', 'Sunday paper: in 7 days, $4.50'],
      more: 0,
    });
  });

  it('names the first three and counts the rest', () => {
    const many = [1, 2, 3, 4, 5].map((n) =>
      makeSubscription({ name: `Plan ${n}`, nextChargeDate: '2025-06-16' }),
    );
    const reminder = reminderFor(many);

    expect(reminder.title).toBe('5 charges are coming up');
    expect(reminder.lines).toEqual([
      'Plan 1: tomorrow, $10.00',
      'Plan 2: tomorrow, $10.00',
      'Plan 3: tomorrow, $10.00',
    ]);
    expect(reminder.more).toBe(2);
    expect(MAX_REMINDER_LINES).toBe(3);
  });

  it('follows the locale it is given', () => {
    const reminder = describeReminders(dueReminders([netflix], 3, TODAY), TODAY, 'de-DE');

    expect(reminder.title).toBe('Netflix renews in 3 Tagen');
    expect(reminder.lines).toEqual(['17,99\u00a0$ on Mi., 18. Juni']);
  });

  it('throws a RangeError when there is nothing to describe', () => {
    expect(() => describeReminders([], TODAY)).toThrow(RangeError);
  });
});

describe('reminderBody', () => {
  it('is the one line of a single charge', () => {
    expect(reminderBody({ title: 't', lines: ['$17.99 on Wed, Jun 18'], more: 0 })).toBe(
      '$17.99 on Wed, Jun 18',
    );
  });

  it('puts each charge on its own line', () => {
    expect(reminderBody({ title: 't', lines: ['a', 'b'], more: 0 })).toBe('a\nb');
  });

  it('says how many more there are', () => {
    expect(reminderBody({ title: 't', lines: ['a', 'b', 'c'], more: 2 })).toBe(
      'a\nb\nc\nand 2 more',
    );
  });
});
