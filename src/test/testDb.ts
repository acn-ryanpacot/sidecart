import { drizzle } from 'drizzle-orm/sqlite-proxy';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';

import { setDatabase, type AppDatabase } from '@/shared/db/database';
import { migrations as bundle, type MigrationBundle } from '@/shared/db/migrations';
import * as schema from '@/shared/db/schema';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

type SqlValue = null | number | bigint | string | Uint8Array;

/** Applies migrations the same way drizzle's expo migrator splits them. */
export function applyMigrations(
  raw: DatabaseSyncType,
  migrationBundle: MigrationBundle,
  upToIdx = Number.POSITIVE_INFINITY,
): void {
  raw.exec(
    'CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY, tag TEXT NOT NULL, created_at INTEGER)',
  );
  const applied = new Set(
    (raw.prepare('SELECT tag FROM __drizzle_migrations').all() as { tag: string }[]).map(
      (r) => r.tag,
    ),
  );
  for (const entry of migrationBundle.journal.entries) {
    if (entry.idx > upToIdx || applied.has(entry.tag)) continue;
    const key = `m${String(entry.idx).padStart(4, '0')}`;
    const sqlText = migrationBundle.migrations[key];
    if (!sqlText) throw new Error(`Missing migration ${key}`);
    raw.exec('BEGIN');
    for (const stmt of sqlText.split('--> statement-breakpoint')) {
      if (stmt.trim()) raw.exec(stmt);
    }
    raw.prepare('INSERT INTO __drizzle_migrations (tag, created_at) VALUES (?, ?)').run(
      entry.tag,
      entry.when,
    );
    raw.exec('COMMIT');
  }
}

export interface TestDb {
  db: AppDatabase;
  raw: DatabaseSyncType;
}

/** Fresh in-memory database with all migrations applied, installed as the app database. */
export function createTestDb(options: { migrate?: boolean } = {}): TestDb {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  if (options.migrate !== false) applyMigrations(raw, bundle);

  const db = drizzle(
    async (query, params, method) => {
      const stmt = raw.prepare(query);
      const args = params as SqlValue[];
      if (method === 'run') {
        stmt.run(...args);
        return { rows: [] };
      }
      stmt.setReturnArrays(true);
      if (method === 'get') {
        const row = stmt.get(...args) as unknown as SqlValue[] | undefined;
        // sqlite-proxy expects `undefined` rows when nothing matched.
        return { rows: row as unknown as SqlValue[][] };
      }
      return { rows: stmt.all(...args) as unknown as SqlValue[][] };
    },
    { schema },
  ) as unknown as AppDatabase;

  setDatabase(db);
  return { db, raw };
}
