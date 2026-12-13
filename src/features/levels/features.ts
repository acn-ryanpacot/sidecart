import type { Href } from 'expo-router';

import type { BadgeId } from '@/domain/badges';
import type { AccentName, IconName } from '@/shared/ui/icons';

import { LEVELS, type FeatureId } from './levels.config';

/** Everything shown in the features hub. `route` is null until the feature is built. */
export interface FeatureEntry {
  id: Exclude<FeatureId, 'core'>;
  icon: IconName;
  color: AccentName;
  route: Href | null;
}

export const FEATURES: readonly FeatureEntry[] = [
  { id: 'shoppingLists', icon: 'list', color: 'blue', route: '/lists' },
  { id: 'savingsGoals', icon: 'target', color: 'green', route: '/goals' },
  { id: 'sideQuests', icon: 'flag', color: 'pink', route: '/quests' },
  { id: 'priceHistory', icon: 'trend', color: 'teal', route: null },
  { id: 'categorySpending', icon: 'chart', color: 'orange', route: null },
  { id: 'receiptScan', icon: 'receipt', color: 'brown', route: null },
  { id: 'themes', icon: 'palette', color: 'pink', route: null },
  { id: 'householdSync', icon: 'cloud', color: 'blue', route: null },
];

export function isFeatureId(id: string): id is FeatureEntry['id'] {
  return FEATURES.some((f) => f.id === id);
}

/** The level that unlocks a feature (1 for core features). */
export function unlockLevel(feature: FeatureId): number {
  return LEVELS.find((l) => l.unlocks.includes(feature))?.level ?? 1;
}

/** Medal look for each badge. */
export const BADGE_LOOK: Record<BadgeId, { icon: IconName; color: AccentName }> = {
  firstRun: { icon: 'flag', color: 'blue' },
  underBudget: { icon: 'heart', color: 'green' },
  bigSaver: { icon: 'coins', color: 'gold' },
  questMaster: { icon: 'sparkle', color: 'pink' },
  fiveInARow: { icon: 'fire', color: 'orange' },
  tenInARow: { icon: 'crown', color: 'red' },
  scannerPro: { icon: 'scan', color: 'teal' },
  centuryClub: { icon: 'medal', color: 'gold' },
  goalGetter: { icon: 'target', color: 'green' },
};
