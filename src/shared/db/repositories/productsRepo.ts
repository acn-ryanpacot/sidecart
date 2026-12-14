import { and, desc, eq, gte, inArray, isNull, like, max, sql } from 'drizzle-orm';

import { normalizeName } from '../../../domain/text';
import { now, stamps } from '../../lib/clock';
import { getDatabase } from '../database';
import {
  cartItems,
  priceMemory,
  products,
  runs,
  stores,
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
    sizeMilli: null,
    sizeUnit: null,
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
    sizeMilli: null,
    sizeUnit: null,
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

/** F5: sets or clears a product's pack size. */
export async function updateProductSize(
  id: string,
  size: { sizeMilli: number; sizeUnit: NonNullable<Product['sizeUnit']> } | null,
): Promise<void> {
  await getDatabase()
    .update(products)
    .set({ sizeMilli: size?.sizeMilli ?? null, sizeUnit: size?.sizeUnit ?? null, updatedAt: now() })
    .where(eq(products.id, id));
}

export interface ObservationWithStore extends PriceObservation {
  storeName: string;
}

const observationWithStore = { obs: priceMemory, storeName: stores.name };

/** Every remembered price for a product, at every store, oldest first. */
export async function priceObservations(productId: string): Promise<ObservationWithStore[]> {
  const rows = await getDatabase()
    .select(observationWithStore)
    .from(priceMemory)
    .innerJoin(stores, eq(stores.id, priceMemory.storeId))
    .where(and(eq(priceMemory.productId, productId), isNull(priceMemory.deletedAt)))
    .orderBy(priceMemory.observedAt);
  return rows.map((r) => ({ ...r.obs, storeName: r.storeName }));
}

/** Remembered prices for several products since a time, for the cheaper-elsewhere hint. */
export async function recentObservations(
  productIds: readonly string[],
  sinceMs: number,
): Promise<ObservationWithStore[]> {
  if (productIds.length === 0) return [];
  const rows = await getDatabase()
    .select(observationWithStore)
    .from(priceMemory)
    .innerJoin(stores, eq(stores.id, priceMemory.storeId))
    .where(
      and(
        inArray(priceMemory.productId, [...productIds]),
        gte(priceMemory.observedAt, sinceMs),
        isNull(priceMemory.deletedAt),
        isNull(stores.deletedAt),
      ),
    );
  return rows.map((r) => ({ ...r.obs, storeName: r.storeName }));
}

/** Products with at least one remembered price, most recently priced first. */
export async function productsWithPrices(
  query: string,
  limit = 30,
): Promise<{ product: Product; lastSeen: number; count: number }[]> {
  const q = normalizeName(query);
  const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`);
  const lastSeen = sql<number>`MAX(${priceMemory.observedAt})`;
  const count = sql<number>`COUNT(${priceMemory.id})`;
  const rows = await getDatabase()
    .select({ product: products, lastSeen, count })
    .from(products)
    .innerJoin(priceMemory, eq(priceMemory.productId, products.id))
    .where(
      and(
        isNull(products.deletedAt),
        isNull(priceMemory.deletedAt),
        q ? like(products.normalizedName, `%${escaped}%`) : undefined,
      ),
    )
    .groupBy(products.id)
    .orderBy(desc(lastSeen))
    .limit(limit);
  return rows.map((r) => ({
    product: r.product,
    lastSeen: Number(r.lastSeen),
    count: Number(r.count),
  }));
}
