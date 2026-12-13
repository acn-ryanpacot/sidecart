import { isStoreInternal, normalizeBarcode } from '@/domain/barcode';
import {
  getRunView,
  type ProductSuggestion,
  type RunLine,
} from '@/features/run/services/runService';
import { listCategories } from '@/shared/db/repositories/categoriesRepo';
import * as productsRepo from '@/shared/db/repositories/productsRepo';
import type { Product } from '@/shared/db/schema';

import { lookupProduct, type RemoteProduct } from './productLookup';

export type LastPrice = NonNullable<ProductSuggestion['lastPrice']>;

export type ScanResolution =
  | { kind: 'invalid' }
  /** This product is already a line in the run: offer to add one more. */
  | { kind: 'duplicate'; barcode: string; item: RunLine }
  | {
      kind: 'ready';
      barcode: string;
      /** null when the product is new and the user must name it. */
      productId: string | null;
      found: 'saved' | 'online' | 'none';
    };

export interface ScanDeps {
  lookup?: (barcode: string) => Promise<RemoteProduct | null>;
}

async function saveLookedUp(barcode: string, remote: RemoteProduct): Promise<Product> {
  const categories = await listCategories();
  const categoryId = categories.find((c) => c.slug === remote.categorySlug)?.id ?? null;
  return productsRepo.insertBarcodeProduct({
    barcode,
    displayName: remote.name,
    brand: remote.brand,
    categoryId,
    source: 'openfoodfacts',
  });
}

/**
 * What to do with a scanned or typed code. Order: this device's products, then
 * the online databases (skipped for in-store codes), then ask the user.
 */
export async function resolveScan(
  runId: string,
  raw: string,
  type?: string,
  { lookup = lookupProduct }: ScanDeps = {},
): Promise<ScanResolution> {
  const barcode = normalizeBarcode(raw, type);
  if (!barcode) return { kind: 'invalid' };

  const saved = await productsRepo.findByBarcode(barcode);
  if (saved) {
    const view = await getRunView(runId);
    const line = view.items.find(
      (i) => i.productId === saved.id && i.pricingMode === 'each' && i.deletedAt === null,
    );
    if (line) return { kind: 'duplicate', barcode, item: line };
    return { kind: 'ready', barcode, productId: saved.id, found: 'saved' };
  }

  const remote = isStoreInternal(barcode) ? null : await lookup(barcode);
  if (remote) {
    const product = await saveLookedUp(barcode, remote);
    return { kind: 'ready', barcode, productId: product.id, found: 'online' };
  }
  return { kind: 'ready', barcode, productId: null, found: 'none' };
}

export interface ScanPrefill {
  name: string;
  categoryId: string | null;
  /** The category's default taxable flag, when the product has a category. */
  categoryTaxable: boolean | null;
  lastPrice: LastPrice | null;
}

/** Name, category and the last price paid at this store (never another store's). */
export async function getScanPrefill(productId: string, storeId: string): Promise<ScanPrefill> {
  const product = await productsRepo.getProduct(productId);
  if (!product) return { name: '', categoryId: null, categoryTaxable: null, lastPrice: null };
  const price = await productsRepo.latestPrice(productId, storeId);
  const category = product.categoryId
    ? (await listCategories()).find((c) => c.id === product.categoryId)
    : undefined;
  return {
    name: product.displayName,
    categoryId: product.categoryId,
    categoryTaxable: category ? category.defaultTaxable : null,
    lastPrice: price
      ? {
          unitPriceMinor: price.unitPriceMinor,
          pricingMode: price.pricingMode,
          weightUnit: price.weightUnit,
          observedAt: price.observedAt,
        }
      : null,
  };
}
