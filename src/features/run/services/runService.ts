import { evaluateAlerts } from '@/domain/alerts';
import {
  budgetLevel,
  budgetUsageBps,
  isBudgetInflated,
  remainingBudget,
  suggestBudgets,
  validateBudget,
  type BudgetLevel,
  type BudgetSuggestions,
} from '@/domain/budget';
import {
  lineGrossMinor,
  lineTotalMinor,
  validateLine,
  type LineInput,
  type PricingMode,
  type WeightUnit,
} from '@/domain/lineItems';
import { computeCheckout, canFinishRun, type CheckoutResult } from '@/domain/savings';
import { putBackSuggestions } from '@/domain/putBack';
import { isQuestId, type QuestId } from '@/domain/quests';
import { localDateKey } from '@/domain/time';
import { parsePackSize, type PackSize } from '@/domain/unitPrice';
import { computeRunTotals, type RunTotals } from '@/domain/totals';
import { SAVINGS_CAP_BPS } from '@/features/levels/levels.config';
import { lineInsights, type LineInsights } from '@/features/prices/services/priceService';
import {
  evaluateEngagement,
  judgeQuest,
  type EngagementUpdate,
  requireFeature,
} from '@/features/levels/services/engagementService';
import { getDatabase, withTransaction } from '@/shared/db/database';
import * as cart from '@/shared/db/repositories/cartItemsRepo';
import * as listsRepo from '@/shared/db/repositories/listsRepo';
import * as productsRepo from '@/shared/db/repositories/productsRepo';
import * as runsRepo from '@/shared/db/repositories/runsRepo';
import * as storesRepo from '@/shared/db/repositories/storesRepo';
import type { CartItem, Store } from '@/shared/db/schema';
import { deviceTimeZone, now } from '@/shared/lib/clock';
import { AppError } from '@/shared/lib/errors';
import { notifyDataChanged } from '@/shared/state/dataStore';
import { currentSettings } from '@/shared/state/settingsStore';
import { getSyncValue, setSyncValue } from '@/shared/db/repositories/syncStateRepo';

export interface ItemDraft {
  name: string | null;
  unitPriceMinor: number;
  pricingMode: PricingMode;
  quantity: number;
  weightUnit: WeightUnit | null;
  weightMilli: number | null;
  discountMinor: number;
  discountPercentBps: number | null;
  isTaxable: boolean;
  categoryId: string | null;
  /** A known product (from a scan or autocomplete). */
  productId?: string | null;
  /** Canonical barcode when the item was scanned or its barcode typed. */
  barcode?: string | null;
  /** Shopping-list item this line ticks off (level 2). */
  listItemId?: string | null;
  /**
   * Pack size as typed, e.g. "500 g" (F5, level 3). Undefined leaves the
   * product's size alone; an empty string clears it.
   */
  packSize?: string;
}

export interface RunLine extends CartItem {
  grossMinor: number;
  lineTotalMinor: number;
}

export interface RunListItem {
  id: string;
  name: string;
  quantity: number;
  isChecked: boolean;
  productId: string | null;
}

export interface RunView {
  run: runsRepo.RunWithStore;
  items: RunLine[];
  totals: RunTotals;
  remainingMinor: number;
  usageBps: number;
  level: BudgetLevel;
  /** The list this run was started from, shown as a quest log. */
  list: { id: string; name: string; items: RunListItem[] } | null;
  /** F2: line ids that would bring the run back under budget, when over. */
  putBack: string[];
  /** Level 3: unit prices and cheaper-elsewhere hints by line id (empty while locked). */
  insights: LineInsights;
}

export interface MutationResult {
  view: RunView;
  /** Alert thresholds (bps) crossed by this change. */
  newlyCrossed: number[];
}

export function toLineInput(item: Pick<CartItem, keyof LineInput>): LineInput {
  return {
    pricingMode: item.pricingMode,
    unitPriceMinor: item.unitPriceMinor,
    quantity: item.quantity,
    weightMilli: item.weightMilli,
    discountMinor: item.discountMinor,
    discountPercentBps: item.discountPercentBps,
    isTaxable: item.isTaxable,
  };
}

function totalsFor(run: runsRepo.RunWithStore, items: CartItem[]): RunTotals {
  return computeRunTotals({
    items: items.map(toLineInput),
    couponMinor: run.couponMinor,
    taxRateBps: run.taxRateBps,
    taxIncluded: run.taxIncluded,
  });
}

