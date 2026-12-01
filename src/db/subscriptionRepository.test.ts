import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { DEMO_SUBSCRIPTION_COUNT } from '../lib/demoData';
import { subscriptionSchema, type Subscription, type SubscriptionDraft } from '../lib/schemas';
import { resetDatabase } from '../test/database';
import { makeSubscription } from '../test/factories';
import { db, SETTINGS_KEY } from './db';
import {
  addSubscription,
  deleteSubscription,
  getSubscription,
  listSubscriptions,
  loadDemoData,
  rollForwardSubscriptions,
  setSubscriptionStatus,
  SubscriptionNotFoundError,
  updateSubscription,
} from './subscriptionRepository';

/** Noon local time, so "today" is 2025-06-15 wherever the tests run. */
const NOW = new Date(2025, 5, 15, 12, 0, 0);
const LATER = new Date(2025, 8, 1, 9, 30, 0);

const netflix: SubscriptionDraft = {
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

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** What a page reload does to the database: the connection goes away and is opened again. */
async function reload(): Promise<void> {
  db.close();
  await db.open();
}

beforeEach(resetDatabase);

describe('addSubscription', () => {
  it('stores the subscription and returns it as stored', async () => {
    const added = await addSubscription(netflix, NOW);

    expect(added).toEqual({
      ...netflix,
      id: added.id,
      priceHistory: [],
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    expect(added.id).toMatch(UUID_V4);
    expect(await getSubscription(added.id)).toEqual(added);
    expect(subscriptionSchema.parse(added)).toEqual(added);
  });

  it('gives every subscription its own id', async () => {
    const first = await addSubscription(netflix, NOW);
    const second = await addSubscription(netflix, NOW);

    expect(first.id).not.toBe(second.id);
    expect(await db.subscriptions.count()).toBe(2);
  });

  it('moves a next charge date that has already passed on to the next charge', async () => {
    const added = await addSubscription({ ...netflix, nextChargeDate: '2025-01-31' }, NOW);
    expect(added.nextChargeDate).toBe('2025-06-30');
  });

  it('uses the current time when none is given', async () => {
    const before = Date.now();
    const added = await addSubscription({ ...netflix, nextChargeDate: '2999-01-01' });
    const after = Date.now();

    const createdAt = Date.parse(added.createdAt);
    expect(createdAt).toBeGreaterThanOrEqual(before);
    expect(createdAt).toBeLessThanOrEqual(after);
  });

  it.each([
    ['an empty name', { name: '   ' }],
    ['a negative amount', { amountCents: -1 }],
    ['an amount with fractions of a cent', { amountCents: 9.5 }],
    ['a lower-case currency', { currency: 'usd' }],
    ['an impossible date', { nextChargeDate: '2025-02-30' }],
    ['a custom cycle without its interval', { cycle: 'custom' as const }],
    ['an interval on a monthly cycle', { intervalDays: 30 }],
    ['a javascript: link', { cancelUrl: 'javascript:alert(1)' }],
    ['a rating out of range', { usage: 6 }],
  ])('refuses %s and stores nothing', async (_label, change) => {
    await expect(addSubscription({ ...netflix, ...change }, NOW)).rejects.toBeInstanceOf(ZodError);
    expect(await db.subscriptions.count()).toBe(0);
  });

  it('stores only the fields of a subscription, dropping anything extra', async () => {
    const withExtras = { ...netflix, id: 'chosen-by-caller', isAdmin: true } as SubscriptionDraft;
    const added = await addSubscription(withExtras, NOW);

    expect(added.id).toMatch(UUID_V4);
    expect(added).not.toHaveProperty('isAdmin');
    expect(await getSubscription(added.id)).not.toHaveProperty('isAdmin');
  });
});

describe('listSubscriptions and getSubscription', () => {
  it('lists nothing in a new database', async () => {
    expect(await listSubscriptions()).toEqual([]);
  });

  it('lists everything that has been added', async () => {
    const a = await addSubscription(netflix, NOW);
    const b = await addSubscription({ ...netflix, name: 'Spotify', category: 'Music' }, NOW);

    const listed = await listSubscriptions();
    expect(listed).toHaveLength(2);
    expect(listed).toEqual(expect.arrayContaining([a, b]));
  });

  it('returns undefined for an id that does not exist', async () => {
    expect(await getSubscription('3f2b1c9e-8a4d-4e6f-9b1a-2c3d4e5f6a7b')).toBeUndefined();
  });
});

describe('updateSubscription', () => {
  let stored: Subscription;

  beforeEach(async () => {
    stored = await addSubscription(netflix, NOW);
  });

  it('replaces the edited fields and records when', async () => {
    const edit = { ...netflix, name: 'Netflix Premium', notes: 'Shared', usage: 5 };
    const updated = await updateSubscription(stored.id, edit, new Date(2025, 5, 20, 9));

    expect(updated).toEqual({
      ...stored,
      name: 'Netflix Premium',
      notes: 'Shared',
      usage: 5,
      updatedAt: new Date(2025, 5, 20, 9).toISOString(),
    });
    expect(await getSubscription(stored.id)).toEqual(updated);
    expect(await db.subscriptions.count()).toBe(1);
  });

  it('adds the old price to the price history when the amount changes', async () => {
    const updated = await updateSubscription(stored.id, { ...netflix, amountCents: 1799 }, LATER);

    expect(updated.amountCents).toBe(1799);
    expect(updated.priceHistory).toEqual([{ date: '2025-09-01', amountCents: 1549 }]);
    expect((await getSubscription(stored.id))?.priceHistory).toEqual([
      { date: '2025-09-01', amountCents: 1549 },
    ]);
  });

  it('builds the history up over several changes', async () => {
    await updateSubscription(stored.id, { ...netflix, amountCents: 1799 }, LATER);
    await updateSubscription(stored.id, { ...netflix, amountCents: 1799, notes: 'x' }, LATER);
    const updated = await updateSubscription(
      stored.id,
      { ...netflix, amountCents: 1999 },
      new Date(2026, 1, 10, 12),
    );

    expect(updated.priceHistory).toEqual([
      { date: '2025-09-01', amountCents: 1549 },
      { date: '2026-02-10', amountCents: 1799 },
    ]);
  });

  it('adds nothing to the history when the amount is unchanged', async () => {
    const updated = await updateSubscription(stored.id, { ...netflix, name: 'Renamed' }, LATER);
    expect(updated.priceHistory).toEqual([]);
  });

  it('removes fields that were cleared in the form', async () => {
    const custom = await addSubscription(
      { ...netflix, cycle: 'custom', intervalDays: 28, trialEndsOn: '2025-07-01', usage: 3 },
      NOW,
    );

    await updateSubscription(custom.id, netflix, LATER);

    const saved = await getSubscription(custom.id);
    expect(saved).not.toHaveProperty('intervalDays');
    expect(saved).not.toHaveProperty('trialEndsOn');
    expect(saved).not.toHaveProperty('usage');
    expect(saved?.cycle).toBe('monthly');
  });

  it('throws SubscriptionNotFoundError for a subscription that has been deleted', async () => {
    await deleteSubscription(stored.id);

    await expect(updateSubscription(stored.id, netflix, LATER)).rejects.toBeInstanceOf(
      SubscriptionNotFoundError,
    );
    expect(await db.subscriptions.count()).toBe(0);
  });

  it('refuses invalid data and leaves the stored subscription as it was', async () => {
    await expect(
      updateSubscription(stored.id, { ...netflix, amountCents: 1799, currency: 'usd' }, LATER),
    ).rejects.toBeInstanceOf(ZodError);

    expect(await getSubscription(stored.id)).toEqual(stored);
  });
});

describe('setSubscriptionStatus', () => {
  it.each(['paused', 'cancelled'] as const)('marks a subscription as %s', async (status) => {
    const stored = await addSubscription(netflix, NOW);

    const changed = await setSubscriptionStatus(stored.id, status, LATER);

    expect(changed).toEqual({ ...stored, status, updatedAt: LATER.toISOString() });
    expect(await getSubscription(stored.id)).toEqual(changed);
  });

  it('makes a paused subscription active again, due on its next charge from today', async () => {
    const stored = await addSubscription(netflix, NOW);
    await setSubscriptionStatus(stored.id, 'paused', NOW);

    const resumed = await setSubscriptionStatus(stored.id, 'active', LATER);

    expect(resumed.status).toBe('active');
    expect(resumed.nextChargeDate).toBe('2025-09-04');
  });

  it('changes nothing, not even the timestamp, when the status is already set', async () => {
    const stored = await addSubscription(netflix, NOW);

    expect(await setSubscriptionStatus(stored.id, 'active', LATER)).toEqual(stored);
    expect(await getSubscription(stored.id)).toEqual(stored);
  });

  it('never touches the price or its history', async () => {
    const stored = await addSubscription(netflix, NOW);
    const repriced = await updateSubscription(stored.id, { ...netflix, amountCents: 1799 }, NOW);

    const cancelled = await setSubscriptionStatus(stored.id, 'cancelled', LATER);

    expect(cancelled.amountCents).toBe(1799);
    expect(cancelled.priceHistory).toEqual(repriced.priceHistory);
  });

  it('throws SubscriptionNotFoundError for an id that does not exist', async () => {
    await expect(
      setSubscriptionStatus('3f2b1c9e-8a4d-4e6f-9b1a-2c3d4e5f6a7b', 'paused'),
    ).rejects.toBeInstanceOf(SubscriptionNotFoundError);
  });
});

describe('deleteSubscription', () => {
  it('removes that subscription and no other', async () => {
    const keep = await addSubscription({ ...netflix, name: 'Keep' }, NOW);
    const remove = await addSubscription({ ...netflix, name: 'Remove' }, NOW);

    await deleteSubscription(remove.id);

    expect(await listSubscriptions()).toEqual([keep]);
  });

  it('does nothing, without complaint, when the subscription is already gone', async () => {
    const stored = await addSubscription(netflix, NOW);
    await deleteSubscription(stored.id);

    await expect(deleteSubscription(stored.id)).resolves.toBeUndefined();
    expect(await db.subscriptions.count()).toBe(0);
  });
});

describe('rollForwardSubscriptions', () => {
  it('moves active subscriptions with a past date on to their next charge', async () => {
    const monthly = makeSubscription({ cycle: 'monthly', nextChargeDate: '2025-05-20' });
    const weekly = makeSubscription({ cycle: 'weekly', nextChargeDate: '2025-06-10' });
    const yearly = makeSubscription({ cycle: 'yearly', nextChargeDate: '2024-06-14' });
    await db.subscriptions.bulkAdd([monthly, weekly, yearly]);

    const moved = await rollForwardSubscriptions('2025-06-15');

    expect(moved).toBe(3);
    expect((await getSubscription(monthly.id))?.nextChargeDate).toBe('2025-06-20');
    expect((await getSubscription(weekly.id))?.nextChargeDate).toBe('2025-06-17');
    expect((await getSubscription(yearly.id))?.nextChargeDate).toBe('2026-06-14');
  });

  it('leaves alone what is due today or later, and what is paused or cancelled', async () => {
    const dueToday = makeSubscription({ nextChargeDate: '2025-06-15' });
    const future = makeSubscription({ nextChargeDate: '2025-08-01' });
    const paused = makeSubscription({ nextChargeDate: '2025-01-01', status: 'paused' });
    const cancelled = makeSubscription({ nextChargeDate: '2024-01-01', status: 'cancelled' });
    const all = [dueToday, future, paused, cancelled];
    await db.subscriptions.bulkAdd(all);

    expect(await rollForwardSubscriptions('2025-06-15')).toBe(0);
    expect(await listSubscriptions()).toEqual(expect.arrayContaining(all));
  });

  it('changes the date and nothing else, not even updatedAt', async () => {
    const stale = makeSubscription({
      nextChargeDate: '2025-05-20',
      priceHistory: [{ date: '2024-01-01', amountCents: 900 }],
      usage: 3,
    });
    await db.subscriptions.add(stale);

    await rollForwardSubscriptions('2025-06-15');

    expect(await getSubscription(stale.id)).toEqual({ ...stale, nextChargeDate: '2025-06-20' });
  });

  it('returns a plan billed on the 31st to the 31st after a short month', async () => {
    const billedOnThe31st = makeSubscription({
      cycle: 'monthly',
      startDate: '2024-01-31',
      nextChargeDate: '2025-02-28',
    });
    await db.subscriptions.add(billedOnThe31st);

    await rollForwardSubscriptions('2025-03-01');

    expect((await getSubscription(billedOnThe31st.id))?.nextChargeDate).toBe('2025-03-31');
  });

  it('does nothing the second time on the same day', async () => {
    await db.subscriptions.add(makeSubscription({ nextChargeDate: '2025-05-20' }));

    expect(await rollForwardSubscriptions('2025-06-15')).toBe(1);
    expect(await rollForwardSubscriptions('2025-06-15')).toBe(0);
  });

  it('returns 0 for an empty database', async () => {
    expect(await rollForwardSubscriptions('2025-06-15')).toBe(0);
  });

  it('carries on past a record it cannot work out', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const good = makeSubscription({ name: 'Good', nextChargeDate: '2025-05-20' });
    // A custom cycle that has lost its interval: cannot happen through the app, but a
    // damaged record must not block every other subscription.
    const broken = {
      ...makeSubscription({ name: 'Broken', nextChargeDate: '2025-05-01' }),
      cycle: 'custom',
    };
    await db.table('subscriptions').bulkAdd([broken, good]);

    expect(await rollForwardSubscriptions('2025-06-15')).toBe(1);

    expect((await getSubscription(good.id))?.nextChargeDate).toBe('2025-06-20');
    expect((await getSubscription(broken.id))?.nextChargeDate).toBe('2025-05-01');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('Broken');
  });
});

describe('loadDemoData', () => {
  it('adds the 15 demo subscriptions, all valid and dated from today', async () => {
    const loaded = await loadDemoData(NOW);

    const stored = await listSubscriptions();
    expect(loaded).toBe(15);
    expect(stored).toHaveLength(DEMO_SUBSCRIPTION_COUNT);
    for (const subscription of stored) {
      expect(subscriptionSchema.parse(subscription)).toEqual(subscription);
      expect(subscription.nextChargeDate > '2025-06-15').toBe(true);
      expect(subscription.createdAt).toBe(NOW.toISOString());
    }
  });

  it('does not duplicate anything when loaded twice', async () => {
    await loadDemoData(NOW);
    await loadDemoData(NOW);

    expect(await db.subscriptions.count()).toBe(15);
  });

  it('keeps the subscriptions the user added', async () => {
    const mine = await addSubscription({ ...netflix, name: 'My own plan' }, NOW);

    await loadDemoData(NOW);

    expect(await db.subscriptions.count()).toBe(16);
    expect(await getSubscription(mine.id)).toEqual(mine);
  });

  it('puts a demo subscription back as new if it was changed or deleted', async () => {
    await loadDemoData(NOW);
    const [first, second] = await db.subscriptions.orderBy('name').toArray();
    if (!first || !second) throw new Error('Expected demo data');
    await setSubscriptionStatus(first.id, 'cancelled', NOW);
    await deleteSubscription(second.id);

    await loadDemoData(NOW);

    expect(await db.subscriptions.count()).toBe(15);
    expect(await getSubscription(first.id)).toEqual(first);
    expect(await getSubscription(second.id)).toEqual(second);
  });

  it('prices the demo in the base currency from the settings', async () => {
    await db.table('settings').put({ baseCurrency: 'EUR' }, SETTINGS_KEY);

    await loadDemoData(NOW);

    const stored = await listSubscriptions();
    expect(stored.every(({ currency }) => currency === 'EUR')).toBe(true);
  });
});

describe('after a reload', () => {
  it('still has every subscription that was added', async () => {
    const a = await addSubscription(netflix, NOW);
    const b = await addSubscription({ ...netflix, name: 'Spotify', category: 'Music' }, NOW);

    await reload();

    expect(await listSubscriptions()).toEqual(expect.arrayContaining([a, b]));
    expect(await db.subscriptions.count()).toBe(2);
  });

  it('still has an edit, with its price history', async () => {
    const stored = await addSubscription(netflix, NOW);
    const edited = await updateSubscription(
      stored.id,
      { ...netflix, name: 'Netflix Premium', amountCents: 2299 },
      LATER,
    );

    await reload();

    expect(await getSubscription(stored.id)).toEqual(edited);
    expect(edited.priceHistory).toEqual([{ date: '2025-09-01', amountCents: 1549 }]);
  });

  it('still has a subscription paused or cancelled', async () => {
    const paused = await addSubscription({ ...netflix, name: 'Gym' }, NOW);
    const cancelled = await addSubscription({ ...netflix, name: 'Hulu' }, NOW);
    await setSubscriptionStatus(paused.id, 'paused', LATER);
    await setSubscriptionStatus(cancelled.id, 'cancelled', LATER);

    await reload();

    expect((await getSubscription(paused.id))?.status).toBe('paused');
    expect((await getSubscription(cancelled.id))?.status).toBe('cancelled');
  });

  it('does not bring back a subscription that was deleted', async () => {
    const keep = await addSubscription({ ...netflix, name: 'Keep' }, NOW);
    const remove = await addSubscription({ ...netflix, name: 'Remove' }, NOW);
    await deleteSubscription(remove.id);

    await reload();

    expect(await listSubscriptions()).toEqual([keep]);
  });

  it('still has the demo data', async () => {
    await loadDemoData(NOW);

    await reload();

    expect(await db.subscriptions.count()).toBe(15);
  });
});
