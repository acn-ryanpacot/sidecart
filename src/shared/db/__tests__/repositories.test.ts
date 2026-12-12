import { setNow } from '@/shared/lib/clock';
import { applyMigrations, createTestDb } from '@/test/testDb';

import { migrations } from '../migrations';
import * as backup from '../repositories/backupRepo';
import * as cart from '../repositories/cartItemsRepo';
import * as cats from '../repositories/categoriesRepo';
import * as products from '../repositories/productsRepo';
import * as runsRepo from '../repositories/runsRepo';
import * as settings from '../repositories/settingsRepo';
import * as storesRepo from '../repositories/storesRepo';

let clock = 1_700_000_000_000;

beforeEach(() => {
  createTestDb();
  clock = 1_700_000_000_000;
  setNow(() => (clock += 1000));
});

afterAll(() => setNow(null));

const newRun = (storeId: string, over: Partial<runsRepo.NewRunInput> = {}) =>
  runsRepo.createRun({
    storeId,
    budgetMinor: 300000,
    currency: 'PHP',
    timeZone: 'Asia/Manila',
    localDate: '2026-12-12',
    taxRateBps: 1200,
    taxIncluded: true,
    startedAt: clock,
    ...over,
  });

const item = (runId: string, over: Partial<cart.CartItemInput> = {}): cart.CartItemInput => ({
  runId,
  productId: null,
  name: 'Eggs',
  unitPriceMinor: 2500,
  pricingMode: 'each',
  quantity: 1,
  weightUnit: null,
  weightMilli: null,
  discountMinor: 0,
  discountPercentBps: null,
  isTaxable: true,
  categoryId: null,
  addedVia: 'manual',
  listItemId: null,
  ...over,
});

describe('migrations', () => {
  it('migrates an empty database to the latest version and is idempotent', () => {
    const fresh = createTestDb({ migrate: false });
    applyMigrations(fresh.raw, migrations);
    applyMigrations(fresh.raw, migrations);
    const tables = (
      fresh.raw.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as {
        name: string;
      }[]
    ).map((r) => r.name);
    expect(tables).toEqual(
      expect.arrayContaining(['runs', 'cart_items', 'price_memory', 'settings']),
    );
  });

  it('upgrades from every previous schema version', () => {
    for (const entry of migrations.journal.entries) {
      const db = createTestDb({ migrate: false });
      applyMigrations(db.raw, migrations, entry.idx);
      applyMigrations(db.raw, migrations);
      const n = (
        db.raw.prepare('SELECT COUNT(*) AS n FROM __drizzle_migrations').get() as {
          n: number;
        }
      ).n;
      expect(n).toBe(migrations.journal.entries.length);
    }
  });
});

describe('categories', () => {
  it('seeds once', async () => {
    await cats.seedCategories();
    await cats.seedCategories();
    const list = await cats.listCategories();
    expect(list).toHaveLength(cats.SEED_CATEGORIES.length);
    expect(list[0]?.slug).toBe('produce');
    expect(list[0]?.defaultTaxable).toBe(false);
  });
});

describe('stores', () => {
  it('creates, updates, sets default and soft-deletes', async () => {
    const a = await storesRepo.createStore(
      { name: ' SM ', taxRateBps: 1200, taxIncluded: true },
      true,
    );
    const b = await storesRepo.createStore({
      name: 'Puregold',
      taxRateBps: 1200,
      taxIncluded: true,
    });
    expect(a.name).toBe('SM');
    expect((await storesRepo.listStores()).map((s) => s.name)).toEqual(['SM', 'Puregold']);
    await storesRepo.setDefaultStore(b.id);
    expect((await storesRepo.listStores())[0]?.id).toBe(b.id);
    await storesRepo.updateStore(a.id, {
      name: 'SM Hypermarket',
      taxRateBps: 0,
      taxIncluded: false,
    });
    expect((await storesRepo.getStore(a.id))?.taxIncluded).toBe(false);
    await storesRepo.softDeleteStore(b.id);
    expect(await storesRepo.listStores()).toHaveLength(1);
  });

  it('finds the most recently used store', async () => {
    expect(await storesRepo.mostRecentlyUsedStoreId()).toBeNull();
    const a = await storesRepo.createStore({ name: 'A', taxRateBps: 0, taxIncluded: true });
    const b = await storesRepo.createStore({ name: 'B', taxRateBps: 0, taxIncluded: true });
    const r = await newRun(a.id);
    await runsRepo.updateRun(r.id, { status: 'completed', completedAt: clock });
    await newRun(b.id, { startedAt: clock + 10 });
    expect(await storesRepo.mostRecentlyUsedStoreId()).toBe(b.id);
  });
});

