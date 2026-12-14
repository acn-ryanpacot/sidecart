import type { WeightUnit } from '@/domain/lineItems';
import {
  buildPriceHistory,
  cheaperElsewhere,
  CHEAPER_WINDOW_DAYS,
  type CheaperHint,
  type PriceHistory,
} from '@/domain/priceHistory';
import {
  formatPackSize,
  lineUnitPrice,
  parsePackSize,
  prefersImperial,
  type PackSize,
  type UnitPrice,
} from '@/domain/unitPrice';
import { isFeatureUnlocked, requireFeature } from '@/features/levels/services/engagementService';
import * as productsRepo from '@/shared/db/repositories/productsRepo';
import type { CartItem, Product } from '@/shared/db/schema';
import { now } from '@/shared/lib/clock';
import { AppError } from '@/shared/lib/errors';
import { notifyDataChanged } from '@/shared/state/dataStore';
import { currentSettings } from '@/shared/state/settingsStore';

/** A product's pack size, when it has one. */
export function packSizeOf(product: Pick<Product, 'sizeMilli' | 'sizeUnit'> | undefined) {
  return product?.sizeMilli && product.sizeUnit
    ? ({ milli: product.sizeMilli, unit: product.sizeUnit } satisfies PackSize)
    : null;
}

/** A product's pack size as editable text ("500 g"), or '' when it has none. */
export async function getPackSizeText(productId: string): Promise<string> {
  const size = packSizeOf(await productsRepo.getProduct(productId));
  return size ? formatPackSize(size) : '';
}

export interface ProductPriceView {
  product: Product;
  size: PackSize | null;
  history: PriceHistory;
  /** Unit price of the most recent price, when there's a pack size or it's sold by weight. */
  unitPrice: UnitPrice | null;
}

/** Level 3: every price paid for a product, by store. */
export async function getProductPrices(productId: string): Promise<ProductPriceView> {
  await requireFeature('priceHistory');
  const product = await productsRepo.getProduct(productId);
  if (!product) throw new AppError('unknown');
  const currency = currentSettings().currency;
  const history = buildPriceHistory(
    (await productsRepo.priceObservations(productId)).filter((o) => o.currency === currency),
  );
  const size = packSizeOf(product);
  const latest = history.points[history.points.length - 1];
  const unitPrice =
    latest && history.basis
      ? lineUnitPrice(
          {
            pricingMode: history.basis.pricingMode,
            unitPriceMinor: latest.priceMinor,
            weightUnit: history.basis.weightUnit,
          },
          size,
          prefersImperial(currentSettings().weightUnit),
        )
      : null;
  return { product, size, history, unitPrice };
}

export interface PricedProduct {
  id: string;
  name: string;
  categoryId: string | null;
  lastSeen: number;
  count: number;
}

/** Products with remembered prices, for the price-history search. */
export async function searchPricedProducts(query: string): Promise<PricedProduct[]> {
  await requireFeature('priceHistory');
  const rows = await productsRepo.productsWithPrices(query);
  return rows.map((r) => ({
    id: r.product.id,
    name: r.product.displayName,
    categoryId: r.product.categoryId,
    lastSeen: r.lastSeen,
    count: r.count,
  }));
}

/**
 * F5: sets a product's pack size from what the user typed ("500 g"), or clears
 * it when the text is empty. Returns the parsed size.
 */
export async function setPackSize(productId: string, text: string): Promise<PackSize | null> {
  await requireFeature('priceHistory');
  const trimmed = text.trim();
  if (!trimmed) {
    await productsRepo.updateProductSize(productId, null);
    notifyDataChanged();
    return null;
  }
  const size = parsePackSize(trimmed);
  if (!size) throw new AppError('sizeInvalid');
  await productsRepo.updateProductSize(productId, { sizeMilli: size.milli, sizeUnit: size.unit });
  notifyDataChanged();
  return size;
}

export interface LineInsights {
  /** Line id → cheaper price paid elsewhere in the last 60 days. */
  hints: Record<string, CheaperHint>;
  /** Line id → unit price. */
  unitPrices: Record<string, UnitPrice>;
}

const EMPTY: LineInsights = { hints: {}, unitPrices: {} };

/** Level 3 extras for a run's lines: unit prices and cheaper-elsewhere hints. */
export async function lineInsights(
  storeId: string,
  currency: string,
  items: readonly Pick<
    CartItem,
    'id' | 'productId' | 'pricingMode' | 'unitPriceMinor' | 'weightUnit'
  >[],
): Promise<LineInsights> {
  if (items.length === 0 || !(await isFeatureUnlocked('priceHistory'))) return EMPTY;
  const at = now();
  const ids = [...new Set(items.map((i) => i.productId).filter((id): id is string => !!id))];
  const [observations, products] = await Promise.all([
    productsRepo.recentObservations(ids, at - CHEAPER_WINDOW_DAYS * 86_400_000),
    Promise.all(ids.map((id) => productsRepo.getProduct(id))),
  ]);
  const sizes = new Map(products.filter((p) => p).map((p) => [p!.id, packSizeOf(p)]));
  const imperial = prefersImperial(currentSettings().weightUnit);
  const out: LineInsights = { hints: {}, unitPrices: {} };
  for (const item of items) {
    const unit = lineUnitPrice(
      item,
      item.productId ? (sizes.get(item.productId) ?? null) : null,
      imperial,
    );
    if (unit) out.unitPrices[item.id] = unit;
    if (!item.productId) continue;
    const hint = cheaperElsewhere(
      {
        storeId,
        unitPriceMinor: item.unitPriceMinor,
        pricingMode: item.pricingMode,
        weightUnit: item.weightUnit as WeightUnit | null,
      },
      observations.filter((o) => o.productId === item.productId && o.currency === currency),
      at,
    );
    if (hint) out.hints[item.id] = hint;
  }
  return out;
}
