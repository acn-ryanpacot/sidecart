import { eq } from 'drizzle-orm';

import { now, stamps } from '../../lib/clock';
import { getDatabase } from '../database';
import { settings } from '../schema';

/** Raw key → JSON string map. Typed access lives in the settings service. */
export async function getAllSettings(): Promise<Record<string, string>> {
  const rows = await getDatabase().select().from(settings);
  return Object.fromEntries(rows.filter((r) => r.deletedAt === null).map((r) => [r.key, r.value]));
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = getDatabase();
  const existing = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  if (existing[0]) {
    await db
      .update(settings)
      .set({ value, updatedAt: now(), deletedAt: null })
      .where(eq(settings.key, key));
  } else {
    await db.insert(settings).values({ ...stamps(), id: `setting-${key}`, key, value });
  }
}
