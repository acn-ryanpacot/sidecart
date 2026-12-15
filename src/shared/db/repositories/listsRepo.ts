import { and, asc, count, desc, eq, inArray, isNull, max, sql } from 'drizzle-orm';

import { now, stamps } from '../../lib/clock';
import { getDatabase } from '../database';
import { shoppingListItems, shoppingLists, stores } from '../schema';

export type ShoppingList = typeof shoppingLists.$inferSelect;
export type ListItem = typeof shoppingListItems.$inferSelect;

export interface ListSummary {
  id: string;
  name: string;
  storeId: string | null;
  storeName: string | null;
  itemCount: number;
  updatedAt: number;
}

export async function listLists(): Promise<ListSummary[]> {
  return getDatabase()
    .select({
      id: shoppingLists.id,
      name: shoppingLists.name,
      storeId: shoppingLists.storeId,
      storeName: stores.name,
      itemCount: sql<number>`(SELECT COUNT(*) FROM ${shoppingListItems} WHERE ${shoppingListItems.listId} = ${shoppingLists.id} AND ${shoppingListItems.deletedAt} IS NULL)`,
      updatedAt: shoppingLists.updatedAt,
    })
    .from(shoppingLists)
    .leftJoin(stores, eq(stores.id, shoppingLists.storeId))
    .where(isNull(shoppingLists.deletedAt))
    .orderBy(desc(shoppingLists.updatedAt));
}

export async function getList(id: string): Promise<ShoppingList | undefined> {
  const rows = await getDatabase()
    .select()
    .from(shoppingLists)
    .where(and(eq(shoppingLists.id, id), isNull(shoppingLists.deletedAt)))
    .limit(1);
  return rows[0];
}

export async function createList(name: string, storeId: string | null): Promise<ShoppingList> {
  const row = { ...stamps(), name: name.trim(), storeId };
  await getDatabase().insert(shoppingLists).values(row);
  return { ...row, deletedAt: null };
}

export async function updateList(id: string, name: string, storeId: string | null): Promise<void> {
  await getDatabase()
    .update(shoppingLists)
    .set({ name: name.trim(), storeId, updatedAt: now() })
    .where(eq(shoppingLists.id, id));
}

export async function touchList(id: string): Promise<void> {
  await getDatabase()
    .update(shoppingLists)
    .set({ updatedAt: now() })
    .where(eq(shoppingLists.id, id));
}

/** Soft-deletes the list and its items. Runs that used it keep their `listId`. */
export async function deleteList(id: string): Promise<void> {
  const t = now();
  const db = getDatabase();
  await db
    .update(shoppingListItems)
    .set({ deletedAt: t, updatedAt: t })
    .where(eq(shoppingListItems.listId, id));
  await db
    .update(shoppingLists)
    .set({ deletedAt: t, updatedAt: t })
    .where(eq(shoppingLists.id, id));
}

export async function listItems(listId: string): Promise<ListItem[]> {
  return getDatabase()
    .select()
    .from(shoppingListItems)
    .where(and(eq(shoppingListItems.listId, listId), isNull(shoppingListItems.deletedAt)))
    .orderBy(asc(shoppingListItems.sortOrder), asc(shoppingListItems.createdAt));
}

export async function getListItem(id: string): Promise<ListItem | undefined> {
  const rows = await getDatabase()
    .select()
    .from(shoppingListItems)
    .where(and(eq(shoppingListItems.id, id), isNull(shoppingListItems.deletedAt)))
    .limit(1);
  return rows[0];
}

export async function addListItem(input: {
  listId: string;
  name: string;
  productId: string | null;
  quantity: number;
}): Promise<ListItem> {
  const db = getDatabase();
  const last = await db
    .select({ n: max(shoppingListItems.sortOrder) })
    .from(shoppingListItems)
    .where(eq(shoppingListItems.listId, input.listId));
  const row = {
    ...stamps(),
    ...input,
    name: input.name.trim(),
    isChecked: false,
    sortOrder: (last[0]?.n ?? -1) + 1,
  };
  await db.insert(shoppingListItems).values(row);
  return { ...row, deletedAt: null };
}

export async function updateListItem(
  id: string,
  patch: Partial<Pick<ListItem, 'name' | 'quantity' | 'isChecked' | 'productId'>>,
): Promise<void> {
  await getDatabase()
    .update(shoppingListItems)
    .set({ ...patch, updatedAt: now() })
    .where(eq(shoppingListItems.id, id));
}

export async function deleteListItem(id: string): Promise<void> {
  const t = now();
  await getDatabase()
    .update(shoppingListItems)
    .set({ deletedAt: t, updatedAt: t })
    .where(eq(shoppingListItems.id, id));
}

/**
 * Gives the items `ids` the positions 0, 1, 2… in that order. Only rows whose position
 * changes are written, so a move touches as few rows as possible for sync.
 */
export async function setListItemOrder(ids: readonly string[]): Promise<void> {
  const db = getDatabase();
  const current = await db
    .select({ id: shoppingListItems.id, sortOrder: shoppingListItems.sortOrder })
    .from(shoppingListItems)
    .where(inArray(shoppingListItems.id, [...ids]));
  const was = new Map(current.map((r) => [r.id, r.sortOrder]));
  const t = now();
  for (const [i, id] of ids.entries()) {
    if (was.get(id) === i) continue;
    await db
      .update(shoppingListItems)
      .set({ sortOrder: i, updatedAt: t })
      .where(eq(shoppingListItems.id, id));
  }
}

/** Unticks every item, so the list is fresh for the next run. */
export async function resetChecks(listId: string): Promise<void> {
  await getDatabase()
    .update(shoppingListItems)
    .set({ isChecked: false, updatedAt: now() })
    .where(eq(shoppingListItems.listId, listId));
}

export async function countLists(): Promise<number> {
  const rows = await getDatabase()
    .select({ n: count() })
    .from(shoppingLists)
    .where(isNull(shoppingLists.deletedAt));
  return rows[0]?.n ?? 0;
}
