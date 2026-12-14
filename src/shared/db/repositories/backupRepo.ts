import { withTransaction, getDatabase } from '../database';
import * as s from '../schema';

import { normalizeLocalIds } from './syncStateRepo';

/** Tables in foreign-key order (parents first). */
export const BACKUP_TABLES = {
  stores: s.stores,
  categories: s.categories,
  products: s.products,
  runs: s.runs,
  cartItems: s.cartItems,
  priceMemory: s.priceMemory,
  shoppingLists: s.shoppingLists,
  shoppingListItems: s.shoppingListItems,
  savingsGoals: s.savingsGoals,
  achievements: s.achievements,
  levelEvents: s.levelEvents,
  settings: s.settings,
} as const;

export type BackupTableName = keyof typeof BACKUP_TABLES;
export type BackupRow = { id: string } & Record<string, unknown>;
export type BackupData = Record<BackupTableName, BackupRow[]>;

const ORDER = Object.keys(BACKUP_TABLES) as BackupTableName[];

/** Every row of every table, including soft-deleted ones (sync-safe). */
export async function dumpAll(): Promise<BackupData> {
  const db = getDatabase();
  const out = {} as BackupData;
  for (const name of ORDER) {
    out[name] = (await db.select().from(BACKUP_TABLES[name])) as BackupRow[];
  }
  return out;
}

/** Deletes everything (children first). */
export async function deleteAll(): Promise<void> {
  const db = getDatabase();
  await withTransaction(db, async () => {
    for (const name of [...ORDER].reverse()) {
      await db.delete(BACKUP_TABLES[name]);
    }
  });
}

/** Replaces all data with a validated backup, atomically. */
export async function restoreAll(data: BackupData): Promise<void> {
  const db = getDatabase();
  await withTransaction(db, async () => {
    for (const name of [...ORDER].reverse()) {
      await db.delete(BACKUP_TABLES[name]);
    }
    for (const name of ORDER) {
      const rows = data[name];
      // Insert in chunks to stay under SQLite's variable limit.
      for (let i = 0; i < rows.length; i += 50) {
        const chunk = rows.slice(i, i + 50);
        if (chunk.length > 0) {
          // Rows were validated against the schema by the backup service.
          await db.insert(BACKUP_TABLES[name]).values(chunk as never);
        }
      }
    }
    await normalizeLocalIds();
  });
}
