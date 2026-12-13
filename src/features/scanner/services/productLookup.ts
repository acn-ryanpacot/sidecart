import Constants from 'expo-constants';
import { Platform } from 'react-native';

import {
  categorySlugFromTags,
  productDisplayName,
  type ProductFamily,
} from '@/domain/productCategory';
import { logger } from '@/shared/lib/logger';

/**
 * Online product lookup in the Open Food Facts family of databases. Returns a
 * name and category only: these databases have no prices. Every failure
 * (offline, timeout, rate limit, not found) returns null, and the user types the
 * name instead.
 */

export interface RemoteProduct {
  name: string;
  brand: string | null;
  categorySlug: string | null;
  family: ProductFamily;
}

/** Open Food Facts first; the non-food and beauty databases are tried after it. */
const SOURCES: readonly { family: ProductFamily; host: string }[] = [
  { family: 'food', host: 'https://world.openfoodfacts.org' },
  { family: 'products', host: 'https://world.openproductsfacts.org' },
  { family: 'beauty', host: 'https://world.openbeautyfacts.org' },
];

const FIELDS = 'product_name,product_name_en,generic_name,brands,categories_tags';
export const LOOKUP_TIMEOUT_MS = 3000;

export interface LookupOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

interface ApiResponse {
  status?: number;
  product?: {
    product_name?: string;
    product_name_en?: string;
    generic_name?: string;
    brands?: string;
    categories_tags?: string[];
  };
}

/**
 * Open Food Facts asks apps to identify themselves. Browsers do not allow
 * setting User-Agent, so it is only sent from the native app.
 */
function headers(): Record<string, string> {
  if (Platform.OS === 'web') return {};
  const version = Constants.expoConfig?.version ?? '0';
  return { 'User-Agent': `SideCart/${version} (${Platform.OS})` };
}

async function fetchOne(
  source: (typeof SOURCES)[number],
  barcode: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<RemoteProduct | null> {
  const url = `${source.host}/api/v2/product/${barcode}.json?fields=${FIELDS}`;
  const res = await fetchImpl(url, { headers: headers(), signal });
  if (res.status === 404) return null;
  if (!res.ok) {
    // 429 (rate limited) and 5xx: skip quietly, the user types the name.
    logger.warn('Product lookup failed', { host: source.host, status: res.status });
    return null;
  }
  const body = (await res.json()) as ApiResponse;
  const p = body.product;
  if (body.status !== 1 || !p) return null;
  const rawName = (p.product_name_en || p.product_name || p.generic_name || '').trim();
  if (!rawName) return null;
  const brand = p.brands?.split(',')[0]?.trim() || null;
  return {
    name: productDisplayName(rawName, p.brands ?? null),
    brand,
    categorySlug: categorySlugFromTags(p.categories_tags ?? [], source.family),
    family: source.family,
  };
}

/** Looks a barcode up online within one overall time limit (3 seconds by default). */
export async function lookupProduct(
  barcode: string,
  { fetchImpl = fetch, timeoutMs = LOOKUP_TIMEOUT_MS }: LookupOptions = {},
): Promise<RemoteProduct | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const attempt = (source: (typeof SOURCES)[number]) =>
    fetchOne(source, barcode, fetchImpl, controller.signal).catch((e: unknown) => {
      if (!controller.signal.aborted) logger.warn('Product lookup error', e);
      return null;
    });
  try {
    const [first, ...rest] = SOURCES;
    const food = first ? await attempt(first) : null;
    if (food || controller.signal.aborted) return food;
    // Not food: ask the other two databases at the same time.
    const others = await Promise.all(rest.map(attempt));
    return others.find((r) => r !== null) ?? null;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
