import * as run from '@/features/run/services/runService';
import * as storeService from '@/features/settings/services/storeService';
import { listCategories, seedCategories } from '@/shared/db/repositories/categoriesRepo';
import * as productsRepo from '@/shared/db/repositories/productsRepo';
import { setNow } from '@/shared/lib/clock';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { createTestDb } from '@/test/testDb';

import { lookupProduct, type RemoteProduct } from '../services/productLookup';
import { getScanPrefill, resolveScan } from '../services/scanService';

const CODE = '4800017001030';
let clock = 1_765_500_000_000;

const draft = (over: Partial<run.ItemDraft> = {}): run.ItemDraft => ({
  name: 'Bear Brand Swak',
  unitPriceMinor: 1250,
  pricingMode: 'each',
  quantity: 1,
  weightUnit: null,
  weightMilli: null,
  discountMinor: 0,
  discountPercentBps: null,
  isTaxable: true,
  categoryId: null,
  ...over,
});

const remote = (over: Partial<RemoteProduct> = {}): RemoteProduct => ({
  name: 'Bear Brand Powdered milk',
  brand: 'Bear Brand',
  categorySlug: 'dairy',
  family: 'food',
  ...over,
});

beforeEach(async () => {
  createTestDb();
  clock = 1_765_500_000_000;
  setNow(() => (clock += 1000));
  useSettingsStore.getState().replace({ ...DEFAULT_SETTINGS, onboarded: true });
  await seedCategories();
});

afterAll(() => setNow(null));

async function startAt(name: string) {
  const store = await storeService.createStore({ name, taxRateBps: 1200, taxIncluded: true });
  const runId = await run.startRun(store.id, 100_000);
  return { store, runId };
}

