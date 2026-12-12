import * as dashboard from '@/features/dashboard/services/dashboardService';
import * as history from '@/features/history/services/historyService';
import * as backupService from '@/features/settings/services/backupService';
import { loadSettings } from '@/features/settings/services/settingsService';
import * as storeService from '@/features/settings/services/storeService';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import { setNow } from '@/shared/lib/clock';
import { AppError } from '@/shared/lib/errors';
import { useDataStore } from '@/shared/state/dataStore';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { createTestDb } from '@/test/testDb';

import * as run from '../services/runService';

let clock = 1_765_500_000_000;

const draft = (over: Partial<run.ItemDraft> = {}): run.ItemDraft => ({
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
  ...over,
});

async function setup(taxIncluded = true, taxRateBps = 1200) {
  const store = await storeService.createStore({ name: 'SM', taxRateBps, taxIncluded });
  return store;
}

beforeEach(async () => {
  createTestDb();
  clock = 1_765_500_000_000;
  setNow(() => (clock += 1000));
  useSettingsStore.getState().replace({ ...DEFAULT_SETTINGS, onboarded: true });
  await seedCategories();
});

afterAll(() => setNow(null));

const expectAppError = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toBeInstanceOf(AppError);
  await expect(p).rejects.toMatchObject({ code });
};