/** F2: what removing each line would take off the estimated total, tax included. */
function putBackFor(run: runsRepo.RunWithStore, items: CartItem[], total: number): string[] {
  const over = total - run.budgetMinor;
  if (over <= 0) return [];
  const lines = items.map((item) => ({
    id: item.id,
    savesMinor:
      total -
      totalsFor(
        run,
        items.filter((i) => i.id !== item.id),
      ).estimatedTotal,
  }));
  return putBackSuggestions(lines, over);
}

function buildView(
  run: runsRepo.RunWithStore,
  items: CartItem[],
  list: RunView['list'] = null,
): RunView {
  const totals = totalsFor(run, items);
  const thresholds = currentSettings().alertThresholdsBps;
  return {
    list,
    insights: { hints: {}, unitPrices: {} },
    putBack: putBackFor(run, items, totals.estimatedTotal),
    run,
    items: items.map((i) => ({
      ...i,
      grossMinor: lineGrossMinor(toLineInput(i)),
      lineTotalMinor: lineTotalMinor(toLineInput(i)),
    })),
    totals,
    remainingMinor: remainingBudget(run.budgetMinor, totals.estimatedTotal),
    usageBps: budgetUsageBps(run.budgetMinor, totals.estimatedTotal),
    level: budgetLevel(run.budgetMinor, totals.estimatedTotal, thresholds),
  };
}

async function requireRun(runId: string): Promise<runsRepo.RunWithStore> {
  const run = await runsRepo.getRun(runId);
  if (!run || run.deletedAt !== null) throw new AppError('runNotFound');
  return run;
}

async function requireActiveRun(runId: string): Promise<runsRepo.RunWithStore> {
  const run = await requireRun(runId);
  if (run.status !== 'active') throw new AppError('runNotActive');
  return run;
}

export async function getActiveRun(): Promise<runsRepo.RunWithStore | undefined> {
  return runsRepo.getActiveRun();
}

/** Household members' active runs this phone could join; none while it has its own. */
export async function getJoinableRuns(): Promise<runsRepo.RunWithStore[]> {
  if (await runsRepo.getActiveRun()) return [];
  return runsRepo.listJoinableRuns();
}

/**
 * Shops a household member's run together (Phase 4b-2). It becomes this phone's active
 * run: items added here show on their phone within seconds, and either can finish it.
 */
export async function joinRun(runId: string): Promise<void> {
  if (await runsRepo.getActiveRun()) throw new AppError('activeRunExists');
  await requireActiveRun(runId);
  await setSyncValue('joinedRunId', runId);
  notifyDataChanged();
}

/** Stops shopping a joined run on this phone. The run carries on for the others. */
export async function leaveJoinedRun(): Promise<void> {
  await setSyncValue('joinedRunId', null);
  notifyDataChanged();
}

/** True when this phone joined `runId` rather than starting it. */
export async function isJoinedRun(runId: string): Promise<boolean> {
  return (await getSyncValue('joinedRunId')) === runId;
}

async function clearJoined(runId: string): Promise<void> {
  if (await isJoinedRun(runId)) await setSyncValue('joinedRunId', null);
}

async function loadList(run: runsRepo.RunWithStore): Promise<RunView['list']> {
  if (!run.listId) return null;
  const list = await listsRepo.getList(run.listId);
  if (!list) return null;
  const items = await listsRepo.listItems(list.id);
  return {
    id: list.id,
    name: list.name,
    items: items.map((i) => ({
      id: i.id,
      name: i.name,
      quantity: i.quantity,
      isChecked: i.isChecked,
      productId: i.productId,
    })),
  };
}

export async function getRunView(runId: string): Promise<RunView> {
  const run = await requireRun(runId);
  const items = await cart.listItems(runId);
  const view = buildView(run, items, await loadList(run));
  // Hints are for shopping; a finished run's detail only needs unit prices.
  const insights = await lineInsights(run.storeId, run.currency, items);
  return {
    ...view,
    insights: run.status === 'active' ? insights : { ...insights, hints: {} },
  };
}

/** Recomputes totals and alert state and saves them on the run row. */
async function recalc(runId: string): Promise<MutationResult> {
  const run = await requireRun(runId);
  const view = buildView(run, await cart.listItems(runId));
  const { newlyCrossed, firedMask } = evaluateAlerts(
    view.usageBps,
    run.firedAlertsMask,
    currentSettings().alertThresholdsBps,
  );
  await runsRepo.updateRun(runId, {
    subtotalMinor: view.totals.subtotal,
    taxMinor: view.totals.tax,
    estimatedTotalMinor: view.totals.estimatedTotal,
    firedAlertsMask: firedMask,
  });
  const updated = { ...run, firedAlertsMask: firedMask };
  return { view: { ...view, run: updated, list: await loadList(run) }, newlyCrossed };
}

