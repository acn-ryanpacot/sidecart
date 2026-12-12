import type { Store } from '@/shared/db/schema';
import * as storesRepo from '@/shared/db/repositories/storesRepo';
import { notifyDataChanged } from '@/shared/state/dataStore';

export type { StoreInput } from '@/shared/db/repositories/storesRepo';

export const listStores = storesRepo.listStores;
export const getStore = storesRepo.getStore;

/** Creates a store; the first store becomes the default. */
export async function createStore(input: storesRepo.StoreInput): Promise<Store> {
  const existing = await storesRepo.listStores();
  const store = await storesRepo.createStore(input, existing.length === 0);
  notifyDataChanged();
  return store;
}

export async function updateStore(id: string, input: storesRepo.StoreInput): Promise<void> {
  await storesRepo.updateStore(id, input);
  notifyDataChanged();
}

export async function setDefaultStore(id: string): Promise<void> {
  await storesRepo.setDefaultStore(id);
  notifyDataChanged();
}

export async function deleteStore(id: string): Promise<void> {
  await storesRepo.softDeleteStore(id);
  notifyDataChanged();
}
