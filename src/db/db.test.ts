import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultSettings, settingsSchema, subscriptionSchema } from '../lib/schemas';
import { makeSubscription } from '../test/factories';
import { createDb, db, DB_NAME, SETTINGS_KEY, type RenewlyDB } from './db';

let testDb: RenewlyDB;
let dbCount = 0;

beforeEach(() => {
  dbCount += 1;
  testDb = createDb(`renewly-test-${dbCount}`);
});

afterEach(async () => {
  await testDb.delete();
});

describe('the app database', () => {
  it('is called "renewly"', () => {
    expect(DB_NAME).toBe('renewly');
    expect(db.name).toBe('renewly');
  });

  it('is not opened just by being imported', () => {
    expect(db.isOpen()).toBe(false);
  });
});

describe('schema version 1', () => {
  it('has a subscriptions table and a settings table', async () => {
    await testDb.open();
    expect(testDb.verno).toBe(1);
    expect(testDb.tables.map((table) => table.name).sort()).toEqual(['settings', 'subscriptions']);
  });

  it('keys subscriptions by id and indexes what the list sorts and filters on', () => {
    const { primKey, indexes } = testDb.subscriptions.schema;
    expect(primKey.keyPath).toBe('id');
    expect(primKey.auto).toBe(false);
    expect(indexes.map((index) => index.keyPath).sort()).toEqual([
      'category',
      'name',
      'nextChargeDate',
      'status',
    ]);
  });

  it('keeps the settings key outside the stored record', () => {
    const { primKey, indexes } = testDb.settings.schema;
    expect(primKey.keyPath).toBeNull();
    expect(primKey.auto).toBe(false);
    expect(indexes).toEqual([]);
  });
});

describe('subscriptions', () => {
  it('stores a subscription and reads back exactly what the schema produced', async () => {
    const netflix = makeSubscription({
      name: 'Netflix',
      amountCents: 1549,
      category: 'Streaming',
      cancelUrl: 'https://www.netflix.com/cancelplan',
      trialEndsOn: '2025-07-15',
      usage: 4,
      priceHistory: [{ date: '2023-10-18', amountCents: 1399 }],
    });

    const key = await testDb.subscriptions.add(netflix);
    const stored = await testDb.subscriptions.get(netflix.id);

    expect(key).toBe(netflix.id);
    expect(stored).toEqual(netflix);
    expect(subscriptionSchema.parse(stored)).toEqual(netflix);
  });

  it('stores a custom cycle with its interval', async () => {
    const custom = makeSubscription({ cycle: 'custom', intervalDays: 45 });
    await testDb.subscriptions.add(custom);
    expect(await testDb.subscriptions.get(custom.id)).toEqual(custom);
  });

  it('returns undefined for an id it does not have', async () => {
    expect(await testDb.subscriptions.get(makeSubscription().id)).toBeUndefined();
  });

  it('refuses to add the same id twice, and replaces it on put', async () => {
    const original = makeSubscription({ amountCents: 1000 });
    await testDb.subscriptions.add(original);

    await expect(testDb.subscriptions.add(original)).rejects.toThrow(Dexie.ConstraintError);

    await testDb.subscriptions.put({ ...original, amountCents: 1200 });
    expect(await testDb.subscriptions.count()).toBe(1);
    expect((await testDb.subscriptions.get(original.id))?.amountCents).toBe(1200);
  });

  it('deletes by id', async () => {
    const [keep, remove] = [makeSubscription(), makeSubscription()];
    await testDb.subscriptions.bulkAdd([keep, remove]);

    await testDb.subscriptions.delete(remove.id);

    expect(await testDb.subscriptions.toArray()).toEqual([keep]);
  });

  describe('indexes', () => {
    const gym = makeSubscription({
      name: 'Gym',
      category: 'Fitness',
      status: 'paused',
      nextChargeDate: '2025-08-01',
    });
    const netflix = makeSubscription({
      name: 'Netflix',
      category: 'Streaming',
      status: 'active',
      nextChargeDate: '2025-07-04',
    });
    const disney = makeSubscription({
      name: 'Disney+',
      category: 'Streaming',
      status: 'cancelled',
      nextChargeDate: '2025-07-20',
    });
    const icloud = makeSubscription({
      name: 'iCloud+',
      category: 'Cloud',
      status: 'active',
      nextChargeDate: '2025-06-28',
    });

    beforeEach(async () => {
      await testDb.subscriptions.bulkAdd([gym, netflix, disney, icloud]);
    });

    const names = (subscriptions: { name: string }[]) => subscriptions.map(({ name }) => name);

    it('sorts by next charge date', async () => {
      const sorted = await testDb.subscriptions.orderBy('nextChargeDate').toArray();
      expect(names(sorted)).toEqual(['iCloud+', 'Netflix', 'Disney+', 'Gym']);
    });

    it('sorts by name', async () => {
      const sorted = await testDb.subscriptions.orderBy('name').toArray();
      expect(names(sorted)).toEqual(['Disney+', 'Gym', 'Netflix', 'iCloud+']);
    });

    it('filters by status', async () => {
      const active = await testDb.subscriptions.where('status').equals('active').sortBy('name');
      expect(names(active)).toEqual(['Netflix', 'iCloud+']);
    });

    it('filters by category', async () => {
      const streaming = await testDb.subscriptions
        .where('category')
        .equals('Streaming')
        .sortBy('name');
      expect(names(streaming)).toEqual(['Disney+', 'Netflix']);
    });

    it('finds charges in a date range', async () => {
      const july = await testDb.subscriptions
        .where('nextChargeDate')
        .between('2025-07-01', '2025-07-31', true, true)
        .toArray();
      expect(names(july)).toEqual(['Netflix', 'Disney+']);
    });
  });
});

