import { addNetworkStateListener } from 'expo-network';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { logger } from '@/shared/lib/logger';
import { useDataStore } from '@/shared/state/dataStore';

import { installSupabaseSync } from '../services/authService';
import { loadSyncState, syncNow } from '../services/syncService';

const EVERY_MS = 5 * 60_000;
/** Wait for edits to settle before sending them, e.g. a burst of items added. */
const AFTER_CHANGE_MS = 15_000;

function trySync(): void {
  syncNow().catch((e: unknown) => logger.warn('sync failed', e));
}

/**
 * When to sync while signed in: at start-up, on returning to the app, when the
 * connection comes back, 15 s after local changes, and every 5 minutes. Each call is
 * a no-op when signed out.
 */
export function useSyncScheduler(): void {
  const version = useDataStore((s) => s.version);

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
    const timer = setTimeout(trySync, AFTER_CHANGE_MS);
    return () => clearTimeout(timer);
  }, [version]);
}
