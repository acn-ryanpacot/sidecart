/**
 * Single source of truth for levels, unlocks and the savings cap.
 * Change thresholds here, never in screens.
 */

/** B1: positive savings credited per run are capped at this share of the budget (3000 = 30%). */
export const SAVINGS_CAP_BPS = 3000;

export type FeatureId =
  | 'core'
  | 'shoppingLists'
  | 'savingsGoals'
  | 'sideQuests'
  | 'priceHistory'
  | 'categorySpending'
  | 'monthlyBudget'
  | 'receiptScan'
  | 'themes'
  | 'householdSync';

export interface LevelDef {
  level: number;
  /** i18n key under levels.names */
  nameKey: string;
  /** Peak savings needed, in major units of the reference currency (USD-sized). */
  thresholdMajor: number;
  unlocks: readonly FeatureId[];
}

export const LEVELS: readonly LevelDef[] = [
  { level: 1, nameKey: 'wanderer', thresholdMajor: 0, unlocks: ['core'] },
  {
    level: 2,
    nameKey: 'scout',
    thresholdMajor: 25,
    unlocks: ['shoppingLists', 'savingsGoals', 'sideQuests'],
  },
  { level: 3, nameKey: 'pathfinder', thresholdMajor: 75, unlocks: ['priceHistory'] },
  {
    level: 4,
    nameKey: 'strategist',
    thresholdMajor: 150,
    unlocks: ['categorySpending', 'monthlyBudget'],
  },
  { level: 5, nameKey: 'champion', thresholdMajor: 300, unlocks: ['receiptScan', 'themes'] },
  { level: 6, nameKey: 'guildmaster', thresholdMajor: 500, unlocks: ['householdSync'] },
];

/**
 * Explicit per-currency thresholds in major units, keyed by level (B4).
 * Currencies not listed use thresholdMajor × the user's level scale setting.
 */
export const CURRENCY_THRESHOLDS: Readonly<Record<string, readonly number[]>> = {
  PHP: [0, 1250, 3750, 7500, 15_000, 25_000],
};

/** Century Club badge amount (A3), major units. */
export const CENTURY_CLUB_MAJOR: Readonly<Record<string, number>> = { PHP: 5000 };
export const CENTURY_CLUB_DEFAULT_MAJOR = 100;