describe('runs', () => {
  it('allows only one active run (enforced by the database)', async () => {
    const s = await storesRepo.createStore({ name: 'A', taxRateBps: 0, taxIncluded: true });
    await newRun(s.id);
    await expect(newRun(s.id)).rejects.toThrow();
  });

  it('computes lifetime and peak savings in one query', async () => {
    const s = await storesRepo.createStore({ name: 'A', taxRateBps: 0, taxIncluded: true });
    expect(await runsRepo.getSavingsStats()).toEqual({
      lifetimeMinor: 0,
      peakMinor: 0,
      completedCount: 0,
    });
    for (const credited of [3000, 2000, -4000]) {
      const r = await newRun(s.id);
      await runsRepo.updateRun(r.id, {
        status: 'completed',
        completedAt: clock,
        creditedSavingsMinor: credited,
        actualTotalMinor: 1000,
      });
    }
    const abandoned = await newRun(s.id);
    await runsRepo.updateRun(abandoned.id, { status: 'abandoned', creditedSavingsMinor: 99999 });
    expect(await runsRepo.getSavingsStats()).toEqual({
      lifetimeMinor: 1000,
      peakMinor: 5000,
      completedCount: 3,
    });
  });

  it('lists recent, history with filters, months and store history', async () => {
    const a = await storesRepo.createStore({ name: 'A', taxRateBps: 0, taxIncluded: true });
    const b = await storesRepo.createStore({ name: 'B', taxRateBps: 0, taxIncluded: true });
    const r1 = await newRun(a.id, { localDate: '2026-11-03' });
    await runsRepo.updateRun(r1.id, {
      status: 'completed',
      completedAt: clock,
      actualTotalMinor: 100,
    });
    const r2 = await newRun(b.id, { localDate: '2026-12-01' });
    await runsRepo.updateRun(r2.id, { status: 'abandoned', completedAt: clock });
    const r3 = await newRun(a.id, { localDate: '2026-12-10', startedAt: clock + 50 });
    await runsRepo.updateRun(r3.id, { status: 'completed', completedAt: clock + 60 });

    expect((await runsRepo.listRecentCompleted(5)).map((r) => r.id)).toEqual([r3.id, r1.id]);
    expect((await runsRepo.listRecentCompleted(5))[0]?.storeName).toBe('A');
    expect((await runsRepo.listHistory({ offset: 0, limit: 10 })).map((r) => r.id)).toEqual([
      r3.id,
      r2.id,
      r1.id,
    ]);
    expect(
      (await runsRepo.listHistory({ storeId: a.id, offset: 0, limit: 10 })).map((r) => r.id),
    ).toEqual([r3.id, r1.id]);
    expect(
      (await runsRepo.listHistory({ month: '2026-12', offset: 0, limit: 10 })).map((r) => r.id),
    ).toEqual([r3.id, r2.id]);
    expect((await runsRepo.listHistory({ offset: 1, limit: 1 })).map((r) => r.id)).toEqual([r2.id]);
    expect(await runsRepo.listHistoryMonths()).toEqual(['2026-12', '2026-11']);
    expect(await runsRepo.listCompletedAtStore(a.id, 5)).toEqual([
      { budgetMinor: 300000, actualTotalMinor: 0 },
      { budgetMinor: 300000, actualTotalMinor: 100 },
    ]);
    expect((await runsRepo.getRun(r1.id))?.storeName).toBe('A');
    expect(await runsRepo.getActiveRun()).toBeUndefined();
  });
});

