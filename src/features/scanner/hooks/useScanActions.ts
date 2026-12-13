import { incrementItem } from '@/features/run/services/runService';

import { getScanPrefill, resolveScan } from '../services/scanService';

/** Thin hook facade so screens never import services directly. */
export function useScanActions() {
  return { resolveScan, getScanPrefill, incrementItem };
}

export type { LastPrice, ScanPrefill, ScanResolution } from '../services/scanService';
