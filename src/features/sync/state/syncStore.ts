import { create } from 'zustand';

export type SyncStatus = 'signedOut' | 'idle' | 'syncing' | 'error';

export interface SyncAccountView {
  userId: string;
  email: string | null;
  householdId: string;
}

interface SyncStoreState {
  status: SyncStatus;
  account: SyncAccountView | null;
  lastSyncedAt: number | null;
  /** Error code from the last failed sync, cleared by the next good one. */
  errorCode: string | null;
  set: (patch: Partial<Omit<SyncStoreState, 'set'>>) => void;
}

/** What the account screen and Settings show about sign-in and sync. */
export const useSyncStore = create<SyncStoreState>((set) => ({
  status: 'signedOut',
  account: null,
  lastSyncedAt: null,
  errorCode: null,
  set: (patch) => set(patch),
}));
