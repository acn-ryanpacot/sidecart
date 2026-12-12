import { useAsyncData } from '@/shared/hooks/useAsyncData';

import { getLevelStats } from '../services/levelsService';

export function useLevelStats() {
  return useAsyncData(getLevelStats, []);
}
