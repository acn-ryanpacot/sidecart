import { useCallback, useEffect, useState } from 'react';

import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { logger } from '@/shared/lib/logger';
import { useDataStore } from '@/shared/state/dataStore';

import * as historyService from '../services/historyService';

interface Loaded {
  key: string;
  page: number;
  rows: historyService.HistoryRow[];
  hasMore: boolean;
  error: unknown;
}

/** Paginated history with store and month filters. Any filter or data change restarts at page 0. */
export function useHistory(storeId: string | null, month: string | null) {
  const version = useDataStore((s) => s.version);
  const key = `${storeId ?? ''}|${month ?? ''}|${version}`;
  const [request, setRequest] = useState({ key, page: 0 });
  const [loaded, setLoaded] = useState<Loaded>({
    key: '',
    page: -1,
    rows: [],
    hasMore: true,
    error: null,
  });
  const page = request.key === key ? request.page : 0;

  useEffect(() => {
    let alive = true;
    historyService
      .listHistory(page, { storeId, month })
      .then((next) => {
        if (!alive) return;
        setLoaded((prev) => ({
          key,
          page,
          rows: page === 0 || prev.key !== key ? next : [...prev.rows, ...next],
          hasMore: next.length === historyService.PAGE_SIZE,
          error: null,
        }));
      })
      .catch((error: unknown) => {
        logger.error('History load failed', error);
        if (alive) setLoaded((prev) => ({ ...prev, key, page, error }));
      });
    return () => {
      alive = false;
    };
  }, [key, page, storeId, month]);

  const loading = loaded.key !== key || loaded.page !== page;
  const rows = loaded.key === key ? loaded.rows : [];

  const loadMore = useCallback(() => {
    if (!loading && loaded.hasMore) setRequest({ key, page: page + 1 });
  }, [loading, loaded.hasMore, key, page]);

  return { rows, loading, error: loaded.error, hasMore: loaded.hasMore, loadMore };
}

export function useHistoryMonths() {
  return useAsyncData(historyService.listHistoryMonths, []);
}

export function useRunDetail(runId: string) {
  return useAsyncData(() => historyService.getRunDetail(runId), [runId]);
}

export const editActualTotal = historyService.editActualTotal;