export interface StartRunContext {
  stores: Store[];
  defaultStoreId: string | null;
  activeRunId: string | null;
}

export async function getStartRunContext(): Promise<StartRunContext> {
  const [stores, mru, active] = await Promise.all([
    storesRepo.listStores(),
    storesRepo.mostRecentlyUsedStoreId(),
    runsRepo.getActiveRun(),
  ]);
  const defaultStoreId =
    (mru && stores.some((s) => s.id === mru) ? mru : null) ??
    stores.find((s) => s.isDefault)?.id ??
    stores[0]?.id ??
    null;
  return { stores, defaultStoreId, activeRunId: active?.id ?? null };
}

export async function getBudgetSuggestions(storeId: string): Promise<BudgetSuggestions> {
  return suggestBudgets(await runsRepo.listCompletedAtStore(storeId, 5));
}

export async function checkBudgetInflated(storeId: string, budgetMinor: number): Promise<boolean> {
  return isBudgetInflated(budgetMinor, await runsRepo.listCompletedAtStore(storeId, 5));
}

export interface StartOptions {
  /** Side quest (F1), level 2+. */
  questId?: QuestId | null;
  /** Shopping list to load, level 2+. */
  listId?: string | null;
}

export async function startRun(
  storeId: string,
  budgetMinor: number,
  options: StartOptions = {},
): Promise<string> {
  if (validateBudget(budgetMinor)) throw new AppError('budgetInvalid');
  if (options.questId && !isQuestId(options.questId)) throw new AppError('itemInvalid');
  if (options.questId) await requireFeature('sideQuests');
  if (options.listId) {
    await requireFeature('shoppingLists');
    if (!(await listsRepo.getList(options.listId))) throw new AppError('listInvalid');
  }
  if (await runsRepo.getActiveRun()) throw new AppError('activeRunExists');
  const store = await storesRepo.getStore(storeId);
  if (!store || store.deletedAt !== null) throw new AppError('storeMissing');
  const startedAt = now();
  const timeZone = deviceTimeZone();
  const run = await runsRepo.createRun({
    storeId,
    budgetMinor,
    currency: currentSettings().currency,
    timeZone,
    localDate: localDateKey(startedAt, timeZone),
    taxRateBps: store.taxRateBps,
    taxIncluded: store.taxIncluded,
    startedAt,
    questId: options.questId ?? null,
    listId: options.listId ?? null,
  });
  // A list is ticked off fresh on every run.
  if (options.listId) await listsRepo.resetChecks(options.listId);
  notifyDataChanged();
  return run.id;
}

function draftToLine(draft: ItemDraft): LineInput {
  return {
    pricingMode: draft.pricingMode,
    unitPriceMinor: draft.unitPriceMinor,
    quantity: draft.pricingMode === 'each' ? draft.quantity : 1,
    weightMilli: draft.pricingMode === 'weight' ? draft.weightMilli : null,
    discountMinor: draft.discountMinor,
    discountPercentBps: draft.discountPercentBps,
    isTaxable: draft.isTaxable,
  };
}

/** Finds the product for a scanned item, creating it when the barcode is new. */
async function productForBarcode(draft: ItemDraft, name: string | undefined) {
  const barcode = draft.barcode ?? null;
  const existing = draft.productId
    ? await productsRepo.getProduct(draft.productId)
    : barcode
      ? await productsRepo.findByBarcode(barcode)
      : undefined;
  if (existing) {
    // The user's name and category win over looked-up ones.
    const patch: { displayName?: string; categoryId?: string | null } = {};
    if (name && name !== existing.displayName) patch.displayName = name;
    if (draft.categoryId && draft.categoryId !== existing.categoryId)
      patch.categoryId = draft.categoryId;
    if (Object.keys(patch).length > 0) await productsRepo.updateProductDetails(existing.id, patch);
    return existing;
  }
  if (!barcode) return undefined;
  // A scanned product needs a name to be remembered.
  if (!name) throw new AppError('itemInvalid');
  return productsRepo.insertBarcodeProduct({
    barcode,
    displayName: name,
    brand: null,
    categoryId: draft.categoryId,
    source: 'user',
  });
}

