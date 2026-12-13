import { and, desc, eq, isNull, like, max, sql } from 'drizzle-orm';

import { normalizeName } from '../../../domain/text';
import { now, stamps } from '../../lib/clock';
import { getDatabase } from '../database';
import {
  cartItems,
  priceMemory,
  products,
  runs,
  type PriceObservation,
  type Product,
} from '../schema';

/** Finds or creates a user product for a manually typed name. */
export async function upsertUserProduct(
  displayName: string,
  categoryId: string | null,
): Promise<Product> {
  const db = getDatabase();
  const normalized = normalizeName(displayName);
  const existing = await db
    .select()
    .from(products)
    .where(and(eq(products.normalizedName, normalized), isNull(products.deletedAt)))
    .limit(1);
  const found = existing[0];
  if (found) {
    if (categoryId && found.categoryId !== categoryId) {
      await db
        .update(products)
        .set({ categoryId, updatedAt: now() })
        .where(eq(products.id, found.id));
      return { ...found, categoryId };
    }
    return found;
  }
  const row = {
    ...stamps(),
    barcode: null,
    normalizedName: normalized,
    displayName: displayName.trim(),
    brand: null,
    categoryId,
    source: 'user' as const,
  };
  await db.insert(products).values(row);
  return { ...row, deletedAt: null };
}

export async function getProduct(id: string): Promise<Product | undefined> {
  const rows = await getDatabase()
    .select()
    .from(products)
    .where(and(eq(products.id, id), isNull(products.deletedAt)))
    .limit(1);
  return rows[0];
}

/** Looks a product up by its canonical barcode. */
export async function findByBarcode(barcode: string): Promise<Product | undefined> {
  const rows = await getDatabase()
    .select()
    .from(products)
    .where(and(eq(products.barcode, barcode), isNull(products.deletedAt)))
    .limit(1);
  return rows[0];
}

/** Saves a product that has a barcode: from an online lookup, or named by the user. */
export async function insertBarcodeProduct(input: {
  barcode: string;
  displayName: string;
  brand: string | null;
  categoryId: string | null;
  source: Product['source'];
}): Promise<Product> {
  const row = {
    ...stamps(),
    barcode: input.barcode,
    normalizedName: normalizeName(input.displayName),
    displayName: input.displayName.trim(),
    brand: input.brand,
    categoryId: input.categoryId,
    source: input.source,
  };
  await getDatabase().insert(products).values(row);
  return { ...row, deletedAt: null };
}

/** The user's name and category win over looked-up ones. */
export async function updateProductDetails(
  id: string,
  patch: { displayName?: string; categoryId?: string | null },
): Promise<void> {
  const set: Partial<Product> = { updatedAt: now() };
  if (patch.displayName !== undefined) {
    set.displayName = patch.displayName.trim();
    set.normalizedName = normalizeName(patch.displayName);
  }
  if (patch.categoryId !== undefined) set.categoryId = patch.categoryId;
  await getDatabase().update(products).set(set).where(eq(products.id, id));
}

/** Autocomplete: products whose normalized name contains the query. */
export async function searchProducts(query: string, limit = 8): Promise<Product[]> {
  const q = normalizeName(query);
  if (!q) return [];
  const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`);
  return getDatabase()
    .select()
    .from(products)
    .where(and(isNull(products.deletedAt), like(products.normalizedName, `%${escaped}%`)))
    .orderBy(desc(products.updatedAt))
    .limit(limit);
}

export async function recordPrice(
  observation: Omit<PriceObservation, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
): Promise<void> {
  await getDatabase()
    .insert(priceMemory)
    .values({ ...stamps(), ...observation });
}

/** Most recent price for a product at one store. Never crosses stores. */
export async function latestPrice(
  productId: string,
  storeId: string,
): Promise<PriceObservation | undefined> {
  const rows = await getDatabase()
    .select()
    .from(priceMemory)
    .where(
      and(
        eq(priceMemory.productId, productId),
        eq(priceMemory.storeId, storeId),
        isNull(priceMemory.deletedAt),
      ),
    )
    .orderBy(desc(priceMemory.observedAt))
    .limit(1);
  return rows[0];
}

/**
 * Usuals (F4): products bought most often at one store in completed runs,
 * most frequent first. Prices come from `latestPrice` at the same store.
 */
export async function frequentAtStore(
  storeId: string,
  limit = 8,
): Promise<{ productId: string; displayName: string; categoryId: string | null; times: number }[]> {
  const times = sql<number>`COUNT(DISTINCT ${cartItems.runId})`;
  return getDatabase()
    .select({
      productId: products.id,
      displayName: products.displayName,
      categoryId: products.categoryId,
      times,
    })
    .from(cartItems)
    .innerJoin(runs, eq(runs.id, cartItems.runId))
    .innerJoin(products, eq(products.id, cartItems.productId))
    .where(
      and(
        eq(runs.storeId, storeId),
        eq(runs.status, 'completed'),
        isNull(runs.deletedAt),
        isNull(cartItems.deletedAt),
        isNull(products.deletedAt),
      ),
    )
    .groupBy(products.id)
    .having(sql`${times} >= 2`)
    .orderBy(desc(times), desc(max(cartItems.createdAt)))
    .limit(limit);
}
