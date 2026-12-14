import { addNetworkStateListener } from 'expo-network';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { logger } from '@/shared/lib/logger';
import { useDataStore } from '@/shared/state/dataStore';

import { installSupabaseSync } from '../services/authService';
import { loadSyncState, subscribeToHousehold, syncNow } from '../services/syncService';
import { useSyncStore } from '../state/syncStore';

const EVERY_MS = 5 * 60_000;
/** Wait for edits to settle before sending them, e.g. a burst of items added. */
const AFTER_CHANGE_MS = 15_000;
/**
 * In a shared household, send changes almost at once and pull as soon as the server says
 * something changed, so a shared run updates on the other phone within 2 seconds.
 */
const LIVE_AFTER_CHANGE_MS = 400;
const LIVE_PULL_DELAY_MS = 250;

function trySync(): void {
  syncNow().catch((e: unknown) => logger.warn('sync failed', e));
}

/**
 * When to sync while signed in: at start-up, on returning to the app, when the
 * connection comes back, after local changes (15 s, or at once in a shared household),
 * on live changes from the household, and every 5 minutes. Each call is a no-op when
 * signed out.
 */
export function useSyncScheduler(): void {
  const version = useDataStore((s) => s.version);
  const householdId = useSyncStore((s) => s.account?.householdId ?? null);
  const shared = useSyncStore((s) => s.members.length > 1);

  useEffect(() => {
    installSupabaseSync();
    loadSyncState()
      .then((account) => {
        if (account) trySync();
      })
      .catch((e: unknown) => logger.warn('sync state', e));
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') trySync();
    });
    const network = addNetworkStateListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) trySync();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') trySync();
    }, EVERY_MS);
    return () => {
      appState.remove();
      network.remove();
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (version === 0) return;
    const timer = setTimeout(trySync, shared ? LIVE_AFTER_CHANGE_MS : AFTER_CHANGE_MS);
    return () => clearTimeout(timer);
  }, [version, shared]);

  useEffect(() => {
    if (!householdId || !shared) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let unsubscribe: (() => void) | null = null;
    let alive = true;
    subscribeToHousehold(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(trySync, LIVE_PULL_DELAY_MS);
    })
      .then((off) => {
        if (alive) unsubscribe = off;
        else off();
      })
      .catch((e: unknown) => logger.warn('live updates', e));
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      unsubscribe?.();
    };
  }, [householdId, shared]);
}
