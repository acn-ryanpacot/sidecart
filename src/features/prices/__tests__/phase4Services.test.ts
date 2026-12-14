import {
  getProductPrices,
  searchPricedProducts,
  setPackSize,
} from '@/features/prices/services/priceService';
import { readReceipt, receiptScanSupported } from '@/features/receipt/services/receiptService';
import * as run from '@/features/run/services/runService';
import { setAppIcon, setColorTheme } from '@/features/appearance/services/appearanceService';
import * as storeService from '@/features/settings/services/storeService';
import { buildBackupJson, restoreBackup } from '@/features/settings/services/backupService';
import {
  getCategorySpending,
  getMonthlyBudget,
  monthlyWarning,
  setMonthlyBudget,
} from '@/features/spending/services/spendingService';
import { seedCategories, listCategories } from '@/shared/db/repositories/categoriesRepo';
import * as engagementRepo from '@/shared/db/repositories/engagementRepo';
import * as productsRepo from '@/shared/db/repositories/productsRepo';
import { setNow } from '@/shared/lib/clock';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { createTestDb } from '@/test/testDb';

// 2026-12-14 12:00 UTC (20:00 in Manila): the clock steps one minute per call.
let clock = Date.UTC(2026, 11, 14, 4, 0);
let sm = '';
let puregold = '';