describe('cart items', () => {
  it('adds, lists newest first, edits, removes and restores', async () => {
    const s = await storesRepo.createStore({ name: 'A', taxRateBps: 0, taxIncluded: true });
    const r = await newRun(s.id);
    const first = await cart.insertItem(item(r.id, { name: 'Rice' }));
    const second = await cart.insertItem(item(r.id, { name: 'Eggs' }));
    expect((await cart.listItems(r.id)).map((i) => i.name)).toEqual(['Eggs', 'Rice']);
    await cart.updateItem(first.id, { quantity: 3 });
    expect((await cart.getItem(first.id))?.quantity).toBe(3);
    await cart.softDeleteItem(second.id);
    expect(await cart.countItems(r.id)).toBe(1);
    await cart.restoreItem(second.id);
    expect(await cart.countItems(r.id)).toBe(2);
  });
});

describe('products and price memory', () => {
  it('dedupes by normalized name and searches', async () => {
    await cats.seedCategories();
    const [produce] = await cats.listCategories();
    const p1 = await products.upsertUserProduct('Lucky Me! Pancit Canton', null);
    const p2 = await products.upsertUserProduct('lucky me pancit canton', produce!.id);
    expect(p2.id).toBe(p1.id);
    expect(p2.categoryId).toBe(produce!.id);
    expect((await products.searchProducts('pancit')).map((p) => p.id)).toEqual([p1.id]);
    expect(await products.searchProducts('   ')).toEqual([]);
    expect(await products.searchProducts('100%')).toEqual([]);
  });

  it('remembers prices per store and never crosses stores', async () => {
    const a = await storesRepo.createStore({ name: 'A', taxRateBps: 0, taxIncluded: true });
    const b = await storesRepo.createStore({ name: 'B', taxRateBps: 0, taxIncluded: true });
    const p = await products.upsertUserProduct('Milk', null);
    const obs = {
      productId: p.id,
      storeId: a.id,
      pricingMode: 'each' as const,
      weightUnit: null,
      currency: 'PHP',
    };
    await products.recordPrice({ ...obs, unitPriceMinor: 9500, observedAt: 1 });
    await products.recordPrice({ ...obs, unitPriceMinor: 9900, observedAt: 2 });
    expect((await products.latestPrice(p.id, a.id))?.unitPriceMinor).toBe(9900);
    expect(await products.latestPrice(p.id, b.id)).toBeUndefined();
  });
});

describe('settings', () => {
  it('upserts values', async () => {
    await settings.setSetting('currency', '"PHP"');
    await settings.setSetting('currency', '"USD"');
    expect(await settings.getAllSettings()).toEqual({ currency: '"USD"' });
  });
});

describe('backup', () => {
  it('dumps and restores everything', async () => {
    await cats.seedCategories();
    const s = await storesRepo.createStore({ name: 'A', taxRateBps: 1200, taxIncluded: true });
    const r = await newRun(s.id);
    await cart.insertItem(item(r.id));
    const dump = await backup.dumpAll();
    await backup.deleteAll();
    expect(await storesRepo.listStores()).toHaveLength(0);
    await backup.restoreAll(JSON.parse(JSON.stringify(dump)) as backup.BackupData);
    expect(await storesRepo.listStores()).toHaveLength(1);
    expect(await cart.countItems(r.id)).toBe(1);
    expect((await storesRepo.getStore(s.id))?.taxIncluded).toBe(true);
  });

  it('rolls back a failed restore', async () => {
    const s = await storesRepo.createStore({ name: 'Keep me', taxRateBps: 0, taxIncluded: true });
    const dump = await backup.dumpAll();
    const broken = { ...dump, runs: [{ id: 'x' }] } as backup.BackupData;
    await expect(backup.restoreAll(broken)).rejects.toThrow();
    expect((await storesRepo.getStore(s.id))?.name).toBe('Keep me');
  });
});
