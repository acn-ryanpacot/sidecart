import { useAsyncData } from '@/shared/hooks/useAsyncData';

import { getBudgetSuggestions, getStartRunContext } from '../services/runService';

export function useStartRunContext() {
  return useAsyncData(getStartRunContext, []);
}

export function useBudgetSuggestions(storeId: string | null) {
  return useAsyncData(
    () =>
      storeId
        ? getBudgetSuggestions(storeId)
        : Promise.resolve({ lastBudget: null, averageSpend: null }),
    [storeId],
  );
}