describe('starting a run', () => {
  it('validates budget, store and the single active run', async () => {
    const store = await setup();
    await expectAppError(run.startRun(store.id, 0), 'budgetInvalid');
    await expectAppError(run.startRun('missing', 100), 'storeMissing');
    const id = await run.startRun(store.id, 300000);
    await expectAppError(run.startRun(store.id, 100), 'activeRunExists');
    const view = await run.getRunView(id);
    expect(view.run.taxIncluded).toBe(true);
    expect(view.run.currency).toBe('PHP');
    expect(view.run.localDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('pre-selects the most recently used store and suggests budgets', async () => {
    const a = await setup();
    const b = await storeService.createStore({ name: 'B', taxRateBps: 0, taxIncluded: true });
    expect((await run.getStartRunContext()).defaultStoreId).toBe(a.id); // default store
    const id = await run.startRun(b.id, 200000);
    await run.addItem(id, draft({ unitPriceMinor: 150000 }));
    await run.finishRun(id, null);
    const ctx = await run.getStartRunContext();
    expect(ctx.defaultStoreId).toBe(b.id);
    expect(await run.getBudgetSuggestions(b.id)).toEqual({
      lastBudget: 200000,
      averageSpend: 150000,
    });
    expect(await run.checkBudgetInflated(b.id, 9_000_000)).toBe(false); // needs 3 runs
  });
});

describe('Phase 1 acceptance: adding items', () => {
  it('updates remaining budget after each of 10 manual items, to the cent', async () => {
    const store = await setup(false, 825); // US-style sales tax on top
    const id = await run.startRun(store.id, 50000);
    const prices = [199, 349, 1299, 89, 450, 2599, 799, 125, 1000, 333];
    let previous = 50000;
    let taxable = 0;
    let nonTaxable = 0;
    for (const [i, price] of prices.entries()) {
      const isTaxable = i % 2 === 0;
      const { view } = await run.addItem(
        id,
        draft({ name: `Item ${i}`, unitPriceMinor: price, isTaxable }),
      );
      if (isTaxable) taxable += price;
      else nonTaxable += price;
      // Hand calculation: tax = round_half_up(taxable × 8.25%)
      const tax = Math.floor((taxable * 825 + 5000) / 10000);
      expect(view.totals.tax).toBe(tax);
      expect(view.totals.estimatedTotal).toBe(taxable + nonTaxable + tax);
      expect(view.remainingMinor).toBe(50000 - (taxable + nonTaxable + tax));
      expect(view.remainingMinor).toBeLessThan(previous);
      previous = view.remainingMinor;
    }
    const view = await run.getRunView(id);
    expect(view.items).toHaveLength(10);
    expect(view.items[0]?.name).toBe('Item 9'); // newest first
    expect(view.run.estimatedTotalMinor).toBe(view.totals.estimatedTotal);
  });

  it('keeps VAT inside the total for tax-inclusive stores', async () => {
    const store = await setup(true, 1200);
    const id = await run.startRun(store.id, 100000);
    const { view } = await run.addItem(id, draft({ unitPriceMinor: 11200 }));
    expect(view.totals.estimatedTotal).toBe(11200);
    expect(view.totals.tax).toBe(1200);
  });

  it('prices weighted items, discounts and coupons', async () => {
    const store = await setup(true, 1200);
    const id = await run.startRun(store.id, 100000);
    await run.addItem(
      id,
      draft({
        name: 'Pork',
        pricingMode: 'weight',
        unitPriceMinor: 28999,
        weightMilli: 455,
        weightUnit: 'kg',
        quantity: 7, // ignored for weight items
      }),
    );
    await run.addItem(id, draft({ name: 'Milk', unitPriceMinor: 10000, discountPercentBps: 1000 }));
    const { view } = await run.setCoupon(id, 1000);
    expect(view.totals.subtotal).toBe(13195 + 9000);
    expect(view.totals.estimatedTotal).toBe(13195 + 9000 - 1000);
    const pork = view.items.find((i) => i.name === 'Pork');
    expect(pork?.quantity).toBe(1);
    expect(pork?.weightUnit).toBe('kg');
    await expectAppError(run.setCoupon(id, -1), 'itemInvalid');
  });

  it('rejects invalid items', async () => {
    const store = await setup();
    const id = await run.startRun(store.id, 100000);
    await expectAppError(run.addItem(id, draft({ unitPriceMinor: -5 })), 'itemInvalid');
    await expectAppError(run.addItem(id, draft({ quantity: 0 })), 'itemInvalid');
  });

  it('supports quick-add items with no name', async () => {
    const store = await setup();
    const id = await run.startRun(store.id, 100000);
    const { view } = await run.addItem(id, draft({ name: '   ' }));
    expect(view.items[0]?.name).toBeNull();
    expect(view.items[0]?.productId).toBeNull();
  });
});

describe('budget alerts', () => {
  it('fires thresholds once, re-arms after removal', async () => {
    const store = await setup();
    const id = await run.startRun(store.id, 10000);
    const a = await run.addItem(id, draft({ unitPriceMinor: 8000 }));
    expect(a.newlyCrossed).toEqual([7500]);
    const b = await run.addItem(id, draft({ name: 'Bread', unitPriceMinor: 100 }));
    expect(b.newlyCrossed).toEqual([]);
    const c = await run.addItem(id, draft({ name: 'Juice', unitPriceMinor: 3000 }));
    expect(c.newlyCrossed).toEqual([9000, 10000]);
    expect(c.view.level).toBe('over');
    expect(c.view.remainingMinor).toBe(-1100);
    // Deleting the item that triggered the alerts re-arms them
    const juice = c.view.items.find((i) => i.name === 'Juice')!;
    const d = await run.removeItem(juice.id);
    expect(d.newlyCrossed).toEqual([]);
    const e = await run.restoreItem(juice.id);
    expect(e.newlyCrossed).toEqual([9000, 10000]);
  });
});

describe('editing, removing and undo', () => {
  it('edits an item and remembers the new price at this store only', async () => {
    const store = await setup();
    const other = await storeService.createStore({
      name: 'Other',
      taxRateBps: 0,
      taxIncluded: true,
    });
    const id = await run.startRun(store.id, 100000);
    const { view } = await run.addItem(id, draft({ name: 'Coffee', unitPriceMinor: 15000 }));
    const item = view.items[0]!;
    const edited = await run.updateItem(
      item.id,
      draft({ name: 'Coffee', unitPriceMinor: 14500, quantity: 2 }),
    );
    expect(edited.view.items[0]?.lineTotalMinor).toBe(29000);
    const here = await run.suggestProducts('cof', store.id);
    expect(here[0]?.lastPrice?.unitPriceMinor).toBe(14500);
    const there = await run.suggestProducts('cof', other.id);
    expect(there[0]?.lastPrice).toBeNull();
  });
});

describe('checkout', () => {
  it('blocks zero-item checkout (B2)', async () => {
    const store = await setup();
    const id = await run.startRun(store.id, 100000);
    await expectAppError(run.finishRun(id, null), 'emptyRun');
  });

  it('records savings, caps credit (B1) and updates the dashboard', async () => {
    const store = await setup();
    const id = await run.startRun(store.id, 100000);
    await run.addItem(id, draft({ unitPriceMinor: 10000 }));
    const result = await run.finishRun(id, null);
    expect(result).toMatchObject({
      actualTotalMinor: 10000,
      savingsMinor: 90000,
      creditedSavingsMinor: 30000,
      capped: true,
      lifetimeBeforeMinor: 0,
      lifetimeAfterMinor: 30000,
    });
    const dash = await dashboard.getDashboard();
    expect(dash.lifetimeMinor).toBe(30000);
    expect(dash.recentRuns.map((r) => r.id)).toEqual([id]);
    expect(dash.activeRun).toBeNull();
    await expectAppError(run.addItem(id, draft()), 'runNotActive');
  });

  it('handles an actual total higher than the estimate and negative lifetime savings', async () => {
    const store = await setup();
    const id = await run.startRun(store.id, 1000);
    await run.addItem(id, draft({ unitPriceMinor: 900 }));
    const result = await run.finishRun(id, 1500);
    expect(result.savingsMinor).toBe(-500);
    expect((await dashboard.getDashboard()).lifetimeMinor).toBe(-500);
  });

  it('supports a one-centavo budget and very large budgets', async () => {
    const store = await setup();
    const tiny = await run.startRun(store.id, 1);
    const { view } = await run.addItem(tiny, draft({ unitPriceMinor: 1 }));
    expect(view.level).toBe('limit');
    await run.finishRun(tiny, null);
    const big = await run.startRun(store.id, 1_000_000_000);
    const r = await run.addItem(big, draft({ unitPriceMinor: 99_999_999 }));
    expect(r.view.remainingMinor).toBe(900_000_001);
  });

  it('abandons runs without counting savings', async () => {
    const store = await setup();
    const id = await run.startRun(store.id, 100000);
    await run.abandonRun(id);
    expect((await dashboard.getDashboard()).lifetimeMinor).toBe(0);
    expect((await history.listHistory(0, { storeId: null, month: null }))[0]?.status).toBe(
      'abandoned',
    );
  });
});

describe('resume after the app is killed', () => {
  it('restores the active run and items from the database', async () => {
    const store = await setup();
    const id = await run.startRun(store.id, 100000);
    await run.addItem(id, draft({ unitPriceMinor: 1234 }));
    // Simulate a cold start: wipe in-memory state, keep the database.
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
    useDataStore.setState({ version: 0 });
    await loadSettings();
    const active = await run.getActiveRun();
    expect(active?.id).toBe(id);
    expect((await run.getRunView(id)).items[0]?.unitPriceMinor).toBe(1234);
    expect((await dashboard.getDashboard()).activeRun?.id).toBe(id);
  });
});

describe('run detail edits', () => {
  it('recalculates savings when the actual total is edited', async () => {
    const store = await setup();
    const id = await run.startRun(store.id, 10000);
    await run.addItem(id, draft({ unitPriceMinor: 9000 }));
    await run.finishRun(id, null);
    await history.editActualTotal(id, 11000);
    const detail = await history.getRunDetail(id);
    expect(detail.run.savingsMinor).toBe(-1000);
    expect((await dashboard.getDashboard()).lifetimeMinor).toBe(-1000);
    await expectAppError(history.editActualTotal(id, -1), 'itemInvalid');
    await expectAppError(history.editActualTotal('nope', 1), 'runNotFound');
  });
});

describe('backup, CSV and reset', () => {
  it('round-trips a backup and exports CSV', async () => {
    const store = await setup();
    const id = await run.startRun(store.id, 10000);
    await run.addItem(id, draft({ name: 'Eggs, large', unitPriceMinor: 2500, quantity: 2 }));
    await run.finishRun(id, 5000);
    const json = await backupService.buildBackupJson();
    const csv = await backupService.buildCsv();
    expect(csv.split('\r\n')[1]).toContain('"Eggs, large",2,,,25.00,0.00,50.00');
    await backupService.resetAllData();
    expect((await dashboard.getDashboard()).completedCount).toBe(0);
    await backupService.restoreBackup(json);
    expect((await dashboard.getDashboard()).completedCount).toBe(1);
  });

  it('rejects invalid and newer backups without changing data', async () => {
    await setup();
    await expectAppError(backupService.restoreBackup('nope'), 'backupInvalid');
    await expectAppError(backupService.restoreBackup('{"app":"other"}'), 'backupInvalid');
    const json = JSON.parse(await backupService.buildBackupJson()) as { schemaVersion: number };
    json.schemaVersion = 999;
    await expectAppError(backupService.restoreBackup(JSON.stringify(json)), 'backupNewerVersion');
    expect(await storeService.listStores()).toHaveLength(1);
  });
});
