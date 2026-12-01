import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Settings, Subscription } from '../lib/schemas';

/** Name of the IndexedDB database. Everything Renewly knows about the user lives in it. */
export const DB_NAME = 'renewly';

/** The settings are one record, stored in the `settings` table under this key. */
export const SETTINGS_KEY = 'app';

export type RenewlyDB = Dexie & {
  /** Keyed by `id`. Indexed by the fields the list sorts and filters on. */
  subscriptions: EntityTable<Subscription, 'id'>;
  /** A single record at `SETTINGS_KEY`. The key is not part of the stored object. */
  settings: Table<Settings, string>;
};

/**
 * Opens (lazily, on first use) the Renewly database. Tests pass their own `name`.
 *
 * Only the indexed fields are listed here: Dexie stores whole objects, and their shape is
 * defined and checked by the Zod schemas in `src/lib/schemas.ts`.
 *
 * A released version must never be edited. To change the schema, add `version(2)` with
 * the new stores and an `upgrade()` that migrates existing data.
 */
export function createDb(name: string = DB_NAME): RenewlyDB {
  const database = new Dexie(name) as RenewlyDB;
  database.version(1).stores({
    subscriptions: 'id, name, nextChargeDate, category, status',
    settings: '',
  });
  return database;
}

/** The database the app uses. */
export const db = createDb();
