import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { openDatabaseAsync, openDatabaseSync } from 'expo-sqlite';
import { Platform } from 'react-native';

import { setDatabase, type AppDatabase } from './database';
import { migrations } from './migrations';
import * as schema from './schema';

const DB_NAME = 'sidecart.db';

/**
 * Opens the on-device database and applies pending migrations. Imported only by
 * the root layout. On web the SQLite worker must finish loading before any sync
 * call, which awaiting openDatabaseAsync once guarantees.
 */
export async function initAppDatabase(): Promise<void> {
  if (Platform.OS === 'web') await openDatabaseAsync(DB_NAME);
  const expoDb = openDatabaseSync(DB_NAME);
  expoDb.execSync('PRAGMA foreign_keys = ON;');
  if (Platform.OS !== 'web') expoDb.execSync('PRAGMA journal_mode = WAL;');
  const db = drizzle(expoDb, { schema });
  await migrate(db, migrations);
  // The expo driver is the 'sync' flavour of the shared AppDatabase type.
  setDatabase(db as unknown as AppDatabase);
}
