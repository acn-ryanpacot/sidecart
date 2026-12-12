import { create } from 'zustand';

/**
 * The database is the source of truth. Services bump this version after every
 * write; data hooks re-read when it changes.
 */
interface DataState {
  version: number;
  bump: () => void;
}

export const useDataStore = create<DataState>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}));

export function notifyDataChanged(): void {
  useDataStore.getState().bump();
}
