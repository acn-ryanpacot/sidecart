import { useCallback, useEffect, useMemo, useRef, useState, type DependencyList } from 'react';

import { logger } from '../lib/logger';
import { useDataStore } from '../state/dataStore';

export interface AsyncData<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

interface State<T> {
  token: object | null;
  data: T | undefined;
  error: unknown;
}

/**
 * Loads data through a service and re-loads whenever any write bumps the data
 * version, so screens always reflect the database.
 */
export function useAsyncData<T>(loader: () => Promise<T>, deps: DependencyList): AsyncData<T> {
  const version = useDataStore((s) => s.version);
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<State<T>>({ token: null, data: undefined, error: null });
  const latestLoader = useRef(loader);

  useEffect(() => {
    latestLoader.current = loader;
  });

  // A new token identifies each request; `loading` is true until its result lands.
  // Deps are primitives (ids, filters), so a JSON key compares them by value.
  const depsKey = JSON.stringify(deps);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const token = useMemo(() => ({}), [version, nonce, depsKey]);

  useEffect(() => {
    let alive = true;
    latestLoader
      .current()
      .then((data) => {
        if (alive) setState({ token, data, error: null });
      })
      .catch((error: unknown) => {
        logger.error('Failed to load data', error);
        if (alive) setState((s) => ({ token, data: s.data, error }));
      });
    return () => {
      alive = false;
    };
  }, [token]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data: state.data, error: state.error, loading: state.token !== token, reload };
}
