import { beforeEach, describe, expect, it } from 'vitest';
import { defaultSettings } from '../lib/schemas';
import { resetDatabase } from '../test/database';
import { db, SETTINGS_KEY } from './db';
import { getSettings } from './settingsRepository';

beforeEach(resetDatabase);

describe('getSettings', () => {
  it('gives a new user the defaults', async () => {
    expect(await getSettings()).toEqual({
      baseCurrency: 'USD',
      exchangeRates: {},
      reminderDaysBefore: 3,
      theme: 'system',
      onboarded: false,
      notifiedKeys: [],
    });
  });

  it('does not save anything just by being read', async () => {
    await getSettings();
    expect(await db.settings.count()).toBe(0);
  });

  it('returns what was saved', async () => {
    const saved = {
      baseCurrency: 'EUR',
      exchangeRates: { USD: 0.92 },
      reminderDaysBefore: 7,
      theme: 'dark' as const,
      onboarded: true,
      notifiedKeys: ['a:2025-07-04'],
    };
    await db.settings.put(saved, SETTINGS_KEY);

    expect(await getSettings()).toEqual(saved);
  });

  it('fills in settings that an older version of the app never saved', async () => {
    // Written without going through the types, as an older version would have left it.
    await db.table('settings').put({ baseCurrency: 'GBP', theme: 'light' }, SETTINGS_KEY);

    expect(await getSettings()).toEqual({
      ...defaultSettings(),
      baseCurrency: 'GBP',
      theme: 'light',
    });
  });

  it('falls back to the defaults when the saved record cannot be read', async () => {
    await db.table('settings').put({ baseCurrency: 'not a currency', theme: 42 }, SETTINGS_KEY);

    expect(await getSettings()).toEqual(defaultSettings());
  });

  it('returns a fresh object each time', async () => {
    const first = await getSettings();
    first.notifiedKeys.push('changed');

    expect((await getSettings()).notifiedKeys).toEqual([]);
  });
});