const item = (over: Partial<run.ItemDraft> = {}): run.ItemDraft => ({
  name: 'Coffee 3-in-1',
  unitPriceMinor: 21_900,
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

const reachLevel = async (level: number) => {
  for (let l = 2; l <= level; l += 1) await engagementRepo.insertLevelEvent(l, clock);
};

async function trip(
  storeId: string,
  items: run.ItemDraft[],
  actual?: number | null,
  budget = 500_000,
) {
  const id = await run.startRun(storeId, budget);
  for (const i of items) await run.addItem(id, i);
  await run.finishRun(id, actual === undefined ? null : actual);
  return id;
}

beforeEach(async () => {
  createTestDb();
  clock = Date.UTC(2026, 11, 14, 4, 0);
  setNow(() => (clock += 60_000));
  useSettingsStore
    .getState()
    .replace({ ...DEFAULT_SETTINGS, onboarded: true, currency: 'PHP', weightUnit: 'kg' });
  await seedCategories();
  const opts = { taxRateBps: 1200, taxIncluded: true };
  sm = (await storeService.createStore({ name: 'SM', ...opts })).id;
  puregold = (await storeService.createStore({ name: 'Puregold', ...opts })).id;
});

afterAll(() => setNow(null));

describe('price history (level 3)', () => {
  it('is locked until level 3', async () => {
    await expect(searchPricedProducts('')).rejects.toMatchObject({ code: 'featureLocked' });
  });

  it('lists every price paid by store, with the best deal', async () => {
    await reachLevel(3);
    await trip(puregold, [item({ unitPriceMinor: 20_450 })]);
    await trip(sm, [item({ unitPriceMinor: 21_900 })]);
    const [found] = await searchPricedProducts('coffee');
    expect(found).toMatchObject({ name: 'Coffee 3-in-1', count: 2 });
    const view = await getProductPrices(found?.id ?? '');
    expect(view.history.stores.map((s) => [s.storeName, s.latestMinor])).toEqual([
      ['Puregold', 20_450],
      ['SM', 21_900],
    ]);
    expect(view.history.bestDeal?.savesMinor).toBe(1450);
  });

  it('hints at a cheaper store in the run, with unit prices from the pack size', async () => {
    await reachLevel(3);
    await trip(puregold, [item({ unitPriceMinor: 20_450, packSize: '30 pcs' })]);
    const id = await run.startRun(sm, 500_000);
    await run.addItem(id, item({ unitPriceMinor: 21_900 }));
    await run.addItem(
      id,
      item({
        name: 'Rice',
        unitPriceMinor: 28_000,
        pricingMode: 'weight',
        weightUnit: 'kg',
        weightMilli: 2000,
      }),
    );
    const view = await run.getRunView(id);
    const coffee = view.items.find((i) => i.name === 'Coffee 3-in-1');
    const rice = view.items.find((i) => i.name === 'Rice');
    expect(view.insights.hints[coffee?.id ?? '']).toMatchObject({
      storeName: 'Puregold',
      priceMinor: 20_450,
    });
    expect(view.insights.unitPrices[coffee?.id ?? '']).toEqual({ amountMinor: 730, per: 'pc' });
    expect(view.insights.unitPrices[rice?.id ?? '']).toEqual({ amountMinor: 2800, per: '100g' });
    expect(view.insights.hints[rice?.id ?? '']).toBeUndefined();
  });

  it('shows no hints or unit prices while locked', async () => {
    await trip(puregold, [item({ unitPriceMinor: 20_450 })]);
    const id = await run.startRun(sm, 500_000);
    await run.addItem(id, item({ unitPriceMinor: 21_900 }));
    const view = await run.getRunView(id);
    expect(view.insights).toEqual({ hints: {}, unitPrices: {} });
  });

  it('ignores hints older than 60 days', async () => {
    await reachLevel(3);
    await trip(puregold, [item({ unitPriceMinor: 20_000 })]);
    clock += 61 * 86_400_000;
    const id = await run.startRun(sm, 500_000);
    await run.addItem(id, item({ unitPriceMinor: 21_900 }));
    expect((await run.getRunView(id)).insights.hints).toEqual({});
  });

  it('validates pack sizes before saving anything', async () => {
    await reachLevel(3);
    const id = await run.startRun(sm, 500_000);
    await expect(run.addItem(id, item({ packSize: 'big' }))).rejects.toMatchObject({
      code: 'sizeInvalid',
    });
    expect((await run.getRunView(id)).items).toHaveLength(0);
  });

  it('needs level 3 to set a pack size, and clears it with empty text', async () => {
    const id = await run.startRun(sm, 500_000);
    await expect(run.addItem(id, item({ packSize: '500 g' }))).rejects.toMatchObject({
      code: 'featureLocked',
    });
    await reachLevel(3);
    await run.addItem(id, item({ packSize: '500 g' }));
    const [p] = await productsRepo.searchProducts('coffee');
    expect(p).toMatchObject({ sizeMilli: 500_000, sizeUnit: 'g' });
    await setPackSize(p?.id ?? '', '');
    expect(await productsRepo.getProduct(p?.id ?? '')).toMatchObject({ sizeMilli: null });
    await expect(setPackSize(p?.id ?? '', 'lots')).rejects.toMatchObject({ code: 'sizeInvalid' });
  });

  it('keeps pack sizes through a backup and restore', async () => {
    await reachLevel(3);
    await trip(sm, [item({ packSize: '1.5 l' })]);
    const json = await buildBackupJson();
    createTestDb();
    await restoreBackup(json);
    const [p] = await productsRepo.searchProducts('coffee');
    expect(p).toMatchObject({ sizeMilli: 1500, sizeUnit: 'l' });
  });
});

describe('spending by category (level 4)', () => {
  it('adds up finished runs by category this month, with coupons apart', async () => {
    await reachLevel(4);
    const cats = await listCategories();
    const pantry = cats.find((c) => c.slug === 'pantry')?.id ?? null;
    const dairy = cats.find((c) => c.slug === 'dairy')?.id ?? null;
    const id = await run.startRun(sm, 500_000);
    await run.addItem(id, item({ name: 'Rice', unitPriceMinor: 38_500, categoryId: pantry }));
    await run.addItem(id, item({ name: 'Milk', unitPriceMinor: 9_000, categoryId: dairy }));
    await run.addItem(id, item({ name: 'Batteries', unitPriceMinor: 12_000 }));
    await run.setCoupon(id, 5_000);
    await run.finishRun(id, null);
    // An abandoned run never counts.
    const gone = await run.startRun(sm, 500_000);
    await run.addItem(gone, item({ unitPriceMinor: 99_999, categoryId: pantry }));
    await run.abandonRun(gone);

    const s = await getCategorySpending('month');
    expect(s.current.rows.map((r) => [r.categoryId, r.totalMinor])).toEqual([
      [pantry, 38_500],
      [dairy, 9_000],
      [null, 12_000],
    ]);
    expect(s.current.couponsMinor).toBe(5_000);
    expect(s.current.totalMinor).toBe(54_500);
    expect(s.changeBps).toBeNull();
    expect((await getCategorySpending('all')).current.totalMinor).toBe(54_500);
  });

  it('is locked until level 4', async () => {
    await expect(getCategorySpending('month')).rejects.toMatchObject({ code: 'featureLocked' });
  });
});

describe('monthly budget (F7, level 4)', () => {
  it('tracks the month and warns at run start', async () => {
    await expect(setMonthlyBudget(1_200_000)).rejects.toMatchObject({ code: 'featureLocked' });
    await reachLevel(4);
    expect((await getMonthlyBudget()).status).toBeNull();
    await setMonthlyBudget(1_200_000);
    await trip(sm, [item({ unitPriceMinor: 800_000 })], 814_520, 900_000);
    await trip(puregold, [item({ unitPriceMinor: 20_000 })], null);
    const view = await getMonthlyBudget();
    expect(view.status).toMatchObject({ spentMinor: 834_520, remainingMinor: 365_480 });
    expect(view.runs.map((r) => r.storeName)).toEqual(['Puregold', 'SM']);
    expect(await monthlyWarning(400_000)).toEqual({ remainingMinor: 365_480 });
    expect(await monthlyWarning(300_000)).toBeNull();
    await setMonthlyBudget(0);
    expect(await monthlyWarning(400_000)).toBeNull();
    await expect(setMonthlyBudget(-5)).rejects.toMatchObject({ code: 'monthlyInvalid' });
  });
});

describe('level 5 rewards', () => {
  it('locks extra themes and icons until level 5', async () => {
    await expect(setColorTheme('ube')).rejects.toMatchObject({ code: 'featureLocked' });
    await setColorTheme('quest');
    await reachLevel(5);
    await setColorTheme('ube');
    expect(useSettingsStore.getState().settings.colorTheme).toBe('ube');
    // No native icon module under Jest (as in Expo Go and the web).
    await expect(setAppIcon('night')).rejects.toMatchObject({ code: 'needsInstalledApp' });
  });

  it('reports receipt scan as needing the installed app here', async () => {
    expect(receiptScanSupported()).toBe(false);
    await expect(readReceipt('file:///x.jpg', 'PHP')).rejects.toMatchObject({
      code: 'featureLocked',
    });
    await reachLevel(5);
    await expect(readReceipt('file:///x.jpg', 'PHP')).rejects.toMatchObject({
      code: 'needsInstalledApp',
    });
  });
});
