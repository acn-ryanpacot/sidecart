import { and, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';

import { getDatabase, withTransaction } from '@/shared/db/database';
import * as syncState from '@/shared/db/repositories/syncStateRepo';
import {
  cartItems,
  priceMemory,
  products,
  savingsGoals,
  shoppingListItems,
} from '@/shared/db/schema';
import { now } from '@/shared/lib/clock';

import {
  START_CURSOR,
  type PullCursor,
  type PushRow,
  type RemoteRow,
  type SyncRemote,
} from './syncRemote';
import { columnKeys, SYNC_TABLES, SYNCED_SETTING_KEYS, syncTable } from './syncTables';

/**
 * Two-way sync between the phone's SQLite database and the server.
 *
 * Push: every local write lands in sync_outbox (SQLite triggers); push sends those rows
 * and clears the entries that didn't change again meanwhile.
 * Pull: rows the server got since the cursor are applied in one transaction. A row with
 * an unsent local edit is skipped: that edit reaches the server later, so it wins
 * (later arrival wins, DECISIONS: D7).
 */

export interface SyncAccount {
  userId: string;
  householdId: string;
}

export interface SyncResult {
  pushed: number;
  pulled: number;
  applied: number;
  skipped: number;
}

const PUSH_BATCH = 200;
const MAX_PUSH_ROUNDS = 50;
export const PULL_PAGE = 500;
/** Re-read the last minute each pull: a slow server commit can land just behind the cursor. */
export const PULL_OVERLAP_US = 60_000_000;
const CURSOR_KEY = 'cursor';

type Row = Record<string, unknown> & { id: string };

export async function pushChanges(remote: SyncRemote, account: SyncAccount): Promise<number> {
  const db = getDatabase();
  let pushed = 0;
  for (let round = 0; round < MAX_PUSH_ROUNDS; round++) {
    const entries = await syncState.listOutbox(PUSH_BATCH);
    if (entries.length === 0) break;
    const rows: PushRow[] = [];
    const byTable = new Map<string, string[]>();
    for (const e of entries)
      byTable.set(e.tableName, [...(byTable.get(e.tableName) ?? []), e.rowId]);
    for (const [name, ids] of byTable) {
      const t = syncTable(name);
      if (!t) continue;
      const found = (await db.select().from(t.table).where(inArray(t.table.id, ids))) as Row[];
      for (const row of found) {
        if (name === 'settings' && !SYNCED_SETTING_KEYS.includes(String(row.key))) continue;
        rows.push({
          table: name,
          id: row.id,
          scope: t.scope,
          scopeId: t.scope === 'user' ? account.userId : account.householdId,
          data: row,
          deleted: row.deletedAt != null,
        });
      }
    }
    if (rows.length > 0) await remote.push(rows);
    await syncState.clearOutbox(entries);
    pushed += rows.length;
    if (entries.length < PUSH_BATCH) break;
  }
  return pushed;
}

export function compareCursor(a: PullCursor, b: PullCursor): number {
  if (a.rev !== b.rev) return a.rev < b.rev ? -1 : 1;
  if (a.table !== b.table) return a.table < b.table ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

function parseCursor(raw: string | null): PullCursor {
  if (!raw) return START_CURSOR;
  try {
    const c = JSON.parse(raw) as PullCursor;
    if (typeof c.rev === 'number' && typeof c.table === 'string' && typeof c.id === 'string') {
      return c;
    }
  } catch {
    // fall through: a broken cursor just means pulling everything again
  }
  return START_CURSOR;
}

export async function pullChanges(
  remote: SyncRemote,
): Promise<Pick<SyncResult, 'pulled' | 'applied' | 'skipped'>> {
  const saved = parseCursor(await syncState.getSyncValue(CURSOR_KEY));
  let after: PullCursor =
    saved.rev > 0
      ? { rev: Math.max(0, saved.rev - PULL_OVERLAP_US), table: '', id: '' }
      : START_CURSOR;
  const rows: RemoteRow[] = [];
  for (;;) {
    const page = await remote.pull(after, PULL_PAGE);
    rows.push(...page);
    const last = page.at(-1);
    if (page.length < PULL_PAGE || !last) break;
    after = { rev: last.rev, table: last.table, id: last.id };
  }
  const last = rows.at(-1);
  if (!last) return { pulled: 0, applied: 0, skipped: 0 };
  const lastCursor = { rev: last.rev, table: last.table, id: last.id };
  const next = compareCursor(lastCursor, saved) > 0 ? lastCursor : saved;
  const { applied, skipped } = await applyRemoteRows(rows, next);
  return { pulled: rows.length, applied, skipped };
}

function pick(data: Record<string, unknown>, keys: Set<string>): Row {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) if (keys.has(k)) out[k] = v;
  return out as Row;
}

/** Points everything that used product `from` at product `to`. Runs with triggers on. */
async function repointProduct(from: string, to: string): Promise<void> {
  const db = getDatabase();
  const t = now();
  await db
    .update(cartItems)
    .set({ productId: to, updatedAt: t })
    .where(eq(cartItems.productId, from));
  await db
    .update(priceMemory)
    .set({ productId: to, updatedAt: t })
    .where(eq(priceMemory.productId, from));
  await db
    .update(shoppingListItems)
    .set({ productId: to, updatedAt: t })
    .where(eq(shoppingListItems.productId, from));
}

/**
 * Applies pulled rows in one transaction, parents first, with foreign-key checks at
 * commit. Exported for tests.
 */
export async function applyRemoteRows(
  rows: RemoteRow[],
  cursor: PullCursor,
): Promise<{ applied: number; skipped: number }> {
  const db = getDatabase();
  let applied = 0;
  let skipped = 0;
  await withTransaction(db, async () => {
    await db.run(sql`PRAGMA defer_foreign_keys = ON`);
    await syncState.setApplying(true);
    // Two phones that scanned the same barcode each made a product; the older one wins.
    const mergedProducts = new Map<string, string>();
    const toEnqueue: [string, string][] = [];
    let goalsTouched = false;

    for (const t of SYNC_TABLES) {
      const list = rows.filter((r) => r.table === t.name);
      if (list.length === 0) continue;
      const pending = await syncState.pendingRowIds(
        t.name,
        list.map((r) => r.id),
      );
      const keys = columnKeys(t.table);
      for (const r of list) {
        if (pending.has(r.id)) {
          skipped++;
          continue;
        }
        const data = pick(r.data, keys);
        data.id = r.id;

        if (t.name === 'products' && typeof data.barcode === 'string') {
          const clash = await db
            .select({ id: products.id, createdAt: products.createdAt })
            .from(products)
            .where(and(eq(products.barcode, data.barcode), ne(products.id, r.id)))
            .limit(1);
          const local = clash[0];
          if (local) {
            const incomingCreated = Number(data.createdAt);
            const incomingWins =
              incomingCreated < local.createdAt ||
              (incomingCreated === local.createdAt && r.id < local.id);
            if (incomingWins) {
              await syncState.setApplying(false);
              await db
                .update(products)
                .set({ barcode: null, deletedAt: now(), updatedAt: now() })
                .where(eq(products.id, local.id));
              await repointProduct(local.id, r.id);
              await syncState.setApplying(true);
            } else {
              data.barcode = null;
              data.deletedAt = data.deletedAt ?? now();
              mergedProducts.set(r.id, local.id);
              toEnqueue.push(['products', r.id]);
            }
          }
        }
        if (typeof data.productId === 'string' && mergedProducts.has(data.productId)) {
          data.productId = mergedProducts.get(data.productId);
          toEnqueue.push([t.name, r.id]);
        }

        // The pull re-reads the last minute; rows that already match aren't changes.
        const current = (await db
          .select()
          .from(t.table)
          .where(eq(t.table.id, r.id))
          .limit(1)) as Row[];
        const existing = current[0];
        if (existing && Object.entries(data).every(([k, v]) => existing[k] === v)) continue;

        const { id: _id, ...rest } = data;
        try {
          await db
            .insert(t.table)
            .values(data as never)
            .onConflictDoUpdate({ target: t.table.id, set: rest as never });
          applied++;
          if (t.name === 'savings_goals') goalsTouched = true;
        } catch {
          // A row this version can't store (missing columns, clashing unique key) is
          // left on the server and skipped here rather than blocking the whole pull.
          skipped++;
        }
      }
    }

    await syncState.setApplying(false);
    for (const [table, id] of toEnqueue) await syncState.enqueue(table, id);
    if (goalsTouched) await keepOneActiveGoal();
    await syncState.setSyncValue(CURSOR_KEY, JSON.stringify(cursor));
  });
  return { applied, skipped };
}

/** Two phones can each start a goal offline; the newest one stays active. */
async function keepOneActiveGoal(): Promise<void> {
  const db = getDatabase();
  const active = await db
    .select({ id: savingsGoals.id })
    .from(savingsGoals)
    .where(and(eq(savingsGoals.isActive, true), isNull(savingsGoals.deletedAt)))
    .orderBy(desc(savingsGoals.createdAt), desc(savingsGoals.id));
  for (const g of active.slice(1)) {
    await db
      .update(savingsGoals)
      .set({ isActive: false, updatedAt: now() })
      .where(eq(savingsGoals.id, g.id));
  }
}

/** Push, pull, then push again so merges and fixes made while pulling go up too. */
export async function syncOnce(remote: SyncRemote, account: SyncAccount): Promise<SyncResult> {
  const first = await pushChanges(remote, account);
  const pulled = await pullChanges(remote);
  const second = await pushChanges(remote, account);
  return { pushed: first + second, ...pulled };
}