/** Links an item to a product and remembers its price at this store. */
async function rememberProduct(
  run: runsRepo.RunWithStore,
  draft: ItemDraft,
): Promise<string | null> {
  const name = draft.name?.trim() || undefined;
  const product =
    draft.productId || draft.barcode
      ? await productForBarcode(draft, name)
      : name
        ? await productsRepo.upsertUserProduct(name, draft.categoryId)
        : undefined;
  if (!product) return null;
  await productsRepo.recordPrice({
    productId: product.id,
    storeId: run.storeId,
    unitPriceMinor: draft.unitPriceMinor,
    pricingMode: draft.pricingMode,
    weightUnit: draft.pricingMode === 'weight' ? draft.weightUnit : null,
    currency: run.currency,
    observedAt: now(),
  });
  return product.id;
}

/** Reads the draft's pack size: undefined = leave alone, null = clear. Throws when unreadable. */
function draftPackSize(draft: ItemDraft): PackSize | null | undefined {
  if (draft.packSize === undefined) return undefined;
  if (draft.packSize.trim() === '') return null;
  const size = parsePackSize(draft.packSize);
  if (!size) throw new AppError('sizeInvalid');
  return size;
}

async function applyPackSize(productId: string | null, size: PackSize | null | undefined) {
  if (!productId || size === undefined) return;
  if (size) await requireFeature('priceHistory');
  await productsRepo.updateProductSize(
    productId,
    size ? { sizeMilli: size.milli, sizeUnit: size.unit } : null,
  );
}

export async function addItem(runId: string, draft: ItemDraft): Promise<MutationResult> {
  const line = draftToLine(draft);
  if (validateLine(line)) throw new AppError('itemInvalid');
  const size = draftPackSize(draft);
  const db = getDatabase();
  const result = await withTransaction(db, async () => {
    const run = await requireActiveRun(runId);
    const productId = await rememberProduct(run, draft);
    await applyPackSize(productId, size);
    await cart.insertItem({
      runId,
      productId,
      name: draft.name?.trim() || null,
      ...line,
      weightUnit: draft.pricingMode === 'weight' ? draft.weightUnit : null,
      categoryId: draft.categoryId,
      addedVia: draft.barcode ? 'scan' : 'manual',
      listItemId: draft.listItemId ?? null,
    });
    if (draft.listItemId) await listsRepo.updateListItem(draft.listItemId, { isChecked: true });
    return recalc(runId);
  });
  notifyDataChanged();
  return result;
}

export async function updateItem(itemId: string, draft: ItemDraft): Promise<MutationResult> {
  const line = draftToLine(draft);
  if (validateLine(line)) throw new AppError('itemInvalid');
  const size = draftPackSize(draft);
  const db = getDatabase();
  const result = await withTransaction(db, async () => {
    const existing = await cart.getItem(itemId);
    if (!existing) throw new AppError('itemInvalid');
    const run = await requireActiveRun(existing.runId);
    // A scanned line keeps its barcode product when edited.
    const linked =
      existing.addedVia === 'scan' && !draft.productId
        ? { ...draft, productId: existing.productId }
        : draft;
    const productId = (await rememberProduct(run, linked)) ?? existing.productId;
    await applyPackSize(productId, size);
    await cart.updateItem(itemId, {
      productId,
      name: draft.name?.trim() || null,
      ...line,
      weightUnit: draft.pricingMode === 'weight' ? draft.weightUnit : null,
      categoryId: draft.categoryId,
    });
    return recalc(existing.runId);
  });
  notifyDataChanged();
  return result;
}

/** Adds one more of an existing "each" line, e.g. when the same barcode is scanned again. */
export async function incrementItem(itemId: string): Promise<MutationResult> {
  const db = getDatabase();
  const result = await withTransaction(db, async () => {
    const existing = await cart.getItem(itemId);
    if (!existing || existing.deletedAt !== null || existing.pricingMode !== 'each')
      throw new AppError('itemInvalid');
    await requireActiveRun(existing.runId);
    const quantity = existing.quantity + 1;
    if (validateLine({ ...toLineInput(existing), quantity })) throw new AppError('itemInvalid');
    await cart.updateItem(itemId, { quantity });
    return recalc(existing.runId);
  });
  notifyDataChanged();
  return result;
}

export async function removeItem(itemId: string): Promise<MutationResult> {
  const existing = await cart.getItem(itemId);
  if (!existing) throw new AppError('itemInvalid');
  await requireActiveRun(existing.runId);
  await cart.softDeleteItem(itemId);
  if (existing.listItemId)
    await listsRepo.updateListItem(existing.listItemId, { isChecked: false });
  const result = await recalc(existing.runId);
  notifyDataChanged();
  return result;
}

