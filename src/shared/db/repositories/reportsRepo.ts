import { and, eq, gte, isNull, lte } from 'drizzle-orm';

import { getDatabase } from '../database';
import { cartItems, runs, type CartItem } from '../schema';

import { myRunsOnly } from './personFilter';

/** Optional inclusive 'YYYY-MM-DD' bounds on a run's local date. */
export interface LocalDateBounds {
  from?: string;
  to?: string;
}

/** This person's completed runs (decision B) within the bounds. */
async function completedIn(bounds: LocalDateBounds) {
  return and(
    eq(runs.status, 'completed'),
    await myRunsOnly(),
    isNull(runs.deletedAt),
    bounds.from ? gte(runs.localDate, bounds.from) : undefined,
    bounds.to ? lte(runs.localDate, bounds.to) : undefined,
  );
}

export type SpendingItemRow = Pick<
  CartItem,
  | 'categoryId'
  | 'pricingMode'
  | 'unitPriceMinor'
  | 'quantity'
  | 'weightMilli'
  | 'discountMinor'
  | 'discountPercentBps'
  | 'isTaxable'
> & { localDate: string; currency: string };

/** Items of completed runs, with the run's local date, for spending by category. */
export async function completedItems(bounds: LocalDateBounds = {}): Promise<SpendingItemRow[]> {
  return getDatabase()
    .select({
      categoryId: cartItems.categoryId,
      pricingMode: cartItems.pricingMode,
      unitPriceMinor: cartItems.unitPriceMinor,
      quantity: cartItems.quantity,
      weightMilli: cartItems.weightMilli,
      discountMinor: cartItems.discountMinor,
      discountPercentBps: cartItems.discountPercentBps,
      isTaxable: cartItems.isTaxable,
      localDate: runs.localDate,
      currency: runs.currency,
    })
    .from(cartItems)
    .innerJoin(runs, eq(runs.id, cartItems.runId))
    .where(and(await completedIn(bounds), isNull(cartItems.deletedAt)));
}

export interface CompletedRunTotals {
  id: string;
  storeId: string;
  localDate: string;
  currency: string;
  couponMinor: number;
  subtotalMinor: number;
  estimatedTotalMinor: number;
  actualTotalMinor: number | null;
  completedAt: number | null;
}

/** Totals of completed runs between two local dates. */
export async function completedRuns(bounds: LocalDateBounds = {}): Promise<CompletedRunTotals[]> {
  return getDatabase()
    .select({
      id: runs.id,
      storeId: runs.storeId,
      localDate: runs.localDate,
      currency: runs.currency,
      couponMinor: runs.couponMinor,
      subtotalMinor: runs.subtotalMinor,
      estimatedTotalMinor: runs.estimatedTotalMinor,
      actualTotalMinor: runs.actualTotalMinor,
      completedAt: runs.completedAt,
    })
    .from(runs)
    .where(await completedIn(bounds));
}