describe('resolveScan', () => {
  it('rejects codes that are not retail barcodes', async () => {
    const { runId } = await startAt('SM');
    const lookup = jest.fn();
    await expect(resolveScan(runId, '12345', undefined, { lookup })).resolves.toEqual({
      kind: 'invalid',
    });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('saves an online result with its category and pre-fills its name', async () => {
    const { store, runId } = await startAt('SM');
    const res = await resolveScan(runId, CODE, 'ean13', { lookup: async () => remote() });
    expect(res).toMatchObject({ kind: 'ready', barcode: CODE, found: 'online' });
    if (res.kind !== 'ready' || !res.productId) throw new Error('expected a product');
    const prefill = await getScanPrefill(res.productId, store.id);
    const dairy = (await listCategories()).find((c) => c.slug === 'dairy');
    expect(prefill).toEqual({
      name: 'Bear Brand Powdered milk',
      categoryId: dairy?.id,
      categoryTaxable: true,
      lastPrice: null,
    });
    const saved = await productsRepo.findByBarcode(CODE);
    expect(saved?.source).toBe('openfoodfacts');
  });

  it('asks for a name when offline or unknown (the lookup gives nothing)', async () => {
    const { runId } = await startAt('SM');
    const res = await resolveScan(runId, CODE, 'ean13', { lookup: async () => null });
    expect(res).toEqual({ kind: 'ready', barcode: CODE, productId: null, found: 'none' });
  });

  it('uses the saved product without going online', async () => {
    const { runId } = await startAt('SM');
    await run.addItem(
      runId,
      draft({ barcode: CODE, pricingMode: 'weight', weightUnit: 'kg', weightMilli: 500 }),
    );
    const lookup = jest.fn();
    const res = await resolveScan(runId, CODE, 'ean13', { lookup });
    expect(res).toMatchObject({ kind: 'ready', found: 'saved' });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('skips the online lookup for in-store codes', async () => {
    const { runId } = await startAt('SM');
    const lookup = jest.fn();
    const res = await resolveScan(runId, '2012345678903', 'ean13', { lookup });
    expect(res).toMatchObject({ kind: 'ready', productId: null, found: 'none' });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('offers one more when the same product is already in the run', async () => {
    const { runId } = await startAt('SM');
    await run.addItem(runId, draft({ barcode: CODE }));
    // The UPC form of the same code still matches once normalized.
    const res = await resolveScan(runId, CODE, 'ean13', { lookup: async () => null });
    expect(res.kind).toBe('duplicate');
    if (res.kind !== 'duplicate') return;
    const after = await run.incrementItem(res.item.id);
    expect(after.view.items[0]?.quantity).toBe(2);
    expect(after.view.totals.subtotal).toBe(2500);
  });

  it('does not offer one more after the line was put back', async () => {
    const { runId } = await startAt('SM');
    const added = await run.addItem(runId, draft({ barcode: CODE }));
    const line = added.view.items[0];
    if (!line) throw new Error('missing line');
    await run.removeItem(line.id);
    const res = await resolveScan(runId, CODE, 'ean13', { lookup: async () => null });
    expect(res.kind).toBe('ready');
  });
});

describe('price memory for scanned products', () => {
  it('pre-fills the price at the same store but never at another store', async () => {
    const a = await startAt('Store A');
    await run.addItem(a.runId, draft({ barcode: CODE }));
    const product = await productsRepo.findByBarcode(CODE);
    if (!product) throw new Error('missing product');

    const atA = await getScanPrefill(product.id, a.store.id);
    expect(atA.lastPrice?.unitPriceMinor).toBe(1250);

    await run.abandonRun(a.runId);
    const b = await startAt('Store B');
    const atB = await getScanPrefill(product.id, b.store.id);
    expect(atB.name).toBe('Bear Brand Swak');
    expect(atB.lastPrice).toBeNull();
  });

  it('marks scanned lines and keeps them linked to the barcode when edited', async () => {
    const { runId } = await startAt('SM');
    const added = await run.addItem(runId, draft({ barcode: CODE }));
    const line = added.view.items[0];
    if (!line) throw new Error('missing line');
    expect(line.addedVia).toBe('scan');
    const product = await productsRepo.findByBarcode(CODE);
    expect(line.productId).toBe(product?.id);

    await run.updateItem(line.id, draft({ name: 'Swak milk', unitPriceMinor: 1300 }));
    const renamed = await productsRepo.findByBarcode(CODE);
    expect(renamed?.displayName).toBe('Swak milk');
    expect(renamed?.id).toBe(product?.id);
  });

  it('requires a name for a new scanned product', async () => {
    const { runId } = await startAt('SM');
    await expect(run.addItem(runId, draft({ barcode: CODE, name: null }))).rejects.toMatchObject({
      code: 'itemInvalid',
    });
  });

  it('only adds one more to "each" lines', async () => {
    const { runId } = await startAt('SM');
    const added = await run.addItem(
      runId,
      draft({ pricingMode: 'weight', weightUnit: 'kg', weightMilli: 500 }),
    );
    const line = added.view.items[0];
    if (!line) throw new Error('missing line');
    await expect(run.incrementItem(line.id)).rejects.toMatchObject({ code: 'itemInvalid' });
  });
});

describe('lookupProduct', () => {
  const json = (status: number, body: unknown) =>
    Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    } as Response);

  it('reads Open Food Facts and builds the display name and category', async () => {
    const fetchImpl = jest.fn(() =>
      json(200, {
        status: 1,
        product: {
          product_name: 'Powdered milk',
          brands: 'Bear Brand, Nestlé',
          categories_tags: ['en:dairies', 'en:milks', 'en:powdered-milks'],
        },
      }),
    );
    const res = await lookupProduct(CODE, { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(res).toEqual({
      name: 'Bear Brand Powdered milk',
      brand: 'Bear Brand',
      categorySlug: 'dairy',
      family: 'food',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]).toBeDefined();
  });

  it('falls back to the non-food and beauty databases', async () => {
    const fetchImpl = jest.fn((url: string) =>
      url.includes('openbeautyfacts')
        ? json(200, { status: 1, product: { product_name: 'Shampoo', brands: 'Sunsilk' } })
        : json(404, { status: 0 }),
    );
    const res = await lookupProduct(CODE, { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(res).toMatchObject({ name: 'Sunsilk Shampoo', categorySlug: 'personalCare' });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('returns null when offline, rate limited, nameless or not found', async () => {
    const offline = jest.fn(() => Promise.reject(new TypeError('Network request failed')));
    await expect(
      lookupProduct(CODE, { fetchImpl: offline as unknown as typeof fetch }),
    ).resolves.toBeNull();

    const limited = jest.fn(() => json(429, {}));
    await expect(
      lookupProduct(CODE, { fetchImpl: limited as unknown as typeof fetch }),
    ).resolves.toBeNull();

    const nameless = jest.fn(() => json(200, { status: 1, product: { brands: 'X' } }));
    await expect(
      lookupProduct(CODE, { fetchImpl: nameless as unknown as typeof fetch }),
    ).resolves.toBeNull();
  });

  it('gives up after the time limit', async () => {
    const hang = jest.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const started = Date.now();
    const res = await lookupProduct(CODE, {
      fetchImpl: hang as unknown as typeof fetch,
      timeoutMs: 50,
    });
    expect(res).toBeNull();
    expect(Date.now() - started).toBeLessThan(2000);
    // Timed out on the first database: the others are not tried.
    expect(hang).toHaveBeenCalledTimes(1);
  });
});
