import { requireFeature } from '@/features/levels/services/engagementService';
import * as listsRepo from '@/shared/db/repositories/listsRepo';
import * as productsRepo from '@/shared/db/repositories/productsRepo';
import * as storesRepo from '@/shared/db/repositories/storesRepo';
import { AppError } from '@/shared/lib/errors';
import { notifyDataChanged } from '@/shared/state/dataStore';

/** Shopping lists (level 2). Reads are open; every write checks the unlock. */

export type ListSummary = listsRepo.ListSummary;

export interface ListItemView {
  id: string;
  name: string;
  quantity: number;
  isChecked: boolean;
  productId: string | null;
  /** Last price paid for one at the list's store; null when unknown or sold by weight. */
  unitPriceMinor: number | null;
  byWeight: boolean;
}

export interface ListDetail {
  id: string;
  name: string;
  storeId: string | null;
  storeName: string | null;
  items: ListItemView[];
  /** Sum of the known prices × quantity. */
  estimatedMinor: number;
  /** Items left out of the estimate (no price at this store, or sold by weight). */
  unpricedCount: number;
}

export const MAX_LIST_QUANTITY = 999;

export function getLists(): Promise<ListSummary[]> {
  return listsRepo.listLists();
}

export async function getListDetail(id: string): Promise<ListDetail> {
  const list = await listsRepo.getList(id);
  if (!list) throw new AppError('listInvalid');
  const [items, store] = await Promise.all([
    listsRepo.listItems(id),
    list.storeId ? storesRepo.getStore(list.storeId) : Promise.resolve(undefined),
  ]);
  const views = await Promise.all(
    items.map(async (i): Promise<ListItemView> => {
      const price =
        i.productId && list.storeId
          ? await productsRepo.latestPrice(i.productId, list.storeId)
          : undefined;
      const byWeight = price?.pricingMode === 'weight';
      return {
        id: i.id,
        name: i.name,
        quantity: i.quantity,
        isChecked: i.isChecked,
        productId: i.productId,
        unitPriceMinor: price && !byWeight ? price.unitPriceMinor : null,
        byWeight,
      };
    }),
  );
  return {
    id: list.id,
    name: list.name,
    storeId: list.storeId,
    storeName: store && store.deletedAt === null ? store.name : null,
    items: views,
    estimatedMinor: views.reduce((sum, v) => sum + (v.unitPriceMinor ?? 0) * v.quantity, 0),
    unpricedCount: views.filter((v) => v.unitPriceMinor === null).length,
  };
}

export async function createList(name: string, storeId: string | null): Promise<string> {
  await requireFeature('shoppingLists');
  if (!name.trim()) throw new AppError('listInvalid');
  const list = await listsRepo.createList(name, storeId);
  notifyDataChanged();
  return list.id;
}

export async function updateList(id: string, name: string, storeId: string | null) {
  await requireFeature('shoppingLists');
  if (!name.trim()) throw new AppError('listInvalid');
  await listsRepo.updateList(id, name, storeId);
  notifyDataChanged();
}

export async function deleteList(id: string) {
  await listsRepo.deleteList(id);
  notifyDataChanged();
}

function validQuantity(q: number): boolean {
  return Number.isInteger(q) && q >= 1 && q <= MAX_LIST_QUANTITY;
}

/** Adds an item by name, linked to the product of that name so prices can be found. */
export async function addListItem(listId: string, name: string, quantity = 1) {
  await requireFeature('shoppingLists');
  if (!name.trim() || !validQuantity(quantity)) throw new AppError('itemInvalid');
  if (!(await listsRepo.getList(listId))) throw new AppError('listInvalid');
  const product = await productsRepo.upsertUserProduct(name, null);
  await listsRepo.addListItem({ listId, name, productId: product.id, quantity });
  await listsRepo.touchList(listId);
  notifyDataChanged();
}

export async function setListItemQuantity(itemId: string, quantity: number) {
  if (!validQuantity(quantity)) throw new AppError('itemInvalid');
  await listsRepo.updateListItem(itemId, { quantity });
  notifyDataChanged();
}

export async function toggleListItem(itemId: string) {
  const item = await listsRepo.getListItem(itemId);
  if (!item) throw new AppError('itemInvalid');
  await listsRepo.updateListItem(itemId, { isChecked: !item.isChecked });
  notifyDataChanged();
}

/** Moves an item one place up (-1) or down (+1) in its list. No-op at either end. */
export async function moveListItem(itemId: string, direction: -1 | 1) {
  const item = await listsRepo.getListItem(itemId);
  if (!item) throw new AppError('itemInvalid');
  const ids = (await listsRepo.listItems(item.listId)).map((i) => i.id);
  const from = ids.indexOf(itemId);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= ids.length) return;
  ids.splice(to, 0, ...ids.splice(from, 1));
  await listsRepo.setListItemOrder(ids);
  await listsRepo.touchList(item.listId);
  notifyDataChanged();
}

export async function removeListItem(itemId: string) {
  await listsRepo.deleteListItem(itemId);
  notifyDataChanged();
}

export async function getListItem(itemId: string) {
  return listsRepo.getListItem(itemId);
}
