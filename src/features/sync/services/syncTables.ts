import { getTableColumns } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

import * as s from '@/shared/db/schema';

/**
 * Tables that sync, parents first. "household" rows are shared with the household
 * (in 4b-1 a household of one); "user" rows follow the person across their own phones
 * only (DECISIONS: Phase 4b, decision C). Categories don't sync: their ids are fixed.
 */
export type SyncScope = 'household' | 'user';

export interface SyncTable {
  name: string;
  table: SQLiteTable & { id: typeof s.stores.id };
  scope: SyncScope;
}

export const SYNC_TABLES: readonly SyncTable[] = [
  { name: 'stores', table: s.stores, scope: 'household' },
  { name: 'products', table: s.products, scope: 'household' },
  { name: 'shopping_lists', table: s.shoppingLists, scope: 'household' },
  { name: 'runs', table: s.runs, scope: 'household' },
  { name: 'cart_items', table: s.cartItems, scope: 'household' },
  { name: 'price_memory', table: s.priceMemory, scope: 'household' },
  { name: 'shopping_list_items', table: s.shoppingListItems, scope: 'household' },
  { name: 'savings_goals', table: s.savingsGoals, scope: 'user' },
  { name: 'achievements', table: s.achievements, scope: 'user' },
  { name: 'level_events', table: s.levelEvents, scope: 'user' },
  { name: 'settings', table: s.settings, scope: 'user' },
] as const as readonly SyncTable[];

/** Settings keys that follow the person; every other setting stays on the phone. */
export const SYNCED_SETTING_KEYS: readonly string[] = ['monthlyBudgetMinor'];

export const SYNC_TABLE_NAMES = SYNC_TABLES.map((t) => t.name);

export function syncTable(name: string): SyncTable | undefined {
  return SYNC_TABLES.find((t) => t.name === name);
}

/** JS property names of a table's columns; anything else in pulled data is dropped. */
export function columnKeys(table: SQLiteTable): Set<string> {
  return new Set(Object.keys(getTableColumns(table)));
}
