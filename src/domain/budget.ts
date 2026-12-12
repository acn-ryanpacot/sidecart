import { MAX_AMOUNT_MINOR, roundHalfUpDiv, type Minor } from './money';

export const DEFAULT_ALERT_THRESHOLDS_BPS: readonly number[] = [7500, 9000, 10_000];

export type BudgetValidationError = 'notPositive' | 'tooLarge' | 'notInteger';

export function validateBudget(budgetMinor: Minor): BudgetValidationError | null {
  if (!Number.isInteger(budgetMinor)) return 'notInteger';
  if (budgetMinor <= 0) return 'notPositive';
  if (budgetMinor > MAX_AMOUNT_MINOR) return 'tooLarge';
  return null;
}

/** Budget minus estimated total; negative when over budget. */
export function remainingBudget(budgetMinor: Minor, estimatedTotalMinor: Minor): Minor {
  return budgetMinor - estimatedTotalMinor;
}

/** Share of the budget used, in basis points (10000 = 100%). Rounded down so 99.99% never shows as 100%. */
export function budgetUsageBps(budgetMinor: Minor, estimatedTotalMinor: Minor): number {
  if (budgetMinor <= 0) return estimatedTotalMinor > 0 ? Number.MAX_SAFE_INTEGER : 0;
  return Math.floor((Math.max(estimatedTotalMinor, 0) * 10_000) / budgetMinor);
}

/**
 * Budget state used for colour, icon and label (never colour alone).
 * ok < caution (1st threshold) < warning (2nd) < limit (3rd, default 100%) < over (spent more than budget).
 */
export type BudgetLevel = 'ok' | 'caution' | 'warning' | 'limit' | 'over';

export function budgetLevel(
  budgetMinor: Minor,
  estimatedTotalMinor: Minor,
  thresholdsBps: readonly number[] = DEFAULT_ALERT_THRESHOLDS_BPS,
): BudgetLevel {
  if (estimatedTotalMinor > budgetMinor) return 'over';
  const usage = budgetUsageBps(budgetMinor, estimatedTotalMinor);
  const sorted = [...thresholdsBps].sort((a, b) => a - b);
  const passed = sorted.filter((t) => usage >= t).length;
  const levels: BudgetLevel[] = ['ok', 'caution', 'warning', 'limit'];
  return levels[Math.min(passed, levels.length - 1)] ?? 'ok';
}

export interface BudgetSuggestions {
  /** Budget used on the most recent completed run at this store. */
  lastBudget: Minor | null;
  /** Rolling average of what was actually spent on the last few runs at this store. */
  averageSpend: Minor | null;
}

export interface PastRunAtStore {
  budgetMinor: Minor;
  actualTotalMinor: Minor;
}

/** @param pastRuns completed runs at the store, newest first. */
export function suggestBudgets(
  pastRuns: readonly PastRunAtStore[],
  window = 5,
): BudgetSuggestions {
  const first = pastRuns[0];
  if (!first) return { lastBudget: null, averageSpend: null };
  const recent = pastRuns.slice(0, window);
  const sum = recent.reduce((acc, r) => acc + r.actualTotalMinor, 0);
  return { lastBudget: first.budgetMinor, averageSpend: roundHalfUpDiv(sum, recent.length) };
}

/** Minimum history before we judge a budget as inflated. */
export const INFLATED_MIN_HISTORY = 3;
/** A budget more than this multiple of average spend triggers the warning. */
export const INFLATED_MULTIPLIER = 2;

/** B1 warning: true when the budget is far above what the user usually spends at this store. */
export function isBudgetInflated(
  budgetMinor: Minor,
  pastRuns: readonly PastRunAtStore[],
): boolean {
  if (pastRuns.length < INFLATED_MIN_HISTORY) return false;
  const { averageSpend } = suggestBudgets(pastRuns);
  if (averageSpend === null || averageSpend <= 0) return false;
  return budgetMinor > averageSpend * INFLATED_MULTIPLIER;
}
