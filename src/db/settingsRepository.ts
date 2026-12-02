import { todayIso, type IsoDate } from '../lib/dates';
import { claimReminderKeys } from '../lib/reminders';
import { defaultSettings, settingsSchema, type Settings } from '../lib/schemas';
import { db, SETTINGS_KEY } from './db';

/**
 * The saved settings, completed with defaults for anything that has never been set.
 * A new user, who has saved nothing yet, simply gets the defaults. So does a record that
 * can no longer be read, rather than the whole app refusing to start.
 */
export async function getSettings(): Promise<Settings> {
  const stored: unknown = await db.settings.get(SETTINGS_KEY);
  const parsed = settingsSchema.safeParse(stored ?? {});
  return parsed.success ? parsed.data : defaultSettings();
}

/**
 * Changes the saved settings and returns them as stored. `change` gets the settings as
 * they are now and returns them as they should be. Reading, changing and writing happen as
 * one step, so two changes made at the same moment (in two tabs, say) cannot undo each
 * other. Whatever `change` returns goes through `settingsSchema` first: invalid settings
 * throw a ZodError and nothing is saved.
 */
export function updateSettings(change: (current: Settings) => Settings): Promise<Settings> {
  return db.transaction('rw', db.settings, async () => {
    const next = settingsSchema.parse(change(await getSettings()));
    await db.settings.put(next, SETTINGS_KEY);
    return next;
  });
}

/**
 * Marks reminders as sent and returns the ones that had not been sent before: those are
 * the ones to show now. Asking again for the same reminder, from this tab or another one
 * open at the same time, returns nothing, which is how no charge is ever notified twice.
 *
 * `keys` come from `reminderKey`. The record is kept in the settings' `notifiedKeys`, and
 * reminders for charges before `today` are cleared out of it as it is saved.
 */
export async function claimReminders(
  keys: readonly string[],
  today: IsoDate = todayIso(),
): Promise<string[]> {
  if (keys.length === 0) return [];
  return db.transaction('rw', db.settings, async () => {
    const settings = await getSettings();
    const { claimed, notifiedKeys } = claimReminderKeys(settings.notifiedKeys, keys, today);
    if (claimed.length > 0) await db.settings.put({ ...settings, notifiedKeys }, SETTINGS_KEY);
    return claimed;
  });
}
