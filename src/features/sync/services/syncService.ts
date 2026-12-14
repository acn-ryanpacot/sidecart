import { and, count, eq, isNull } from 'drizzle-orm';

import { evaluateEngagement, requireFeature } from '@/features/levels/services/engagementService';
import { loadSettings } from '@/features/settings/services/settingsService';
import { getDatabase } from '@/shared/db/database';
import * as syncState from '@/shared/db/repositories/syncStateRepo';
import { runs, shoppingLists, stores } from '@/shared/db/schema';
import { now } from '@/shared/lib/clock';
import { AppError } from '@/shared/lib/errors';
import { notifyDataChanged } from '@/shared/state/dataStore';

import { useSyncStore, type HouseholdMemberView, type SyncAccountView } from '../state/syncStore';

import { pushChanges, syncOnce, type SyncResult } from './syncEngine';
import type { HouseholdInfo, SyncRemote } from './syncRemote';
import { SYNC_TABLE_NAMES, SYNC_TABLES } from './syncTables';

/**
 * Account and household state, and when to sync. The server is reached through a
 * SyncRemote; the app uses Supabase (installed by the auth service), tests use a fake.
 */

let remoteFactory: () => SyncRemote | null = () => null;
let inFlight: Promise<SyncResult | null> | null = null;

const HOUSEHOLD_TABLES = SYNC_TABLES.filter((t) => t.scope === 'household').map((t) => t.name);

export function setSyncRemoteFactory(factory: () => SyncRemote | null): void {
  remoteFactory = factory;
}

