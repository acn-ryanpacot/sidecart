import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

import { setDatabase, type AppDatabase } from './database';
import * as schema from './schema';

/** Opens the on-device database. Imported only by the root layout. */
export function openAppDatabase() {
  const expoDb = openDatabaseSync('sidecart.db');
  expoDb.execSync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  const db = drizzle(expoDb, { schema });
  // The expo driver is the 'sync' flavour of the shared AppDatabase type.
  setDatabase(db as unknown as AppDatabase);
  return db;
}
