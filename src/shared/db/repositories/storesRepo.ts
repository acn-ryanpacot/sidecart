import { and, asc, desc, eq, isNull } from 'drizzle-orm';

import { now, stamps } from '../../lib/clock';
import { getDatabase } from '../database';
import { runs, stores, type Store } from '../schema';

export interface StoreInput {
  name: string;
  taxRateBps: number;
  taxIncluded: boolean;
}

export async function listStores(): Promise<Store[]> {
  return getDatabase()
    .select()
    .from(stores)
    .where(isNull(stores.deletedAt))
    .orderBy(desc(stores.isDefault), asc(stores.name));
}

export async function getStore(id: string): Promise<Store | undefined> {
  const rows = await getDatabase().select().from(stores).where(eq(stores.id, id)).limit(1);
  return rows[0];
}

export async function createStore(input: StoreInput, isDefault = false): Promise<Store> {
  const row = { ...stamps(), ...input, name: input.name.trim(), isDefault };
  await getDatabase().insert(stores).values(row);
  return { ...row, deletedAt: null };
}

export async function updateStore(id: string, input: StoreInput): Promise<void> {
  await getDatabase()
    .update(stores)
    .set({ ...input, name: input.name.trim(), updatedAt: now() })
    .where(eq(stores.id, id));
}

export async function setDefaultStore(id: string): Promise<void> {
  const db = getDatabase();
  const t = now();
  await db.update(stores).set({ isDefault: false, updatedAt: t }).where(eq(stores.isDefault, true));
  await db.update(stores).set({ isDefault: true, updatedAt: t }).where(eq(stores.id, id));
}

export async function softDeleteStore(id: string): Promise<void> {
  const t = now();
  await getDatabase()
    .update(stores)
    .set({ deletedAt: t, updatedAt: t, isDefault: false })
    .where(eq(stores.id, id));
}

/** Store of the most recently started run, if it still exists. */
export async function mostRecentlyUsedStoreId(): Promise<string | null> {
  const rows = await getDatabase()
    .select({ storeId: runs.storeId })
    .from(runs)
    .innerJoin(stores, eq(stores.id, runs.storeId))
    .where(and(isNull(runs.deletedAt), isNull(stores.deletedAt)))
    .orderBy(desc(runs.startedAt))
    .limit(1);
  return rows[0]?.storeId ?? null;
}
