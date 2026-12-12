import { and, count, desc, eq, isNull } from 'drizzle-orm';

import { now, stamps } from '../../lib/clock';
import { getDatabase } from '../database';
import { cartItems, type CartItem } from '../schema';

export type CartItemInput = Omit<CartItem, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/** Live items in a run, newest first. */
export async function listItems(runId: string): Promise<CartItem[]> {
  return getDatabase()
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.runId, runId), isNull(cartItems.deletedAt)))
    .orderBy(desc(cartItems.createdAt), desc(cartItems.id));
}

export async function getItem(id: string): Promise<CartItem | undefined> {
  const rows = await getDatabase().select().from(cartItems).where(eq(cartItems.id, id)).limit(1);
  return rows[0];
}

export async function insertItem(input: CartItemInput): Promise<CartItem> {
  const row = { ...stamps(), ...input };
  await getDatabase().insert(cartItems).values(row);
  return { ...row, deletedAt: null };
}

export async function updateItem(id: string, patch: Partial<CartItemInput>): Promise<void> {
  await getDatabase()
    .update(cartItems)
    .set({ ...patch, updatedAt: now() })
    .where(eq(cartItems.id, id));
}

/** "Put back": soft delete so Undo can restore it. */
export async function softDeleteItem(id: string): Promise<void> {
  const t = now();
  await getDatabase()
    .update(cartItems)
    .set({ deletedAt: t, updatedAt: t })
    .where(eq(cartItems.id, id));
}

export async function restoreItem(id: string): Promise<void> {
  await getDatabase()
    .update(cartItems)
    .set({ deletedAt: null, updatedAt: now() })
    .where(eq(cartItems.id, id));
}

export async function countItems(runId: string): Promise<number> {
  const rows = await getDatabase()
    .select({ n: count() })
    .from(cartItems)
    .where(and(eq(cartItems.runId, runId), isNull(cartItems.deletedAt)));
  return rows[0]?.n ?? 0;
}
