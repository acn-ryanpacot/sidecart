import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { useSettings } from '@/shared/state/settingsStore';

import type { FeatureId } from '../levels.config';
import { unlockLevel } from '../features';
import {
  createGoal,
  getEngagement,
  getQuestOptions,
  getRunOutcome,
  listGoalHistory,
  type Engagement,
} from '../services/engagementService';

export function useEngagement() {
  return useAsyncData(getEngagement, []);
}

export interface FeatureAccess {
  unlocked: boolean;
  /** Level that unlocks it. */
  level: number;
  /** Peak savings still needed; 0 once unlocked. */
  toGoMinor: number;
  /** Threshold of the unlocking level, for progress bars. */
  thresholdMinor: number;
}

export function featureAccess(feature: FeatureId, e: Engagement): FeatureAccess {
  const level = unlockLevel(feature);
  const thresholdMinor = e.standing.thresholdsMinor[level - 1] ?? 0;
  const unlocked = e.standing.level >= level;
  return {
    unlocked,
    level,
    thresholdMinor,
    toGoMinor: unlocked ? 0 : Math.max(0, thresholdMinor - e.peakMinor),
  };
}

/** Whether a feature is unlocked. `null` while loading, so screens can wait instead of flashing a lock. */
export function useFeatureAccess(feature: FeatureId): FeatureAccess | null {
  useSettings(); // re-render when the currency or level scale changes
  const { data } = useEngagement();
  return data ? featureAccess(feature, data) : null;
}

/** What a finished run earned (streak, quest, badges, goal), read back from the database. */
export function useRunOutcome(runId: string) {
  return useAsyncData(() => getRunOutcome(runId), [runId]);
}

export function useGoalHistory() {
  return useAsyncData(listGoalHistory, []);
}

export function useQuestOptions(storeId: string | null) {
  return useAsyncData(() => getQuestOptions(storeId), [storeId]);
}

export const goalActions = { createGoal };
