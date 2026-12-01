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
