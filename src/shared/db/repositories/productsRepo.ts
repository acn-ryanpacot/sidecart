import { and, desc, eq, isNull, like } from 'drizzle-orm';

import { normalizeName } from '../../../domain/text';
import { now, stamps } from '../../lib/clock';
import { getDatabase } from '../database';
import { priceMemory, products, type PriceObservation, type Product } from '../schema';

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