describe('settings', () => {
  it('has no settings record until one is saved', async () => {
    expect(await testDb.settings.get(SETTINGS_KEY)).toBeUndefined();
    expect(await testDb.settings.count()).toBe(0);
  });

  it('stores the settings as one record without adding a key to them', async () => {
    const settings = settingsSchema.parse({
      baseCurrency: 'EUR',
      exchangeRates: { USD: 0.92, GBP: 1.17 },
      reminderDaysBefore: 5,
      theme: 'dark',
      onboarded: true,
      notifiedKeys: ['a:2025-07-04'],
    });

    await testDb.settings.put(settings, SETTINGS_KEY);

    expect(await testDb.settings.get(SETTINGS_KEY)).toEqual(settings);
    expect(await testDb.settings.toCollection().primaryKeys()).toEqual([SETTINGS_KEY]);
  });

  it('replaces the record when saved again', async () => {
    await testDb.settings.put(defaultSettings(), SETTINGS_KEY);
    await testDb.settings.put({ ...defaultSettings(), theme: 'light' }, SETTINGS_KEY);

    expect(await testDb.settings.count()).toBe(1);
    expect((await testDb.settings.get(SETTINGS_KEY))?.theme).toBe('light');
  });
});

describe('persistence', () => {
  it('keeps data after the database is closed and opened again', async () => {
    const netflix = makeSubscription({ name: 'Netflix' });
    await testDb.subscriptions.add(netflix);
    await testDb.settings.put({ ...defaultSettings(), onboarded: true }, SETTINGS_KEY);
    testDb.close();

    const reopened = createDb(testDb.name);
    try {
      expect(await reopened.subscriptions.toArray()).toEqual([netflix]);
      expect((await reopened.settings.get(SETTINGS_KEY))?.onboarded).toBe(true);
    } finally {
      reopened.close();
    }
  });

  it('keeps each database separate', async () => {
    const other = createDb(`${testDb.name}-other`);
    try {
      await testDb.subscriptions.add(makeSubscription());
      expect(await other.subscriptions.count()).toBe(0);
    } finally {
      await other.delete();
    }
  });
});
