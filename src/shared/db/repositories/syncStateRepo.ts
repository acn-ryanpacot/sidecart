import { and, eq, inArray, sql } from 'drizzle-orm';

import { getDatabase } from '../database';
import { syncOutbox, syncState } from '../schema';

/** Local-only sync bookkeeping. See DECISIONS.md, Phase 4b. */

// Keyed by database so tests that switch between two phones' databases stay correct.
const deviceIds = new WeakMap<object, string>();

export async function getSyncValue(key: string): Promise<string | null> {
  const rows = await getDatabase()
    .select({ value: syncState.value })
    .from(syncState)
    .where(eq(syncState.key, key))
    .limit(1);
  return rows[0]?.value ?? null;
}

export async function setSyncValue(key: string, value: string | null): Promise<void> {
  const db = getDatabase();
  if (value === null) {
    await db.delete(syncState).where(eq(syncState.key, key));
    return;
  }
  await db
    .insert(syncState)
    .values({ key, value })
    .onConflictDoUpdate({ target: syncState.key, set: { value } });
}

/** Random id made once per install by migration 0004; never synced. */
export async function getDeviceId(): Promise<string> {
  const db = getDatabase();
  const cached = deviceIds.get(db);
  if (cached) return cached;
  let id = await getSyncValue('deviceId');
  if (!id) {
    await db.run(
      sql`INSERT OR IGNORE INTO sync_state (key, value) VALUES ('deviceId', lower(hex(randomblob(16))))`,
    );
    id = (await getSyncValue('deviceId')) as string;
  }
  deviceIds.set(db, id);
  return id;
}

/**
 * While set, the outbox triggers ignore writes: used when applying rows pulled from the
 * server so they aren't sent straight back.
 */
export async function setApplying(on: boolean): Promise<void> {
  await setSyncValue('applying', on ? '1' : '0');
}

export interface OutboxEntry {
  tableName: string;
  rowId: string;
  seq: number;
}

export async function listOutbox(limit = 500): Promise<OutboxEntry[]> {
  return getDatabase().select().from(syncOutbox).orderBy(syncOutbox.seq).limit(limit);
}

export async function outboxSize(): Promise<number> {
  const rows = await getDatabase()
    .select({ n: sql<number>`count(*)` })
    .from(syncOutbox);
  return Number(rows[0]?.n ?? 0);
}

/** Removes sent entries, unless the row changed again while the push was in flight. */
export async function clearOutbox(sent: OutboxEntry[]): Promise<void> {
  const db = getDatabase();
  for (const e of sent) {
    await db
      .delete(syncOutbox)
      .where(
        and(
          eq(syncOutbox.tableName, e.tableName),
          eq(syncOutbox.rowId, e.rowId),
          sql`${syncOutbox.seq} <= ${e.seq}`,
        ),
      );
  }
}

export async function enqueue(tableName: string, rowId: string): Promise<void> {
  await getDatabase().run(
    sql`INSERT INTO sync_outbox (table_name, row_id, seq)
        VALUES (${tableName}, ${rowId}, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox))
        ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq`,
  );
}

export async function pendingRowIds(tableName: string, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await getDatabase()
    .select({ rowId: syncOutbox.rowId })
    .from(syncOutbox)
    .where(and(eq(syncOutbox.tableName, tableName), inArray(syncOutbox.rowId, ids)));
  return new Set(rows.map((r) => r.rowId));
}

/** Queues every row of the synced tables, for the first upload after sign-in. */
export async function enqueueAll(tables: readonly string[]): Promise<void> {
  const db = getDatabase();
  for (const t of tables) {
    // SQLite needs a WHERE before ON CONFLICT in INSERT … SELECT.
    const where = sql.raw(
      t === 'settings' ? ` WHERE key IN ('monthlyBudgetMinor')` : ' WHERE true',
    );
    await db.run(
      sql`INSERT INTO sync_outbox (table_name, row_id, seq)
          SELECT ${t}, id, (SELECT coalesce(max(seq), 0) FROM sync_outbox) + row_number() OVER ()
          FROM ${sql.identifier(t)}${where}
          ON CONFLICT (table_name, row_id) DO NOTHING`,
    );
  }
}

/**
 * Forgets the account, cursor and queue. The device id stays, and so does `personId`: the
 * last account signed in here, whose runs still count as this person's after signing out.
 */
export async function clearSyncBookkeeping(): Promise<void> {
  const db = getDatabase();
  await db.delete(syncOutbox);
  await db.run(sql`DELETE FROM sync_state WHERE key NOT IN ('deviceId', 'applying', 'personId')`);
  await setApplying(false);
}

/**
 * Gives rows that every phone creates on its own the same id everywhere (categories,
 * badges, level records, settings), and claims active runs for this phone. Run after a
 * restore, which may bring back ids from before migration 0004 or from another phone.
 */
export async function normalizeLocalIds(): Promise<void> {
  const db = getDatabase();
  const deviceId = await getDeviceId();
  await db.run(sql`PRAGMA defer_foreign_keys = ON`);
  for (const t of ['products', 'cart_items']) {
    await db.run(
      sql`UPDATE ${sql.identifier(t)} SET category_id = 'cat-' || (SELECT slug FROM categories WHERE categories.id = ${sql.identifier(t)}.category_id)
          WHERE category_id IN (SELECT id FROM categories WHERE slug IS NOT NULL AND id <> 'cat-' || slug)`,
    );
  }
  await db.run(
    sql`UPDATE categories SET id = 'cat-' || slug WHERE slug IS NOT NULL AND id <> 'cat-' || slug`,
  );
  await db.run(
    sql`UPDATE achievements SET id = 'badge-' || badge_id WHERE id <> 'badge-' || badge_id`,
  );
  await db.run(sql`UPDATE level_events SET id = 'level-' || level WHERE id <> 'level-' || level`);
  await db.run(sql`UPDATE settings SET id = 'setting-' || key WHERE id <> 'setting-' || key`);
  await db.run(
    sql`UPDATE runs SET device_id = ${deviceId} WHERE status = 'active' AND (device_id IS NULL OR device_id <> ${deviceId})`,
  );
}
