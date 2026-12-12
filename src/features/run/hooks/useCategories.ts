import { useAsyncData } from '@/shared/hooks/useAsyncData';

import { listCategories } from '../services/catalogService';

export function useCategories() {
  return useAsyncData(listCategories, []);
}