export async function restoreItem(itemId: string): Promise<MutationResult> {
  const existing = await cart.getItem(itemId);
  if (!existing) throw new AppError('itemInvalid');
  await requireActiveRun(existing.runId);
  await cart.restoreItem(itemId);
  if (existing.listItemId) await listsRepo.updateListItem(existing.listItemId, { isChecked: true });
  const result = await recalc(existing.runId);
  notifyDataChanged();
  return result;
}

export async function setCoupon(runId: string, couponMinor: number): Promise<MutationResult> {
  if (!Number.isInteger(couponMinor) || couponMinor < 0) throw new AppError('itemInvalid');
  await requireActiveRun(runId);
  await runsRepo.updateRun(runId, { couponMinor });
  const result = await recalc(runId);
  notifyDataChanged();
  return result;
}

export interface FinishResult extends CheckoutResult {
  runId: string;
  budgetMinor: number;
  lifetimeBeforeMinor: number;
  lifetimeAfterMinor: number;
  engagement: EngagementUpdate;
}

export async function finishRun(
  runId: string,
  enteredActualMinor: number | null,
): Promise<FinishResult> {
  const db = getDatabase();
  const result = await withTransaction(db, async () => {
    const run = await requireActiveRun(runId);
    if (!canFinishRun(await cart.countItems(runId))) throw new AppError('emptyRun');
    const { view } = await recalc(runId);
    const before = await runsRepo.getSavingsStats();
    const checkout = computeCheckout(
      run.budgetMinor,
      view.totals.estimatedTotal,
      enteredActualMinor,
      SAVINGS_CAP_BPS,
    );
    const at = now();
    await runsRepo.updateRun(runId, {
      status: 'completed',
      completedAt: at,
      actualTotalMinor: checkout.actualTotalMinor,
      savingsMinor: checkout.savingsMinor,
      creditedSavingsMinor: checkout.creditedSavingsMinor,
      // Signed in: the account that finished it (DECISIONS: Phase 4b, decision B).
      completedBy: await getSyncValue('userId'),
    });
    const after = await runsRepo.getSavingsStats();
    // Badges, levels and goals are recorded with the run's completion time.
    await judgeQuest(runId);
    const engagement = await evaluateEngagement(at);
    await clearJoined(runId);
    return {
      ...checkout,
      engagement,
      runId,
      budgetMinor: run.budgetMinor,
      lifetimeBeforeMinor: before.lifetimeMinor,
      lifetimeAfterMinor: after.lifetimeMinor,
    };
  });
  notifyDataChanged();
  return result;
}

export async function abandonRun(runId: string): Promise<void> {
  await requireActiveRun(runId);
  await runsRepo.updateRun(runId, { status: 'abandoned', completedAt: now() });
  await clearJoined(runId);
  notifyDataChanged();
}

export interface ProductSuggestion {
  productId: string;
  name: string;
  categoryId: string | null;
  lastPrice: {
    unitPriceMinor: number;
    pricingMode: PricingMode;
    weightUnit: WeightUnit | null;
    observedAt: number;
  } | null;
}

/** Autocomplete with the remembered price at this run's store only. */
export async function suggestProducts(
  query: string,
  storeId: string,
): Promise<ProductSuggestion[]> {
  const found = await productsRepo.searchProducts(query);
  return Promise.all(
    found.map(async (p) => {
      const price = await productsRepo.latestPrice(p.id, storeId);
      return {
        productId: p.id,
        name: p.displayName,
        categoryId: p.categoryId,
        lastPrice: price
          ? {
              unitPriceMinor: price.unitPriceMinor,
              pricingMode: price.pricingMode,
              weightUnit: price.weightUnit,
              observedAt: price.observedAt,
            }
          : null,
      };
    }),
  );
}

/** F4: products usually bought at this store, with the price paid there last time. */
export async function suggestUsuals(storeId: string): Promise<ProductSuggestion[]> {
  const usual = await productsRepo.frequentAtStore(storeId);
  const withPrice = await Promise.all(
    usual.map(async (p) => {
      const price = await productsRepo.latestPrice(p.productId, storeId);
      return price
        ? {
            productId: p.productId,
            name: p.displayName,
            categoryId: p.categoryId,
            lastPrice: {
              unitPriceMinor: price.unitPriceMinor,
              pricingMode: price.pricingMode,
              weightUnit: price.weightUnit,
              observedAt: price.observedAt,
            },
          }
        : null;
    }),
  );
  return withPrice.filter((p) => p !== null);
}
