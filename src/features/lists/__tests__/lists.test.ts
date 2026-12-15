import { getRunOutcome } from '@/features/levels/services/engagementService';
import * as run from '@/features/run/services/runService';
import * as storeService from '@/features/settings/services/storeService';
import { getDatabase } from '@/shared/db/database';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import * as engagementRepo from '@/shared/db/repositories/engagementRepo';
import { shoppingListItems } from '@/shared/db/schema';
import { setNow } from '@/shared/lib/clock';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { createTestDb } from '@/test/testDb';

import * as lists from '../services/listsService';

let clock = 1_765_500_000_000;
let sm = '';
let puregold = '';

const item = (over: Partial<run.ItemDraft> = {}): run.ItemDraft => ({
  name: 'Eggs',
  unitPriceMinor: 25_000,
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

const unlockScout = () => engagementRepo.insertLevelEvent(2, clock);

async function trip(storeId: string, items: run.ItemDraft[], actual?: number) {
  const id = await run.startRun(storeId, 500_000);
  for (const i of items) await run.addItem(id, i);
  await run.finishRun(id, actual ?? 100_000);
  return id;
}

beforeEach(async () => {
  createTestDb();
  clock = 1_765_500_000_000;
  setNow(() => (clock += 60_000));
  useSettingsStore.getState().replace({ ...DEFAULT_SETTINGS, onboarded: true, currency: 'PHP' });
  await seedCategories();
  const opts = { taxRateBps: 1200, taxIncluded: true };
  sm = (await storeService.createStore({ name: 'SM', ...opts })).id;
  puregold = (await storeService.createStore({ name: 'Puregold', ...opts })).id;
});

afterAll(() => setNow(null));

describe('shopping lists', () => {
  it('need level 2 to create or add to', async () => {
    await expect(lists.createList('Weekly', sm)).rejects.toMatchObject({ code: 'featureLocked' });
    await expect(run.startRun(sm, 1000, { listId: 'nope' })).rejects.toMatchObject({
      code: 'featureLocked',
    });
  });

  it("estimate from prices at the list's store only, flagging the rest", async () => {
    await unlockScout();
    await trip(sm, [item({ name: 'Eggs', unitPriceMinor: 25_000 })]);
    await trip(puregold, [item({ name: 'Rice', unitPriceMinor: 99_000 })]);

    const id = await lists.createList('Weekly', sm);
    await lists.addListItem(id, 'eggs', 2); // matches "Eggs" by normalized name
    await lists.addListItem(id, 'Rice'); // only priced at Puregold
    const detail = await lists.getListDetail(id);
    expect(detail.storeName).toBe('SM');
    expect(detail.items.map((i) => i.unitPriceMinor)).toEqual([25_000, null]);
    expect(detail.estimatedMinor).toBe(50_000);
    expect(detail.unpricedCount).toBe(1);
  });

  it('validates names and quantities', async () => {
    await unlockScout();
    await expect(lists.createList('  ', sm)).rejects.toMatchObject({ code: 'listInvalid' });
    const id = await lists.createList('Weekly', null);
    await expect(lists.addListItem(id, '')).rejects.toMatchObject({ code: 'itemInvalid' });
    await expect(lists.addListItem(id, 'Eggs', 0)).rejects.toMatchObject({ code: 'itemInvalid' });
    await expect(lists.addListItem(id, 'Eggs', 1.5)).rejects.toMatchObject({
      code: 'itemInvalid',
    });
  });

  it('is ticked off by the run that uses it, fresh each run', async () => {
    await unlockScout();
    const listId = await lists.createList('Weekly', sm);
    await lists.addListItem(listId, 'Eggs');
    await lists.addListItem(listId, 'Milk');
    const [eggs] = (await lists.getListDetail(listId)).items;
    await lists.toggleListItem(eggs?.id ?? ''); // left ticked from last time

    const runId = await run.startRun(sm, 100_000, { listId, questId: 'stickToList' });
    let view = await run.getRunView(runId);
    expect(view.list?.items.map((i) => i.isChecked)).toEqual([false, false]);

    const added = await run.addItem(runId, item({ listItemId: eggs?.id ?? null }));
    expect(added.view.list?.items.map((i) => i.isChecked)).toEqual([true, false]);
    const line = added.view.items[0];

    await run.removeItem(line?.id ?? '');
    view = await run.getRunView(runId);
    expect(view.list?.items[0]?.isChecked).toBe(false);
    await run.restoreItem(line?.id ?? '');
    view = await run.getRunView(runId);
    expect(view.list?.items[0]?.isChecked).toBe(true);

    await run.finishRun(runId, 25_000);
    // Stick to the list: every line in the cart came from the list.
    expect(await getRunOutcome(runId)).toMatchObject({ questCompleted: true, questXp: 40 });
  });

  it('fails Stick to the list when an extra item goes in the cart', async () => {
    await unlockScout();
    const listId = await lists.createList('Weekly', sm);
    await lists.addListItem(listId, 'Eggs');
    const [eggs] = (await lists.getListDetail(listId)).items;
    const runId = await run.startRun(sm, 100_000, { listId, questId: 'stickToList' });
    await run.addItem(runId, item({ listItemId: eggs?.id ?? null }));
    await run.addItem(runId, item({ name: 'Chips' }));
    await run.finishRun(runId, 30_000);
    expect((await getRunOutcome(runId))?.questCompleted).toBe(false);
  });
});

describe('reordering list items', () => {
  const names = async (id: string) => (await lists.getListDetail(id)).items.map((i) => i.name);

  it('moves an item up or down, and stays put at either end', async () => {
    await unlockScout();
    const id = await lists.createList('Weekly', sm);
    for (const n of ['Eggs', 'Milk', 'Rice']) await lists.addListItem(id, n);
    const [eggs, , rice] = (await lists.getListDetail(id)).items;
    await lists.moveListItem(rice!.id, -1);
    expect(await names(id)).toEqual(['Eggs', 'Rice', 'Milk']);
    await lists.moveListItem(eggs!.id, 1);
    expect(await names(id)).toEqual(['Rice', 'Eggs', 'Milk']);
    await lists.moveListItem(rice!.id, -1);
    expect(await names(id)).toEqual(['Rice', 'Eggs', 'Milk']);
    // A new item still goes to the end.
    await lists.addListItem(id, 'Bread');
    expect(await names(id)).toEqual(['Rice', 'Eggs', 'Milk', 'Bread']);
  });

  it('sorts out tied positions (as sync can leave them) on the next move', async () => {
    await unlockScout();
    const id = await lists.createList('Weekly', sm);
    for (const n of ['Eggs', 'Milk', 'Rice']) await lists.addListItem(id, n);
    const items = (await lists.getListDetail(id)).items;
    // Two phones each added an item at the same position.
    await getDatabase().update(shoppingListItems).set({ sortOrder: 0 });
    const before = await names(id);
    await lists.moveListItem(items[2]!.id, -1);
    const after = await names(id);
    expect(after).toHaveLength(3);
    expect(after.indexOf('Rice')).toBe(before.indexOf('Rice') - 1);
  });

  it('follows the new order in a run that uses the list', async () => {
    await unlockScout();
    const id = await lists.createList('Weekly', sm);
    for (const n of ['Eggs', 'Milk']) await lists.addListItem(id, n);
    const milk = (await lists.getListDetail(id)).items[1]!;
    await lists.moveListItem(milk.id, -1);
    const runId = await run.startRun(sm, 500_000, { listId: id });
    const view = await run.getRunView(runId);
    expect(view.list?.items.map((i) => i.name)).toEqual(['Milk', 'Eggs']);
  });
});

describe('put-back suggestions (F2)', () => {
  it('appear only when over budget, naming the cheapest line that fixes it', async () => {
    const runId = await run.startRun(sm, 100_000);
    await run.addItem(runId, item({ name: 'Rice', unitPriceMinor: 60_000 }));
    let r = await run.addItem(runId, item({ name: 'Gum', unitPriceMinor: 5_000 }));
    expect(r.view.putBack).toEqual([]);
    r = await run.addItem(runId, item({ name: 'Ham', unitPriceMinor: 45_000 }));
    // ₱1,100 in a ₱1,000 budget: Ham (₱450) is the cheapest single fix.
    const ham = r.view.items.find((i) => i.name === 'Ham');
    expect(r.view.putBack).toEqual([ham?.id]);
  });

  it('count tax that would also go away when tax is added on top', async () => {
    const us = (
      await storeService.createStore({ name: 'US', taxRateBps: 1000, taxIncluded: false })
    ).id;
    const runId = await run.startRun(us, 10_000);
    await run.addItem(runId, item({ name: 'A', unitPriceMinor: 8_000 }));
    const r = await run.addItem(runId, item({ name: 'B', unitPriceMinor: 1_000 }));
    // 9,000 + 900 tax = 9,900, under budget.
    expect(r.view.putBack).toEqual([]);
    const over = await run.addItem(runId, item({ name: 'C', unitPriceMinor: 200 }));
    // 9,200 + 920 = 10,120: over by 120. Removing B saves 1,100 (with tax), C saves 220.
    const c = over.view.items.find((i) => i.name === 'C');
    expect(over.view.putBack).toEqual([c?.id]);
  });
});

describe('usuals (F4)', () => {
  it('lists products bought on 2+ runs at this store, with the price paid there', async () => {
    await trip(sm, [item({ name: 'Eggs', unitPriceMinor: 24_000 }), item({ name: 'Once' })]);
    await trip(sm, [item({ name: 'Eggs', unitPriceMinor: 25_000 })]);
    await trip(puregold, [item({ name: 'Eggs', unitPriceMinor: 22_000 })]);

    const usuals = await run.suggestUsuals(sm);
    expect(usuals.map((u) => [u.name, u.lastPrice?.unitPriceMinor])).toEqual([['Eggs', 25_000]]);
    expect(await run.suggestUsuals(puregold)).toEqual([]);
  });
});
