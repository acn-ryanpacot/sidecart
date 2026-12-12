import { sql } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

import type * as schema from './schema';

/**
 * The app runs Drizzle on expo-sqlite (sync driver); tests run it on Node's built-in
 * SQLite through the async proxy driver. Repositories only use the shared query-builder
 * API and always `await`, which works for both.
 */
// `any` for the run-result type: it differs per driver and repositories never read it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AppDatabase = BaseSQLiteDatabase<'sync' | 'async', any, typeof schema>;

let current: AppDatabase | null = null;

export function setDatabase(db: AppDatabase | null): void {
  current = db;
}

export function getDatabase(): AppDatabase {
  if (!current) throw new Error('Database not initialised');
  return current;
}

let txDepth = 0;

/**
 * Runs `fn` inside a SQLite transaction. Nested calls join the outer transaction.
 * Drizzle's own transaction API differs between sync and async drivers, so we issue
 * BEGIN/COMMIT ourselves on the single app connection.
 */
export async function withTransaction<T>(db: AppDatabase, fn: () => Promise<T>): Promise<T> {
  if (txDepth > 0) return fn();
  txDepth++;
  await db.run(sql`BEGIN`);
  try {
    const result = await fn();
    await db.run(sql`COMMIT`);
    return result;
  } catch (error) {
    await db.run(sql`ROLLBACK`);
    throw error;
  } finally {
    txDepth--;
  }
}
