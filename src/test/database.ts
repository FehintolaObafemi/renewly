import { db } from '../db/db';

/**
 * Empties the app's database. Call it in `beforeEach` in any test that reads or writes
 * subscriptions or settings, so that no test sees what another one saved.
 */
export async function resetDatabase(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });
}
