import { useAsyncData } from '@/shared/hooks/useAsyncData';

import { getDashboard } from '../services/dashboardService';

export function useDashboard() {
  return useAsyncData(getDashboard, []);
}
