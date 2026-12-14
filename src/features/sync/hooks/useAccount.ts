import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { notifyDataChanged } from '@/shared/state/dataStore';

import * as auth from '../services/authService';
import { pendingChangeCount, syncNow } from '../services/syncService';
import { useSyncStore } from '../state/syncStore';

export function useSyncStatus() {
  return useSyncStore();
}

export function usePendingChanges() {
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt);
  return useAsyncData(() => pendingChangeCount(), [lastSyncedAt]);
}

export const accountActions = {
  configured: auth.supabaseConfigured,
  googleAvailable: auth.googleSignInAvailable,
  sendEmailCode: auth.sendEmailCode,
  verifyEmailCode: auth.verifyEmailCode,
  signInWithGoogle: auth.signInWithGoogle,
  async syncNow() {
    await syncNow();
    notifyDataChanged();
  },
  async signOut() {
    await auth.signOut();
    notifyDataChanged();
  },
  async deleteAccount() {
    await auth.deleteAccount();
    notifyDataChanged();
  },
};
