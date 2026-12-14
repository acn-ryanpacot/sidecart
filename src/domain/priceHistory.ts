import type { PricingMode, WeightUnit } from './lineItems';
import type { Minor } from './money';
import { convertWeightPrice } from './unitPrice';

/** One remembered price, with the store it was seen at. */
export interface PriceObservationLike {
  storeId: string;
  storeName: string;
  unitPriceMinor: Minor;
  pricingMode: PricingMode;
  weightUnit: WeightUnit | null;
  observedAt: number;
}

/** The basis prices are compared on: per piece, or per one weight unit. */
export interface PriceBasis {
  pricingMode: PricingMode;
  weightUnit: WeightUnit | null;
}

const DAY_MS = 86_400_000;
/** The cheaper-elsewhere hint only looks this far back. */
export const CHEAPER_WINDOW_DAYS = 60;

/**
 * Expresses an observation's price on `basis`, or null when the two can't be
 * compared (per piece vs by weight).
 */
export function priceOnBasis(obs: PriceBasis & { unitPriceMinor: Minor }, basis: PriceBasis) {
  if (obs.pricingMode !== basis.pricingMode) return null;
  if (obs.pricingMode === 'each') return obs.unitPriceMinor;
  if (!obs.weightUnit || !basis.weightUnit) return null;
  return convertWeightPrice(obs.unitPriceMinor, obs.weightUnit, basis.weightUnit);
}

export interface PricePoint {
  storeId: string;
  observedAt: number;
  priceMinor: Minor;
}

export interface StoreSummary {
  storeId: string;
  storeName: string;
  lowMinor: Minor;
  highMinor: Minor;
  latestMinor: Minor;
  latestAt: number;
  count: number;
}

export interface PriceHistory {
  /** Basis every price below is expressed on: the most recent observation's. */
  basis: PriceBasis | null;
  /** Oldest first. */
  points: PricePoint[];
  /** Cheapest latest price first. */
  stores: StoreSummary[];
  /** Observations left out because they were priced differently (per piece vs weight). */
  skipped: number;
  /** Cheapest store's latest price compared with the dearest store's latest, when 2+ stores. */
  bestDeal: { storeId: string; storeName: string; savesMinor: Minor } | null;
}

/** Builds the price-history view for one product. */
export function buildPriceHistory(observations: readonly PriceObservationLike[]): PriceHistory {
  const sorted = [...observations].sort((a, b) => a.observedAt - b.observedAt);
  const last = sorted[sorted.length - 1];
  if (!last) return { basis: null, points: [], stores: [], skipped: 0, bestDeal: null };
  const basis: PriceBasis = { pricingMode: last.pricingMode, weightUnit: last.weightUnit };
  const points: PricePoint[] = [];
  const byStore = new Map<string, StoreSummary>();
  let skipped = 0;
  for (const obs of sorted) {
    const price = priceOnBasis(obs, basis);
    if (price === null) {
      skipped += 1;
      continue;
    }
    points.push({ storeId: obs.storeId, observedAt: obs.observedAt, priceMinor: price });
    const s = byStore.get(obs.storeId);
    if (!s) {
      byStore.set(obs.storeId, {
        storeId: obs.storeId,
        storeName: obs.storeName,
        lowMinor: price,
        highMinor: price,
        latestMinor: price,
        latestAt: obs.observedAt,
        count: 1,
      });
    } else {
      s.lowMinor = Math.min(s.lowMinor, price);
      s.highMinor = Math.max(s.highMinor, price);
      s.latestMinor = price;
      s.latestAt = obs.observedAt;
      s.count += 1;
    }
  }
  const stores = [...byStore.values()].sort(
    (a, b) => a.latestMinor - b.latestMinor || b.latestAt - a.latestAt,
  );
  const cheapest = stores[0];
  const dearest = stores[stores.length - 1];
  const bestDeal =
    cheapest && dearest && stores.length > 1 && dearest.latestMinor > cheapest.latestMinor
      ? {
          storeId: cheapest.storeId,
          storeName: cheapest.storeName,
          savesMinor: dearest.latestMinor - cheapest.latestMinor,
        }
      : null;
  return { basis, points, stores, skipped, bestDeal };
}

export interface CheaperHint {
  storeId: string;
  storeName: string;
  /** The cheaper price, on the current line's basis. */
  priceMinor: Minor;
  observedAt: number;
}

/**
 * The cheapest price paid at another store within the last 60 days, when it's
 * below what the current store charges. Only compares like with like.
 */
export function cheaperElsewhere(
  current: PriceBasis & { storeId: string; unitPriceMinor: Minor },
  observations: readonly PriceObservationLike[],
  nowMs: number,
  windowDays = CHEAPER_WINDOW_DAYS,
): CheaperHint | null {
  const since = nowMs - windowDays * DAY_MS;
  let best: CheaperHint | null = null;
  for (const obs of observations) {
    if (obs.storeId === current.storeId || obs.observedAt < since || obs.observedAt > nowMs) {
      continue;
    }
    const price = priceOnBasis(obs, current);
    if (price === null || price >= current.unitPriceMinor) continue;
    if (
      !best ||
      price < best.priceMinor ||
      (price === best.priceMinor && obs.observedAt > best.observedAt)
    ) {
      best = {
        storeId: obs.storeId,
        storeName: obs.storeName,
        priceMinor: price,
        observedAt: obs.observedAt,
      };
    }
  }
  return best;
}
