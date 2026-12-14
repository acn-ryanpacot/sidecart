import { and, eq, isNull } from 'drizzle-orm';

import { evaluateEngagement } from '@/features/levels/services/engagementService';
import { loadSettings } from '@/features/settings/services/settingsService';
import { getDatabase } from '@/shared/db/database';
import * as syncState from '@/shared/db/repositories/syncStateRepo';
import { runs } from '@/shared/db/schema';
import { now } from '@/shared/lib/clock';
import { AppError } from '@/shared/lib/errors';
import { notifyDataChanged } from '@/shared/state/dataStore';

import { useSyncStore, type SyncAccountView } from '../state/syncStore';

import { pushChanges, syncOnce, type SyncResult } from './syncEngine';
import type { SyncRemote } from './syncRemote';
import { SYNC_TABLE_NAMES } from './syncTables';

/**
 * Account state and when to sync. The server is reached through a SyncRemote; the app
 * uses Supabase (installed by the auth service), tests install a fake.
 */

let remoteFactory: () => SyncRemote | null = () => null;
let inFlight: Promise<SyncResult | null> | null = null;

export function setSyncRemoteFactory(factory: () => SyncRemote | null): void {
  remoteFactory = factory;
}

export async function getAccount(): Promise<SyncAccountView | null> {
  const [userId, householdId, email] = await Promise.all([
    syncState.getSyncValue('userId'),
    syncState.getSyncValue('householdId'),
    syncState.getSyncValue('email'),
  ]);
  if (!userId || !householdId) return null;
  return { userId, householdId, email };
}

export async function isSignedIn(): Promise<boolean> {
  return (await getAccount()) !== null;
}

/** Reads the stored account into the store; called at start-up. */
export async function loadSyncState(): Promise<SyncAccountView | null> {
  const account = await getAccount();
  const last = await syncState.getSyncValue('lastSyncedAt');
  useSyncStore.getState().set({
    account,
    status: account ? 'idle' : 'signedOut',
    lastSyncedAt: last ? Number(last) : null,
    errorCode: null,
  });
  return account;
}

/**
 * After the server confirms who the user is: link this phone to the account and upload
 * everything on it. A different account than last time starts a fresh pull.
 */
export async function completeSignIn(
  user: { id: string; email: string | null },
  remote: SyncRemote,
): Promise<SyncResult | null> {
  const householdId = await remote.ensureHousehold();
  const previous = await syncState.getSyncValue('userId');
  if (previous !== user.id) await syncState.setSyncValue('cursor', null);
  await syncState.setSyncValue('userId', user.id);
  await syncState.setSyncValue('householdId', householdId);
  await syncState.setSyncValue('email', user.email);
  // Runs finished before signing in were this person's (decision B).
  await getDatabase()
    .update(runs)
    .set({ completedBy: user.id, updatedAt: now() })
    .where(and(eq(runs.status, 'completed'), isNull(runs.completedBy)));
  await syncState.enqueueAll(SYNC_TABLE_NAMES);
  await loadSyncState();
  return syncNow();
}

/** Forgets the account on this phone. Local data stays and keeps working. */
export async function forgetAccount(): Promise<void> {
  await syncState.clearSyncBookkeeping();
  useSyncStore.getState().set({
    account: null,
    status: 'signedOut',
    lastSyncedAt: null,
    errorCode: null,
  });
}

/** Signed-in phones can't restore or reset: sync would copy that to the account. */
export async function requireSignedOut(): Promise<void> {
  if (await isSignedIn()) throw new AppError('signedIn');
}

async function runSync(): Promise<SyncResult | null> {
  const account = await getAccount();
  if (!account) return null;
  const remote = remoteFactory();
  if (!remote) return null;
  const store = useSyncStore.getState();
  store.set({ status: 'syncing' });
  try {
    const result = await syncOnce(remote, account);
    if (result.applied > 0) {
      await loadSettings();
      await evaluateEngagement();
      // Badges or levels the pulled runs earned go up too.
      result.pushed += await pushChanges(remote, account);
      notifyDataChanged();
    }
    const at = now();
    await syncState.setSyncValue('lastSyncedAt', String(at));
    useSyncStore.getState().set({ status: 'idle', lastSyncedAt: at, errorCode: null });
    return result;
  } catch (error) {
    const code = error instanceof AppError ? error.code : 'syncFailed';
    useSyncStore.getState().set({ status: 'error', errorCode: code });
    return null;
  }
}

/** Syncs now, or joins the sync already running. Never throws. */
export function syncNow(): Promise<SyncResult | null> {
  inFlight ??= runSync().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

export async function pendingChangeCount(): Promise<number> {
  return syncState.outboxSize();
}
