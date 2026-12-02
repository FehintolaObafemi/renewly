import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { defaultSettings } from '../lib/schemas';
import { resetDatabase } from '../test/database';
import { testUuid } from '../test/factories';
import { createDb, db, DB_NAME, SETTINGS_KEY } from './db';
import { claimReminders, getSettings, updateSettings } from './settingsRepository';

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

describe('updateSettings', () => {
  it('saves the change and returns the settings as stored', async () => {
    const saved = await updateSettings((current) => ({ ...current, reminderDaysBefore: 7 }));

    expect(saved).toEqual({ ...defaultSettings(), reminderDaysBefore: 7 });
    expect(await getSettings()).toEqual(saved);
  });

  it('starts from what is saved, so one change does not undo another', async () => {
    await updateSettings((current) => ({ ...current, baseCurrency: 'EUR' }));
    await updateSettings((current) => ({ ...current, theme: 'dark' }));

    expect(await getSettings()).toMatchObject({ baseCurrency: 'EUR', theme: 'dark' });
  });

  it('keeps every change when several are made at the same moment', async () => {
    await Promise.all(
      ['a', 'b', 'c', 'd'].map((key) =>
        updateSettings((current) => ({
          ...current,
          notifiedKeys: [...current.notifiedKeys, key],
        })),
      ),
    );

    expect((await getSettings()).notifiedKeys.sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('refuses settings that are not valid, and saves nothing', async () => {
    await updateSettings((current) => ({ ...current, reminderDaysBefore: 5 }));

    await expect(
      updateSettings((current) => ({ ...current, reminderDaysBefore: -1 })),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(
      updateSettings((current) => ({ ...current, baseCurrency: 'dollars' })),
    ).rejects.toBeInstanceOf(ZodError);

    expect((await getSettings()).reminderDaysBefore).toBe(5);
  });

  it('is still there after the database is closed and opened again', async () => {
    await updateSettings((current) => ({ ...current, reminderDaysBefore: 10, onboarded: true }));
    db.close();

    const reopened = createDb(DB_NAME);
    try {
      expect(await reopened.settings.get(SETTINGS_KEY)).toMatchObject({
        reminderDaysBefore: 10,
        onboarded: true,
      });
    } finally {
      reopened.close();
      await db.open();
    }
  });
});

describe('claimReminders', () => {
  const TODAY = '2025-06-15';
  const netflix = `${testUuid(1)}:2025-06-18`;
  const spotify = `${testUuid(2)}:2025-06-16`;

  it('hands out a reminder the first time it is asked for, and records it', async () => {
    expect(await claimReminders([netflix, spotify], TODAY)).toEqual([netflix, spotify]);
    expect((await getSettings()).notifiedKeys).toEqual([netflix, spotify]);
  });

  it('never hands the same reminder out twice', async () => {
    await claimReminders([netflix], TODAY);

    expect(await claimReminders([netflix], TODAY)).toEqual([]);
    expect(await claimReminders([netflix, spotify], TODAY)).toEqual([spotify]);
    expect(await claimReminders([spotify, netflix], TODAY)).toEqual([]);
  });

  it('hands a reminder to only one of two tabs that ask at the same moment', async () => {
    const answers = await Promise.all([
      claimReminders([netflix, spotify], TODAY),
      claimReminders([netflix, spotify], TODAY),
      claimReminders([netflix], TODAY),
    ]);

    expect(answers.flat().sort()).toEqual([netflix, spotify].sort());
  });

  it('still knows what it handed out after the database is closed and opened again', async () => {
    await claimReminders([netflix], TODAY);
    db.close();
    await db.open();

    expect(await claimReminders([netflix], TODAY)).toEqual([]);
  });

  it('clears out reminders for charges that have passed', async () => {
    await claimReminders([`${testUuid(3)}:2025-06-10`, netflix], '2025-06-09');

    await claimReminders([spotify], TODAY);

    expect((await getSettings()).notifiedKeys).toEqual([netflix, spotify]);
  });

  it('leaves the other settings as they are', async () => {
    await updateSettings((current) => ({ ...current, baseCurrency: 'EUR', reminderDaysBefore: 7 }));

    await claimReminders([netflix], TODAY);

    expect(await getSettings()).toEqual({
      ...defaultSettings(),
      baseCurrency: 'EUR',
      reminderDaysBefore: 7,
      notifiedKeys: [netflix],
    });
  });

  it('writes nothing when there is nothing new to hand out', async () => {
    expect(await claimReminders([], TODAY)).toEqual([]);
    expect(await db.settings.count()).toBe(0);

    await claimReminders([netflix], TODAY);
    const saved = await db.settings.get(SETTINGS_KEY);
    const written = vi.spyOn(db.settings, 'put');
    await claimReminders([netflix], TODAY);

    // A write would wake every screen that shows the settings, for nothing.
    expect(written).not.toHaveBeenCalled();
    expect(await db.settings.get(SETTINGS_KEY)).toEqual(saved);
  });

  it('counts from today when no day is given', async () => {
    const farAhead = `${testUuid(4)}:2999-01-01`;
    const longAgo = `${testUuid(5)}:2001-01-01`;
    await db.settings.put({ ...defaultSettings(), notifiedKeys: [longAgo] }, SETTINGS_KEY);

    expect(await claimReminders([farAhead])).toEqual([farAhead]);
    expect((await getSettings()).notifiedKeys).toEqual([farAhead]);
  });
});
