import { getSettings } from '../db/settingsRepository';
import type { Settings } from '../lib/schemas';
import { useLiveQuery, type QueryState } from './useLiveQuery';

/** The saved settings (defaults for a new user), kept up to date when they change. */
export function useSettings(): QueryState<Settings> {
  return useLiveQuery(getSettings);
}