function requireRemote(): SyncRemote {
  const remote = remoteFactory();
  if (!remote) throw new AppError('syncNotConfigured');
  return remote;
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

async function storedMembers(): Promise<HouseholdMemberView[]> {
  const raw = await syncState.getSyncValue('members');
  if (!raw) return [];
  try {
    return JSON.parse(raw) as HouseholdMemberView[];
  } catch {
    return [];
  }
}

/** Reads the stored account into the store; called at start-up. */
export async function loadSyncState(): Promise<SyncAccountView | null> {
  const account = await getAccount();
  const last = await syncState.getSyncValue('lastSyncedAt');
  useSyncStore.getState().set({
    account,
    members: account ? await storedMembers() : [],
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
  // Whose runs count on this phone, kept after signing out (decision B).
  await syncState.setSyncValue('personId', user.id);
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
    members: [],
    status: 'signedOut',
    lastSyncedAt: null,
    errorCode: null,
  });
}

/** Signed-in phones can't restore or reset: sync would copy that to the account. */
export async function requireSignedOut(): Promise<void> {
  if (await isSignedIn()) throw new AppError('signedIn');
}

/**
 * Brings the phone in line with the server's view of its household. When the household
 * changed (joined on another phone, left, removed, or the owner deleted their account),
 * the phone pulls the new household from the start. If that left the person in a new
 * household of their own, everything on the phone is uploaded to it.
 */
async function applyHouseholdInfo(
  account: SyncAccountView,
  info: HouseholdInfo,
): Promise<SyncAccountView> {
  const members: HouseholdMemberView[] = info.members.map((m) => ({
    userId: m.userId,
    email: m.email,
    role: m.role,
  }));
  await syncState.setSyncValue('members', JSON.stringify(members));
  useSyncStore.getState().set({ members });
  if (info.householdId === account.householdId) return account;

  await syncState.setSyncValue('householdId', info.householdId);
  await syncState.setSyncValue('cursor', null);
  await syncState.setSyncValue('joinedRunId', null);
  const me = members.find((m) => m.userId === account.userId);
  if (me?.role === 'owner' && members.length === 1) {
    await syncState.enqueueAll(HOUSEHOLD_TABLES);
  }
  const next = { ...account, householdId: info.householdId };
  useSyncStore.getState().set({ account: next });
  return next;
}

async function runSync(): Promise<SyncResult | null> {
  let account = await getAccount();
  if (!account) return null;
  const remote = remoteFactory();
  if (!remote) return null;
  useSyncStore.getState().set({ status: 'syncing' });
  try {
    account = await applyHouseholdInfo(account, await remote.householdInfo());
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

let again = false;

/**
 * Syncs now. If a sync is already running, one more runs right after it, so a change
 * made mid-sync isn't left waiting for the next trigger. Never throws.
 */
export function syncNow(): Promise<SyncResult | null> {
  if (inFlight) {
    again = true;
    return inFlight;
  }
  const run = async (): Promise<SyncResult | null> => {
    let result = await runSync();
    while (again) {
      again = false;
      result = (await runSync()) ?? result;
    }
    return result;
  };
  inFlight = run().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

export async function pendingChangeCount(): Promise<number> {
  return syncState.outboxSize();
}

/** Wraps a household call: server errors become a readable code, then the phone syncs. */
async function householdCall<T>(
  fn: (remote: SyncRemote) => Promise<T>,
  failure: 'householdFailed' | 'inviteInvalid',
): Promise<T> {
  if (!(await isSignedIn())) throw new AppError('signInFailed');
  const remote = requireRemote();
  let result: T;
  try {
    result = await fn(remote);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(failure, error instanceof Error ? error.message : String(error));
  }
  await syncNow();
  return result;
}

/** A one-time invite code for this household (owner only, level 6). */
export async function createInvite(): Promise<string> {
  // Only the owner needs level 6 (decision A).
  await requireFeature('householdSync');
  return householdCall((remote) => remote.createInvite(), 'householdFailed');
}

/** Joins a household. Unsent changes go up first so they move with the person. */
export async function acceptInvite(code: string): Promise<void> {
  const account = await getAccount();
  if (!account) throw new AppError('signInFailed');
  const clean = code.replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(clean)) throw new AppError('inviteInvalid');
  await householdCall(async (remote) => {
    await pushChanges(remote, account);
    const householdId = await remote.acceptInvite(clean);
    await syncState.setSyncValue('householdId', householdId);
    await syncState.setSyncValue('cursor', null);
    await syncState.setSyncValue('pendingInvite', null);
  }, 'inviteInvalid');
}

export async function leaveHousehold(): Promise<void> {
  await householdCall((remote) => remote.leaveHousehold(), 'householdFailed');
}

export async function removeMember(userId: string): Promise<void> {
  await householdCall((remote) => remote.removeMember(userId), 'householdFailed');
}

/** What joining a household would share, for the confirmation before joining. */
export async function sharePreview(): Promise<{ runs: number; stores: number; lists: number }> {
  const db = getDatabase();
  const [r, s, l] = await Promise.all([
    db
      .select({ n: count() })
      .from(runs)
      .where(and(eq(runs.status, 'completed'), isNull(runs.deletedAt))),
    db.select({ n: count() }).from(stores).where(isNull(stores.deletedAt)),
    db.select({ n: count() }).from(shoppingLists).where(isNull(shoppingLists.deletedAt)),
  ]);
  return { runs: r[0]?.n ?? 0, stores: s[0]?.n ?? 0, lists: l[0]?.n ?? 0 };
}

/** Keeps an invite code entered before signing in; it's used right after sign-in. */
export async function setPendingInvite(code: string | null): Promise<void> {
  await syncState.setSyncValue('pendingInvite', code ? code.trim().toUpperCase() : null);
}

export async function getPendingInvite(): Promise<string | null> {
  return syncState.getSyncValue('pendingInvite');
}

/** Subscribes to live changes in this household; returns an unsubscribe function. */
export async function subscribeToHousehold(onChange: () => void): Promise<() => void> {
  const account = await getAccount();
  const remote = remoteFactory();
  if (!account || !remote?.subscribe) return () => undefined;
  return remote.subscribe(account.householdId, onChange);
}
