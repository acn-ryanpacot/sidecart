import type { SpendingPeriod } from '@/domain/spending';
import { useAsyncData } from '@/shared/hooks/useAsyncData';

import {
  getCategorySpending,
  getMonthlyBudget,
  setMonthlyBudget,
} from '../services/spendingService';

export function useCategorySpending(period: SpendingPeriod) {
  return useAsyncData(() => getCategorySpending(period), [period]);
}

export function useMonthlyBudget() {
  return useAsyncData(getMonthlyBudget, []);
}

export const spendingActions = { setMonthlyBudget };
