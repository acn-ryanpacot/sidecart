import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { notifyDataChanged } from '@/shared/state/dataStore';

import * as auth from '../services/authService';
import * as sync from '../services/syncService';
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

export function useHousehold() {
  const account = useSyncStore((s) => s.account);
  const members = useSyncStore((s) => s.members);
  const me = members.find((m) => m.userId === account?.userId);
  return {
    members,
    me,
    isOwner: me?.role === 'owner',
    shared: members.length > 1,
  };
}

export function useSharePreview() {
  return useAsyncData(() => sync.sharePreview(), []);
}

export const householdActions = {
  createInvite: sync.createInvite,
  async acceptInvite(code: string) {
    await sync.acceptInvite(code);
    notifyDataChanged();
  },
  async leave() {
    await sync.leaveHousehold();
    notifyDataChanged();
  },
  async remove(userId: string) {
    await sync.removeMember(userId);
    notifyDataChanged();
  },
  setPendingInvite: sync.setPendingInvite,
  getPendingInvite: sync.getPendingInvite,
};
