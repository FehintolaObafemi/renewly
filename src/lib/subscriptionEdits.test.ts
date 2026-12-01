import { describe, expect, it } from 'vitest';
import { makeSubscription, testUuid } from '../test/factories';
import { subscriptionSchema, type SubscriptionDraft } from './schemas';
import {
  applyStatus,
  applySubscriptionEdit,
  createSubscription,
  keepChargeDateCurrent,
} from './subscriptionEdits';

/** Noon local time on 15 June 2025, so "today" is 2025-06-15 in every time zone. */
const NOW = new Date(2025, 5, 15, 12, 0, 0);
const LATER = new Date(2025, 8, 1, 9, 30, 0);

const draft: SubscriptionDraft = {
  name: 'Netflix',
  amountCents: 1549,
  currency: 'USD',
  cycle: 'monthly',
  nextChargeDate: '2025-07-04',
  startDate: '2021-03-04',
  category: 'Streaming',
  paymentLabel: 'Visa ending 4242',
  cancelUrl: 'https://www.netflix.com/cancelplan',
  notes: '',
  status: 'active',
};

describe('createSubscription', () => {
  it('adds the id, both timestamps and an empty price history', () => {
    const created = createSubscription(draft, testUuid(1), NOW);

    expect(created).toEqual({
      ...draft,
      id: testUuid(1),
      priceHistory: [],
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    expect(subscriptionSchema.parse(created)).toEqual(created);
  });

  it('keeps the optional fields that were filled in', () => {
    const full: SubscriptionDraft = {
      ...draft,
      cycle: 'custom',
      intervalDays: 28,
      trialEndsOn: '2025-06-20',
      usage: 2,
    };
    const created = createSubscription(full, testUuid(2), NOW);

    expect(created).toMatchObject({ intervalDays: 28, trialEndsOn: '2025-06-20', usage: 2 });
    expect(subscriptionSchema.safeParse(created).success).toBe(true);
  });

  it('moves a next charge date that is already past to the next one that is not', () => {
    const late = createSubscription({ ...draft, nextChargeDate: '2025-05-04' }, testUuid(3), NOW);
    expect(late.nextChargeDate).toBe('2025-07-04');
  });

  it('keeps a charge that is due today', () => {
    const due = createSubscription({ ...draft, nextChargeDate: '2025-06-15' }, testUuid(4), NOW);
    expect(due.nextChargeDate).toBe('2025-06-15');
  });

  it('leaves a past date alone when the subscription is not active', () => {
    const paused = createSubscription(
      { ...draft, nextChargeDate: '2025-05-04', status: 'paused' },
      testUuid(5),
      NOW,
    );
    expect(paused.nextChargeDate).toBe('2025-05-04');
  });
});

describe('applySubscriptionEdit', () => {
  const existing = createSubscription(draft, testUuid(1), NOW);

  it('replaces the edited fields and keeps the id and creation time', () => {
    const fiveDaysLater = new Date(2025, 5, 20, 9, 0, 0);
    const edited = applySubscriptionEdit(
      existing,
      { ...draft, name: 'Netflix Premium', category: 'Other', notes: 'Shared', usage: 5 },
      fiveDaysLater,
    );

    expect(edited).toEqual({
      ...existing,
      name: 'Netflix Premium',
      category: 'Other',
      notes: 'Shared',
      usage: 5,
      updatedAt: fiveDaysLater.toISOString(),
    });
    expect(edited.createdAt).toBe(NOW.toISOString());
    expect(subscriptionSchema.parse(edited)).toEqual(edited);
  });

  it('adds the old price to the price history when the amount changes', () => {
    const edited = applySubscriptionEdit(existing, { ...draft, amountCents: 1799 }, LATER);

    expect(edited.amountCents).toBe(1799);
    expect(edited.priceHistory).toEqual([{ date: '2025-09-01', amountCents: 1549 }]);
  });

  it('records a price cut as well as a rise', () => {
    const edited = applySubscriptionEdit(existing, { ...draft, amountCents: 999 }, LATER);
    expect(edited.priceHistory).toEqual([{ date: '2025-09-01', amountCents: 1549 }]);
  });

  it('adds one entry per change, in the order the changes were made', () => {
    const first = applySubscriptionEdit(existing, { ...draft, amountCents: 1799 }, LATER);
    const second = applySubscriptionEdit(
      first,
      { ...draft, amountCents: 1999 },
      new Date(2026, 0, 20, 8),
    );
    const third = applySubscriptionEdit(
      second,
      { ...draft, amountCents: 2299 },
      new Date(2026, 0, 20, 9),
    );

    expect(third.priceHistory).toEqual([
      { date: '2025-09-01', amountCents: 1549 },
      { date: '2026-01-20', amountCents: 1799 },
      { date: '2026-01-20', amountCents: 1999 },
    ]);
    expect(third.amountCents).toBe(2299);
  });

  it('leaves the price history alone when the amount stays the same', () => {
    const withHistory = { ...existing, priceHistory: [{ date: '2023-10-18', amountCents: 1399 }] };
    const edited = applySubscriptionEdit(withHistory, { ...draft, name: 'Renamed' }, LATER);

    expect(edited.priceHistory).toBe(withHistory.priceHistory);
  });

  it('does not treat a change of currency alone as a change of price', () => {
    const edited = applySubscriptionEdit(existing, { ...draft, currency: 'EUR' }, LATER);
    expect(edited.currency).toBe('EUR');
    expect(edited.priceHistory).toEqual([]);
  });

  it('dates the entry with the local calendar day, not the UTC one', () => {
    // 23:30 local time on 31 August is already 1 September in UTC for half the world.
    const lateEvening = new Date(2025, 7, 31, 23, 30, 0);
    const edited = applySubscriptionEdit(existing, { ...draft, amountCents: 1799 }, lateEvening);
    expect(edited.priceHistory).toEqual([{ date: '2025-08-31', amountCents: 1549 }]);
  });

  it('drops fields that the draft no longer has', () => {
    const custom = createSubscription(
      { ...draft, cycle: 'custom', intervalDays: 28, trialEndsOn: '2025-06-20', usage: 3 },
      testUuid(2),
      NOW,
    );
    const edited = applySubscriptionEdit(custom, draft, LATER);

    expect(edited).not.toHaveProperty('intervalDays');
    expect(edited).not.toHaveProperty('trialEndsOn');
    expect(edited).not.toHaveProperty('usage');
    expect(subscriptionSchema.safeParse(edited).success).toBe(true);
  });

  it('moves a past next charge date on, as creating does', () => {
    const edited = applySubscriptionEdit(
      existing,
      { ...draft, nextChargeDate: '2025-08-04' },
      LATER,
    );
    expect(edited.nextChargeDate).toBe('2025-09-04');
  });

  it('does not change the subscription it was given', () => {
    const before = structuredClone(existing);
    applySubscriptionEdit(existing, { ...draft, amountCents: 1799, name: 'Changed' }, LATER);
    expect(existing).toEqual(before);
  });
});

describe('applyStatus', () => {
  const active = makeSubscription({ status: 'active', nextChargeDate: '2025-07-01' });

  it.each(['paused', 'cancelled'] as const)('marks an active subscription as %s', (status) => {
    const changed = applyStatus(active, status, LATER);

    expect(changed).toEqual({ ...active, status, updatedAt: LATER.toISOString() });
  });

  it('returns the very same subscription when the status does not change', () => {
    expect(applyStatus(active, 'active', LATER)).toBe(active);
  });

  it('moves the next charge date on when a paused subscription becomes active again', () => {
    // Paused in June with a charge due on 1 July; resumed on 1 September.
    const paused = applyStatus(active, 'paused', NOW);
    expect(paused.nextChargeDate).toBe('2025-07-01');

    const resumed = applyStatus(paused, 'active', LATER);
    expect(resumed.status).toBe('active');
    expect(resumed.nextChargeDate).toBe('2025-09-01');
  });

  it('leaves the next charge date alone while pausing or cancelling', () => {
    const overdue = makeSubscription({ status: 'paused', nextChargeDate: '2025-03-01' });
    expect(applyStatus(overdue, 'cancelled', LATER).nextChargeDate).toBe('2025-03-01');
  });

  it('never touches the price history or the creation time', () => {
    const withHistory = makeSubscription({
      priceHistory: [{ date: '2024-01-01', amountCents: 900 }],
    });
    const changed = applyStatus(withHistory, 'cancelled', LATER);

    expect(changed.priceHistory).toEqual(withHistory.priceHistory);
    expect(changed.createdAt).toBe(withHistory.createdAt);
  });
});

describe('keepChargeDateCurrent', () => {
  it('returns the very same subscription when the date is today or later', () => {
    const upToDate = makeSubscription({ nextChargeDate: '2025-06-15' });
    expect(keepChargeDateCurrent(upToDate, '2025-06-15')).toBe(upToDate);
    expect(keepChargeDateCurrent(upToDate, '2025-06-01')).toBe(upToDate);
  });

  it('moves a past date on by whole cycles and changes nothing else', () => {
    const stale = makeSubscription({
      cycle: 'monthly',
      startDate: '2024-01-31',
      nextChargeDate: '2025-02-28',
    });
    const current = keepChargeDateCurrent(stale, '2025-03-01');

    // startDate shows the plan is billed on the 31st, so it returns to the 31st.
    expect(current).toEqual({ ...stale, nextChargeDate: '2025-03-31' });
    expect(current.updatedAt).toBe(stale.updatedAt);
  });

  it.each(['paused', 'cancelled'] as const)('leaves a %s subscription alone', (status) => {
    const stale = makeSubscription({ status, nextChargeDate: '2025-01-01' });
    expect(keepChargeDateCurrent(stale, '2025-06-15')).toBe(stale);
  });
});
